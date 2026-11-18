import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { test, expect, fixturePassword } from './fixture.mjs';
test.use({seedMode:'--report-parameter'});
const baseline=process.env.CC_SLICER_BINDING_CAPTURE==='baseline';
const report='r_manufacturing_review';
const dialog=page=>page.getByRole('dialog',{name:'更改参数来源字段',exact:true});
const undo=page=>page.getByRole('button',{name:'撤销（Ctrl+Z）',exact:true});
async function build(page){
  const button=page.getByRole('group',{name:'分析工具面板'}).getByRole('button',{name:'构建',exact:true});
  if(await button.getAttribute('aria-pressed')!=='true')await button.press('Enter');
}
async function selectLayer(page,name,id){
  // Reload briefly shows the editor boot screen. An immediate isVisible() there
  // is false even on desktop, whose dock mounts OPEN: never toggle from that guess.
  const view=page.locator('.studio-report');
  const toggle=view.getByRole('button',{name:'组件与图层',exact:true});
  await expect(toggle).toHaveAttribute('aria-controls','studio-library-dock');
  await expect(toggle).toHaveAttribute('aria-expanded',/^(true|false)$/);
  if(await toggle.getAttribute('aria-expanded')==='false')await toggle.press('Enter');
  await expect(toggle).toHaveAttribute('aria-expanded','true');
  const dock=view.getByRole('complementary',{name:'组件与图层',exact:true});
  await expect(dock).toBeVisible();
  const tab=dock.getByRole('group',{name:'组件与图层切换',exact:true}).getByRole('button',{name:'页面与图层',exact:true});
  if(await tab.getAttribute('aria-pressed')==='false')await tab.press('Enter');
  await expect(tab).toHaveAttribute('aria-pressed','true');
  const outline=dock.getByRole('complementary',{name:'页面与图层',exact:true});
  await outline.getByRole('textbox',{name:'查找页面或组件',exact:true}).fill(name);
  // Search spans all report pages. A second real button deliberately shares the
  // title on Sales; select the item under the *current* page, never a global first().
  const current=outline.locator('.studio-outline-page').filter({has:page.locator('.studio-outline-page-head[data-current="true"]')});
  await expect(current).toHaveCount(1);
  const items=current.locator('.studio-outline-objects');
  const layer=items.getByRole('button').and(items.getByTitle(name,{exact:true}));
  await expect(layer).toHaveCount(1);
  await layer.press('Enter');
  await expect(page.locator('[data-visual="'+id+'"]')).toHaveClass(/\bselected\b/);
  await build(page);
}
async function capture(page,info,name,control){
  await control.scrollIntoViewIfNeeded();await page.evaluate(()=>document.fonts.ready);
  const geometry=await control.evaluate(el=>{const r=el.getBoundingClientRect(),container=el.querySelector('.modal-body')||el.closest('.pane-scroll'),points=[[.1,.2],[.9,.2],[.5,.5],[.1,.8],[.9,.8]];
    return {box:r.toJSON(),viewport:{width:innerWidth,height:innerHeight},text:el.textContent,focused:el===document.activeElement,rootOverflow:document.documentElement.scrollWidth-innerWidth,paneOverflow:container?container.scrollWidth-container.clientWidth:0,visible:r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&points.every(([x,y])=>el.contains(document.elementFromPoint(r.x+r.width*x,r.y+r.height*y)))};});
  await page.screenshot({path:info.outputPath(name+'.png'),animations:'disabled',caret:'hide'});
  await writeFile(info.outputPath(name+'.json'),JSON.stringify(geometry,null,2)+'\n');
  expect(geometry.visible).toBe(true);expect(geometry.rootOverflow).toBeLessThanOrEqual(1);expect(geometry.paneOverflow).toBeLessThanOrEqual(1);
}

test((baseline?'baseline: ':'candidate: ')+'source field review cancels safely, applies once and restores with undo',async({auditedPage:page,app,fixtureDir},info)=>{
 const width=page.viewportSize().width;await page.setViewportSize({width,height:width===375?812:900});
 const username='manufacturing_admin';expect((await page.request.post(app+'/api/auth/login',{data:{username,password:fixturePassword(app,username)}})).status()).toBe(200);
 const url=app+'/api/reports/'+report;
 const saved=await (await page.request.get(url)).json();const sourcePage=saved.doc.pages.find(p=>p.id==='parameter_source');
 // This is only owned synthetic fixture setup, never production publication.
 const common=await (await page.request.get(app+'/api/datasources/'+saved.datasourceId+'/common-columns')).json();
 for(const table of saved.model.tables)for(const col of table.columns)col.tech=common.names.includes(col.name.toLowerCase())||undefined;
 const source=sourcePage.visuals.find(v=>v.id==='customer_key');source.wells.axis[0].grain='raw';
 expect((await page.request.put(url,{data:{revision:saved.revision,doc:saved.doc,model:saved.model}})).status()).toBe(200);
 const protectedState=()=>{
  const read=(file,sql)=>{const db=new DatabaseSync(join(fixtureDir,file),{readOnly:true});try{return db.prepare(sql).all();}finally{db.close();}};
  return {policies:read('data/access.db','SELECT * FROM board_policies ORDER BY id'),reports:read('data/app.db','SELECT * FROM reports ORDER BY id').map(row=>row.id===report?{id:row.id,published:row.published_json,publishedAt:row.published_at,publishedRev:row.published_rev,model:row.model_json,visibility:row.visibility,viewers:row.viewer_ids_json,allowExport:row.allow_export}:row)};
 };
 const originalProtected=protectedState();
 const writes=[],dispatch=[];page.on('request',r=>{if(r.url()===url&&r.method()==='PUT')writes.push(r.postDataJSON());if(/\/(publish|prepare-parameter|parameter-context)$/.test(new URL(r.url()).pathname))dispatch.push(r.url());});
 await page.goto(app+'/edit/'+report+'?page=parameter_source&visual=customer_key');
 await selectLayer(page,'选择唯一客户编号','customer_key');
 const removeField=page.locator('.studio-inspector button.chip-x');
 await expect(removeField).toHaveCount(1);await capture(page,info,'before-field-edit',removeField);await removeField.press('Enter');
 if(baseline){
  await expect(dialog(page)).toHaveCount(0);await expect(removeField).toHaveCount(0);
  await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(1);
  await capture(page,info,'baseline-unreviewed-removal',page.locator('.studio-inspector .well-field-binding'));
  await undo(page).press('Enter');await expect(removeField).toHaveCount(1);await expect(page.locator('.save-state')).toHaveText('已保存');
  await page.locator('.studio-inspector .well-field-select').selectOption(JSON.stringify({kind:'column',table:'sales_orders',column:'department_id'}));
  await page.locator('.studio-inspector .well-field-binding button').press('Enter');
  await expect(dialog(page)).toHaveCount(0);await expect(page.locator('.save-state')).toHaveText('已保存');
  const changed=await (await page.request.get(url)).json();
  expect(changed.doc.pages.find(p=>p.id==='parameter_source').visuals.find(v=>v.id==='customer_key').wells.axis[0].field.column).toBe('department_id');
  await capture(page,info,'baseline-unreviewed-replacement',page.locator('.studio-inspector .well-field-binding'));
  expect(dispatch).toEqual([]);expect(protectedState()).toEqual(originalProtected);return;
 }
 await expect(dialog(page)).toBeVisible();await expect(dialog(page).getByRole('button',{name:'取消',exact:true})).toBeFocused();
 await expect(dialog(page)).toContainText('打开客户详情（授权参数）');await expect(dialog(page)).toContainText('未绑定字段');
 await capture(page,info,'field-removal-review',dialog(page));
 await page.keyboard.press('Escape');await expect(dialog(page)).toHaveCount(0);expect(writes).toHaveLength(0);await expect(removeField).toBeFocused();
 await removeField.press('Enter');await dialog(page).getByRole('button',{name:'仍然更改字段',exact:true}).press('Enter');
 await expect(removeField).toHaveCount(0);await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(1);
 await undo(page).press('Enter');await expect(removeField).toHaveCount(1);await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(2);
 const chooser=page.locator('.studio-inspector .well-field-select');
 await chooser.selectOption(JSON.stringify({kind:'column',table:'sales_orders',column:'department_id'}));
 await page.locator('.studio-inspector .well-field-binding button').press('Enter');
 await expect(dialog(page)).toBeVisible();await expect(dialog(page)).toContainText('原字段：');await expect(dialog(page)).toContainText('新字段：');
 await capture(page,info,'same-type-field-review',dialog(page));
 await dialog(page).getByRole('button',{name:'取消',exact:true}).press('Enter');expect(writes).toHaveLength(2);
 await chooser.selectOption(JSON.stringify({kind:'column',table:'customers',column:'name'}));
 await page.locator('.studio-inspector .well-field-binding button').press('Enter');
 await expect(dialog(page)).toBeVisible();await capture(page,info,'text-field-review',dialog(page));
 await dialog(page).getByRole('button',{name:'仍然更改字段',exact:true}).press('Enter');
 await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(3);
 await undo(page).press('Enter');await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(4);
 await page.reload();await selectLayer(page,'选择唯一客户编号','customer_key');await expect(undo(page)).toBeDisabled();
 const after=await (await page.request.get(url)).json();
 expect(after.doc.pages.find(p=>p.id==='parameter_source').visuals.find(v=>v.id==='customer_key').wells).toEqual(source.wells);
 expect(after.publishedAt).toBe(saved.publishedAt);expect(dispatch).toEqual([]);expect(protectedState()).toEqual(originalProtected);
});
