import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { test, expect, fixturePassword } from './fixture.mjs';
test.use({seedMode:'--report-parameter'});
const baseline=process.env.CC_RECEIVER_PARAMETER_CAPTURE==='baseline';
const dialog=page=>page.getByRole('dialog',{name:'更改本页受理字段',exact:true});
const field=page=>page.getByRole('combobox',{name:'跨看板受理字段',exact:true});
const undo=page=>page.getByRole('button',{name:'撤销（Ctrl+Z）',exact:true});
async function openFormat(page){
 await expect(page.locator('.studio-report')).toBeVisible();
 const tab=page.getByRole('group',{name:'分析工具面板'}).getByRole('button',{name:'样式',exact:true});
 await expect(tab).toHaveAttribute('aria-pressed',/^(true|false)$/);
 if(await tab.getAttribute('aria-pressed')==='false')await tab.press('Enter');
 await expect(field(page)).toBeVisible();
}
async function capture(page,info,name,control){
  await control.scrollIntoViewIfNeeded();await page.evaluate(()=>document.fonts.ready);
  const geometry=await control.evaluate(el=>{const r=el.getBoundingClientRect(),container=el.querySelector('.modal-body')||el.closest('.pane-scroll'),points=[[.1,.2],[.9,.2],[.5,.5],[.1,.8],[.9,.8]];
    return {box:r.toJSON(),viewport:{width:innerWidth,height:innerHeight},text:el.textContent,focused:el===document.activeElement,rootOverflow:document.documentElement.scrollWidth-innerWidth,paneOverflow:container?container.scrollWidth-container.clientWidth:0,visible:r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&points.every(([x,y])=>el.contains(document.elementFromPoint(r.x+r.width*x,r.y+r.height*y)))};});
  await page.screenshot({path:info.outputPath(name+'.png'),animations:'disabled',caret:'hide'});
  await writeFile(info.outputPath(name+'.json'),JSON.stringify(geometry,null,2)+'\n');
  expect(geometry.visible).toBe(true);expect(geometry.rootOverflow).toBeLessThanOrEqual(1);expect(geometry.paneOverflow).toBeLessThanOrEqual(1);
}

test((baseline?'baseline: ':'candidate: ')+'receiver field review preserves draft on cancel and makes one undoable change',async({auditedPage:page,app,fixtureDir},info)=>{
 const width=page.viewportSize().width;await page.setViewportSize({width,height:width===375?812:900});
 const username='manufacturing_admin';expect((await page.request.post(app+'/api/auth/login',{data:{username,password:fixturePassword(app,username)}})).status()).toBe(200);
 const report='r_parameter_destination',url=app+'/api/reports/'+report;
 const saved=await (await page.request.get(url)).json();
 // Match the editor's authorized common-column normalization before measuring protected state.
 const common=await (await page.request.get(app+'/api/datasources/'+saved.datasourceId+'/common-columns')).json();
 for(const table of saved.model.tables)for(const col of table.columns)col.tech=common.names.includes(col.name.toLowerCase())||undefined;
 expect((await page.request.put(url,{data:{revision:saved.revision,doc:saved.doc,model:saved.model}})).status()).toBe(200);
 const key=column=>JSON.stringify({table:'sales_orders',column});
 const original=key('customer_id'),replacement=key('department_id');
 const protectedState=()=>{
  const read=(file,sql)=>{const db=new DatabaseSync(join(fixtureDir,file),{readOnly:true});try{return db.prepare(sql).all();}finally{db.close();}};
  return {policies:read('data/access.db','SELECT * FROM board_policies ORDER BY id'),reports:read('data/app.db','SELECT * FROM reports ORDER BY id').map(row=>row.id===report?{id:row.id,published:row.published_json,publishedAt:row.published_at,publishedRev:row.published_rev,model:row.model_json,visibility:row.visibility,viewers:row.viewer_ids_json,allowExport:row.allow_export}:row)};
 };
 const before=protectedState(),writes=[],dispatch=[];
 page.on('request',r=>{if(r.url()===url&&r.method()==='PUT')writes.push(r.postDataJSON());if(/\/(publish|prepare-parameter|parameter-context)$/.test(new URL(r.url()).pathname))dispatch.push(r.url());});
 await page.goto(app+'/edit/'+report+'?page=customer_detail');await openFormat(page);
 await expect(field(page)).toHaveValue(original);
 if(!baseline){
  // Genuine native keyboard selection: focus the select, then ArrowDown fires its
  // ordinary change event. This is separate from Playwright's unfocused selectOption.
  await field(page).focus();await expect(field(page)).toBeFocused();
  await field(page).press('ArrowDown');await expect(dialog(page)).toBeVisible();
  await expect(dialog(page).getByRole('button',{name:'取消',exact:true})).toBeFocused();
  await page.keyboard.press('Escape');await expect(dialog(page)).toHaveCount(0);
  await expect(field(page)).toBeFocused();await expect(field(page)).toHaveValue(original);expect(writes).toHaveLength(0);
  // Also retain the reported programmatic/native-change-without-focus case.
  await page.getByRole('group',{name:'分析工具面板'}).getByRole('button',{name:'样式',exact:true}).focus();
  await expect(field(page)).not.toBeFocused();
 }
 await field(page).selectOption(replacement);
 if(baseline){
  await expect(dialog(page)).toHaveCount(0);await expect(field(page)).toHaveValue(replacement);
  await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(1);
  await capture(page,info,'baseline-silent-replacement',field(page));
  await undo(page).press('Enter');await expect(field(page)).toHaveValue(original);await expect(page.locator('.save-state')).toHaveText('已保存');
  await field(page).selectOption('');await expect(dialog(page)).toHaveCount(0);await expect(field(page)).toHaveValue('');
  await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(3);
  await capture(page,info,'baseline-silent-removal',field(page));
  expect(dispatch).toEqual([]);expect(protectedState()).toEqual(before);return;
 }
 await expect(dialog(page)).toBeVisible();
 await expect(dialog(page).getByRole('button',{name:'取消',exact:true})).toBeFocused();
 await expect(dialog(page)).toContainText('即使字段类型相同');
 await expect(dialog(page)).toContainText('原字段：');await expect(dialog(page)).toContainText('新字段：');
 await expect(dialog(page)).not.toContainText('打开客户详情（授权参数）');
 await capture(page,info,'same-type-receiver-warning',dialog(page));
 await page.keyboard.press('Escape');await expect(dialog(page)).toHaveCount(0);await expect(field(page)).toBeFocused();await expect(field(page)).toHaveValue(original);expect(writes).toHaveLength(0);
 await field(page).selectOption(replacement);await dialog(page).getByRole('button',{name:'仍然更改受理字段',exact:true}).press('Enter');
 await expect(field(page)).toHaveValue(replacement);await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(1);
 await undo(page).press('Enter');await expect(field(page)).toHaveValue(original);await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(2);
 await field(page).selectOption('');await expect(dialog(page)).toContainText('本页不再受理跨看板参数');await capture(page,info,'receiver-removal-warning',dialog(page));
 await dialog(page).getByRole('button',{name:'取消',exact:true}).press('Enter');await expect(field(page)).toHaveValue(original);expect(writes).toHaveLength(2);
 await field(page).selectOption('');await dialog(page).getByRole('button',{name:'仍然更改受理字段',exact:true}).press('Enter');await expect(field(page)).toHaveValue('');await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(3);
 // Declaring a previously empty receiver is direct, not an existing-contract replacement.
 await field(page).selectOption(original);await expect(dialog(page)).toHaveCount(0);await expect(field(page)).toHaveValue(original);await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(4);
 await page.reload();await openFormat(page);await expect(field(page)).toHaveValue(original);await expect(undo(page)).toBeDisabled();
 const after=await (await page.request.get(url)).json();expect(after.doc).toEqual(saved.doc);expect(dispatch).toEqual([]);expect(protectedState()).toEqual(before);
 await capture(page,info,'receiver-restored',field(page));
});
