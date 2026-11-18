import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { test, expect, fixturePassword } from './fixture.mjs';

test.use({seedMode:'--report-parameter'});
const baseline=process.env.CC_DELETE_BUTTON_CAPTURE==='baseline';
const report='r_manufacturing_review', pageId='parameter_source', targetId='customer_key';
const dialog=page=>page.getByRole('dialog',{name:'删除选中的组件',exact:true});
const undo=page=>page.getByRole('button',{name:'撤销（Ctrl+Z）',exact:true});
const redo=page=>page.getByRole('button',{name:'重做（Ctrl+Y）',exact:true});
const status=page=>page.getByRole('status',{name:'按钮配置检查',exact:true});
function snapshot(dir){
  const rows=(file,sql)=>{const db=new DatabaseSync(join(dir,file),{readOnly:true});try{return db.prepare(sql).all();}finally{db.close();}};
  return {reports:rows('data/app.db','SELECT * FROM reports ORDER BY id'),policies:rows('data/access.db','SELECT * FROM board_policies ORDER BY id')};
}
const rawDoc=s=>JSON.parse(s.reports.find(r=>r.id===report).doc_json);
const visual=(doc,id,p=pageId)=>doc.pages.find(page=>page.id===p).visuals.find(v=>v.id===id);
function protectedState(s){return {policies:s.policies,reports:s.reports.map(r=>r.id===report?{id:r.id,published:r.published_json,publishedAt:r.published_at,publishedRev:r.published_rev,model:r.model_json,allowExport:r.allow_export,visibility:r.visibility,viewers:r.viewer_ids_json}:r)};}
async function read(page,url){const r=await page.request.get(url);expect(r.status()).toBe(200);return r.json();}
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
async function remove(page,method){
  if(method==='toolbar')return page.getByRole('button',{name:'删除（Delete）',exact:true}).press('Enter');
  if(method==='context'){
    const frame=page.locator('[data-visual="'+targetId+'"]');
    await expect(frame).toHaveClass(/\bselected\b/);
    await frame.scrollIntoViewIfNeeded();await frame.click({button:'right',position:{x:14,y:12}});
    return page.locator('.canvas-context[role="menu"]').getByRole('button',{name:'删除',exact:true}).click();
  }
  // Focus an ordinary existing button, not an input where Delete edits text.
  await page.getByRole('group',{name:'分析工具面板'}).getByRole('button',{name:'构建',exact:true}).focus();
  await page.keyboard.press(method);
}
for(const kind of ['reportParameter','exportExcel'])test((baseline?'baseline: ':'')+kind+' deletion reviews surviving button dependencies',async({auditedPage:page,app,fixtureDir,browser},info)=>{
  const width=page.viewportSize().width;await page.setViewportSize({width,height:{1440:900,1366:768,375:812}[width]});
  // A desktop pointer has a context menu; mobile can delete via its exposed keyboard route.
  const method=width===1440?'context':width===1366?'toolbar':'Delete';
  const username='manufacturing_admin';expect((await page.request.post(app+'/api/auth/login',{data:{username,password:fixturePassword(app,username)}})).status()).toBe(200);
  const url=app+'/api/reports/'+report,saved=await read(page,url);
  const {names}=await read(page,app+'/api/datasources/'+saved.datasourceId+'/common-columns');
  for(const table of saved.model.tables)for(const col of table.columns)col.tech=names.includes(col.name.toLowerCase())||undefined;
  const source=visual(saved.doc,targetId),button=visual(saved.doc,'parameter_go');
  source.type=kind==='reportParameter'?'slicer':'table';source.format.title.text='依赖检查源组件';
  source.wells={[kind==='reportParameter'?'axis':'columns']:[{...source.wells.axis[0],agg:'none',grain:'raw'}]};
  button.buttonAction=kind==='reportParameter'?{kind,label:'检查客户参数按钮',sourceVisualId:targetId,reportId:'r_parameter_destination',pageId:'customer_detail'}:{kind,label:'检查明细导出按钮',targetVisualId:targetId};
  button.format.title={...button.format.title,text:'依赖检查按钮'};
  const p=saved.doc.pages.find(p=>p.id===pageId);
  p.visuals.push({...structuredClone(source),id:'unlinked',x:24,y:540,format:{...source.format,title:{...source.format.title,text:'独立组件'}}});
  p.visuals.push({...structuredClone(button),id:'unrelated_button',x:400,y:540,format:{...button.format,title:{...button.format.title,text:'不相关按钮'}},buttonAction:{kind:'navigate',label:'不相关按钮',pageId:'sales',carry:[]}});
  const other=saved.doc.pages.find(p=>p.id==='sales');
  other.visuals.push({...structuredClone(source),id:'other_page_source',format:{...source.format,title:{...source.format.title,text:'其他页同标识组件'}}});
  other.visuals.push({...structuredClone(button),id:'other_page_button',buttonAction:kind==='reportParameter'?{...button.buttonAction,sourceVisualId:'other_page_source',label:'其他页按钮'}:{...button.buttonAction,targetVisualId:'other_page_source',label:'其他页按钮'}});
  expect((await page.request.put(url,{data:{revision:saved.revision,doc:saved.doc,model:saved.model}})).status()).toBe(200);
  const initial=snapshot(fixtureDir),original=rawDoc(initial),writes=[],dispatch=[];
  page.on('request',r=>{if(r.url()===url&&r.method()==='PUT')writes.push(r.postDataJSON());if(/\/(prepare-parameter|parameter-context|publish|export|refresh-page)$/.test(new URL(r.url()).pathname)||(new URL(r.url()).pathname==='/api/query'&&r.postDataJSON()?.exportRows))dispatch.push(r.url());});
  page.on('download',()=>dispatch.push('download'));
  await page.goto(app+'/edit/'+report+'?page='+pageId+'&visual='+targetId);await build(page);
  await selectLayer(page,'依赖检查按钮','parameter_go');await expect(status(page)).toHaveAttribute('data-state','ready');
  await selectLayer(page,'依赖检查源组件',targetId);await expect(undo(page)).toBeDisabled();
  const toolbar=page.getByRole('button',{name:'删除（Delete）',exact:true});
  const sourceType=page.getByRole('combobox',{name:'更改当前类型',exact:true});
  await expect(sourceType).toHaveValue(kind==='reportParameter'?'slicer':'table');
  await capture(page,info,'before',width===375?sourceType:toolbar);await remove(page,method);
  const deleted=structuredClone(original);deleted.pages.find(p=>p.id===pageId).visuals=deleted.pages.find(p=>p.id===pageId).visuals.filter(v=>v.id!==targetId);
  if(!baseline){
    await expect(dialog(page)).toBeVisible();await expect(dialog(page).getByRole('button',{name:'取消',exact:true})).toBeFocused();
    await expect(dialog(page)).toContainText(button.buttonAction.label);await expect(dialog(page)).toContainText('依赖检查源组件');
    for(const hidden of ['其他页按钮','不相关按钮','r_parameter_destination','customer_detail'])await expect(dialog(page)).not.toContainText(hidden);
    await capture(page,info,'dependency-review',dialog(page));
    await page.keyboard.press('Escape');await expect(dialog(page)).toHaveCount(0);await page.waitForTimeout(900);
    expect(snapshot(fixtureDir)).toEqual(initial);expect(writes).toEqual([]);await expect(undo(page)).toBeDisabled();
    await remove(page,'Backspace');await expect(dialog(page).getByRole('button',{name:'取消',exact:true})).toBeFocused();await page.keyboard.press('Enter');
    await expect(dialog(page)).toHaveCount(0);await page.waitForTimeout(900);expect(snapshot(fixtureDir)).toEqual(initial);expect(writes).toEqual([]);
    await remove(page,method);await dialog(page).getByRole('button',{name:'仍然删除',exact:true}).press('Enter');
  }else await expect(dialog(page)).toHaveCount(0);
  await expect.poll(()=>rawDoc(snapshot(fixtureDir))).toEqual(deleted);await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(1);
  await selectLayer(page,'依赖检查按钮','parameter_go');await expect(status(page)).toHaveAttribute('data-state','stale');await capture(page,info,baseline?'deleted-without-review':'button-stale',status(page));
  expect(protectedState(snapshot(fixtureDir))).toEqual(protectedState(initial));
  if(baseline){expect(dispatch).toEqual([]);return;}
  await undo(page).press('Enter');await expect(status(page)).toHaveAttribute('data-state','ready');await expect.poll(()=>rawDoc(snapshot(fixtureDir))).toEqual(original);await expect(undo(page)).toBeDisabled();expect(writes).toHaveLength(2);
  await redo(page).press('Enter');await expect(status(page)).toHaveAttribute('data-state','stale');await expect.poll(()=>rawDoc(snapshot(fixtureDir))).toEqual(deleted);expect(writes).toHaveLength(3);
  await undo(page).press('Enter');await expect(status(page)).toHaveAttribute('data-state','ready');await expect.poll(()=>rawDoc(snapshot(fixtureDir))).toEqual(original);expect(writes).toHaveLength(4);
  // Reopen only after undo: GET intentionally sanitizes invalid Excel actions.
  await page.reload();await selectLayer(page,'依赖检查按钮','parameter_go');await expect(status(page)).toHaveAttribute('data-state','ready');await expect(undo(page)).toBeDisabled();await capture(page,info,'restored-reopened',status(page));
  expect(rawDoc(snapshot(fixtureDir))).toEqual(original);
  await selectLayer(page,'独立组件','unlinked');await remove(page,'toolbar');await expect(dialog(page)).toHaveCount(0);
  await expect.poll(()=>!!visual(rawDoc(snapshot(fixtureDir)),'unlinked')).toBe(false);
  await undo(page).press('Enter');await expect.poll(()=>rawDoc(snapshot(fixtureDir))).toEqual(original);
  // Intentionally deleting all current-page objects removes dependents too.
  await selectLayer(page,'依赖检查源组件',targetId);await page.getByRole('group',{name:'分析工具面板'}).getByRole('button',{name:'构建',exact:true}).focus();await page.keyboard.press('Control+a');await page.keyboard.press('Delete');
  await expect(dialog(page)).toHaveCount(0);await expect.poll(()=>rawDoc(snapshot(fixtureDir)).pages.find(p=>p.id===pageId).visuals.length).toBe(0);
  await undo(page).press('Enter');await expect.poll(()=>rawDoc(snapshot(fixtureDir))).toEqual(original);
  const context=await browser.newContext();try{
    const viewer='manufacturing_viewer';expect((await context.request.post(app+'/api/auth/login',{data:{username:viewer,password:fixturePassword(app,viewer)}})).status()).toBe(200);
    const denied=await context.request.put(url,{data:{revision:(await read(page,url)).revision,doc:deleted,model:saved.model}});expect(denied.status()).toBe(403);
    const reader=await context.newPage();
    const blocked=reader.waitForResponse(r=>r.url()===url&&r.request().method()==='GET');
    await reader.goto(app+'/edit/'+report+'?page='+pageId+'&visual='+targetId);
    expect((await blocked).status()).toBe(403);
    await expect(reader.getByRole('button',{name:'返回工作区',exact:true})).toBeVisible();
    await expect(reader.getByRole('button',{name:'删除（Delete）',exact:true})).toHaveCount(0);
    await reader.keyboard.press('Delete');await reader.keyboard.press('Backspace');
  }finally{await context.close();}
  expect(rawDoc(snapshot(fixtureDir))).toEqual(original);expect(protectedState(snapshot(fixtureDir))).toEqual(protectedState(initial));expect(dispatch).toEqual([]);
  await writeFile(info.outputPath('deletion-results.json'),JSON.stringify({kind,method,viewport:page.viewportSize(),originalSource:visual(original,targetId),originalButton:visual(original,'parameter_go'),cancelWrites:0,confirmWrites:1,undoRedo:true,reopened:true,unrelatedImmediate:true,allDependentsDeletedImmediate:true,viewerWriteDenied:true,publishedAndPoliciesUnchanged:true},null,2)+'\n');
});
