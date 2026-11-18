import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { test, expect, fixturePassword } from './fixture.mjs';

// Copy this spec alone to the separately built 9e82625 chart-guard + f1c7478
// readiness baseline; CC_CHART_BUTTON_CAPTURE=baseline npm run test:ui -- chart-button-dependencies.spec.mjs
// Candidate uses the same command without CC_CHART_BUTTON_CAPTURE.
test.use({seedMode:'--report-parameter'});
const baseline=process.env.CC_CHART_BUTTON_CAPTURE==='baseline';
const report='r_manufacturing_review', pageId='parameter_source', targetId='customer_key';
const selector=page=>page.getByRole('combobox',{name:'更改当前类型',exact:true});
const dialog=page=>page.getByRole('dialog',{name:'更改图表类型',exact:true});
const undo=page=>page.getByRole('button',{name:'撤销（Ctrl+Z）',exact:true});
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
async function selectLayer(page,name){
  if(!await page.getByRole('complementary',{name:'组件与图层',exact:true}).isVisible())await page.getByRole('button',{name:'组件与图层',exact:true}).press('Enter');
  await page.getByRole('button',{name:'页面与图层',exact:true}).click();
  await page.getByRole('textbox',{name:'查找页面或组件'}).fill(name);
  await page.locator('.studio-outline-objects').getByTitle(name,{exact:true}).press('Enter');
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
for(const kind of ['reportParameter','exportExcel'])test(kind+' lossless chart conversion reviews dependent buttons and undo restores readiness',async({auditedPage:page,app,fixtureDir},info)=>{
  const width=page.viewportSize().width;await page.setViewportSize({width,height:{1440:900,1366:768,375:812}[width]});
  const username='manufacturing_admin';expect((await page.request.post(app+'/api/auth/login',{data:{username,password:fixturePassword(app,username)}})).status()).toBe(200);
  const url=app+'/api/reports/'+report,saved=await read(page,url);
  const {names}=await read(page,app+'/api/datasources/'+saved.datasourceId+'/common-columns');
  for(const table of saved.model.tables)for(const col of table.columns)col.tech=names.includes(col.name.toLowerCase())||undefined;
  const source=visual(saved.doc,targetId),button=visual(saved.doc,'parameter_go');
  const sourceType=kind==='reportParameter'?'slicer':'table',nextType=kind==='reportParameter'?'table':'slicer';
  source.type=sourceType;source.format.title.text='依赖检查源组件';
  const binding={...source.wells.axis[0],agg:'none',grain:'raw'};
  source.wells={[sourceType==='slicer'?'axis':'columns']:[binding]};
  button.buttonAction=kind==='reportParameter'?{kind,label:'检查客户参数按钮',sourceVisualId:targetId,reportId:'r_parameter_destination',pageId:'customer_detail'}:{kind,label:'检查明细导出按钮',targetVisualId:targetId};
  button.format.title={...button.format.title,text:'依赖检查按钮'};
  const p=saved.doc.pages.find(p=>p.id===pageId);
  p.visuals.push({...structuredClone(source),id:'unlinked',x:24,y:540,format:{...source.format,title:{...source.format.title,text:'独立组件'}}});
  p.visuals.push({...structuredClone(button),id:'unrelated_button',x:400,y:540,format:{...button.format,title:{...button.format.title,text:'不相关按钮'}},buttonAction:{kind:'navigate',label:'不相关按钮',pageId:'sales',carry:[]}});
  // Same visual ID exists on another page, but that page's reference must not be attributed to this page.
  const other=saved.doc.pages.find(p=>p.id==='sales');
  other.visuals.push({...structuredClone(source),id:'unlinked',format:{...source.format,title:{...source.format.title,text:'其他页同标识组件'}}});
  other.visuals.push({...structuredClone(button),id:'other_page_button',format:{...button.format,title:{...button.format.title,text:'其他页按钮'}},buttonAction:kind==='reportParameter'?{...button.buttonAction,sourceVisualId:'unlinked',label:'其他页按钮'}:{...button.buttonAction,targetVisualId:'unlinked',label:'其他页按钮'}});
  expect((await page.request.put(url,{data:{revision:saved.revision,doc:saved.doc,model:saved.model}})).status()).toBe(200);
  const initial=snapshot(fixtureDir),originalDoc=rawDoc(initial),original=visual(originalDoc,targetId),originalAction=visual(originalDoc,'parameter_go').buttonAction;
  expect(original.slicer).toBeUndefined();expect(original.sort).toBeUndefined();expect(original.topN).toBeUndefined();
  const kept=structuredClone(binding);if(nextType==='slicer')delete kept.agg;
  const expectedWells={[nextType==='slicer'?'axis':'columns']:[kept]};
  const writes=[],dispatch=[];
  page.on('request',r=>{
    const path=new URL(r.url()).pathname;
    if(r.url()===url&&r.method()==='PUT')writes.push(r.postDataJSON());
    if(/\/(prepare-parameter|parameter-context|publish|export|refresh-page)$/.test(path)||
        (path==='/api/query'&&r.method()==='POST'&&r.postDataJSON()?.exportRows))dispatch.push(path);
  });
  page.on('download',()=>dispatch.push('download'));
  await page.goto(app+'/edit/'+report+'?page='+pageId+'&visual='+targetId);await build(page);
  await expect(selector(page)).toHaveValue(sourceType);await expect(page.locator('.save-state')).toHaveText('已保存');
  await selectLayer(page,'依赖检查按钮');await expect(status(page)).toHaveAttribute('data-state','ready');
  await selectLayer(page,'依赖检查源组件');await expect(selector(page)).toHaveValue(sourceType);
  await capture(page,info,'before',selector(page));
  await selector(page).selectOption(nextType);
  if(baseline){
    await expect(dialog(page)).toHaveCount(0);await expect(selector(page)).toHaveValue(nextType);
    await expect.poll(()=>visual(rawDoc(snapshot(fixtureDir)),targetId).type).toBe(nextType);
    const actual=visual(rawDoc(snapshot(fixtureDir)),targetId);
    expect(actual.wells).toEqual(expectedWells);expect(writes).toHaveLength(1);
    expect(visual(rawDoc(snapshot(fixtureDir)),'parameter_go').buttonAction).toEqual(originalAction);
    await capture(page,info,'applied-without-review',selector(page));
    expect(protectedState(snapshot(fixtureDir))).toEqual(protectedState(initial));expect(dispatch).toEqual([]);return;
  }
  await expect(dialog(page)).toBeVisible();await expect(dialog(page).getByRole('button',{name:'取消',exact:true})).toBeFocused();
  await expect(dialog(page).getByRole('heading',{name:'受影响的本页按钮（1）',exact:true})).toBeVisible();
  await expect(dialog(page)).toContainText(originalAction.label);
  await expect(dialog(page)).toContainText(kind==='reportParameter'?'跨看板参数：这个对象不再是来源切片器，请为按钮改选来源。':'Excel 导出：这个对象不再是目标明细表，请为按钮改选明细表。');
  await expect(dialog(page)).not.toContainText('r_parameter_destination');await expect(dialog(page)).not.toContainText('customer_detail');
  await expect(dialog(page)).not.toContainText('不相关按钮');await expect(dialog(page)).not.toContainText('其他页按钮');
  await expect(dialog(page).getByRole('heading',{name:/移除的字段绑定/})).toHaveCount(0);
  await capture(page,info,'dependency-review',dialog(page));
  await page.keyboard.press('Escape');await expect(dialog(page)).toHaveCount(0);await expect(selector(page)).toBeFocused();
  await page.waitForTimeout(900);expect(snapshot(fixtureDir)).toEqual(initial);expect(writes).toEqual([]);
  await selector(page).selectOption(nextType);await expect(dialog(page).getByRole('button',{name:'取消',exact:true})).toBeFocused();
  await page.keyboard.press('Enter');await expect(dialog(page)).toHaveCount(0);await expect(selector(page)).toHaveValue(sourceType);
  await page.waitForTimeout(900);expect(snapshot(fixtureDir)).toEqual(initial);expect(writes).toEqual([]);
  await selector(page).selectOption(nextType);await dialog(page).getByRole('button',{name:'仍然更改',exact:true}).press('Enter');
  await expect(selector(page)).toHaveValue(nextType);
  await expect.poll(()=>visual(rawDoc(snapshot(fixtureDir)),targetId).type).toBe(nextType);
  await expect(page.locator('.save-state')).toHaveText('已保存');
  const converted=rawDoc(snapshot(fixtureDir)),expected=structuredClone(originalDoc);
  visual(expected,targetId).type=nextType;visual(expected,targetId).wells=expectedWells;
  expect(converted).toEqual(expected);
  expect(visual(converted,'parameter_go').buttonAction).toEqual(originalAction);expect(writes).toHaveLength(1);
  await selectLayer(page,'依赖检查按钮');await expect(status(page)).toHaveAttribute('data-state','stale');
  await capture(page,info,'button-stale',status(page));
  // Stay in this editor: GET may legitimately sanitize invalid Excel actions; never
  // reload that scoped response and save it back as if it were the original draft.
  await undo(page).press('Enter');await expect(status(page)).toHaveAttribute('data-state','ready');
  await expect.poll(()=>rawDoc(snapshot(fixtureDir))).toEqual(originalDoc);await expect(page.locator('.save-state')).toHaveText('已保存');
  await capture(page,info,'button-restored',status(page));expect(writes).toHaveLength(2);
  await selectLayer(page,'依赖检查源组件');await expect(selector(page)).toHaveValue(sourceType);
  expect(visual(rawDoc(snapshot(fixtureDir)),targetId)).toEqual(original);
  // The unlinked same-page component is referenced only on another page. Its
  // lossless conversion must remain immediate, not trigger an unrelated warning.
  await selectLayer(page,'独立组件');await selector(page).selectOption(nextType);await expect(dialog(page)).toHaveCount(0);await expect(selector(page)).toHaveValue(nextType);
  await expect.poll(()=>visual(rawDoc(snapshot(fixtureDir)),'unlinked').type).toBe(nextType);
  expect(visual(rawDoc(snapshot(fixtureDir)),'parameter_go').buttonAction).toEqual(originalAction);
  expect(protectedState(snapshot(fixtureDir))).toEqual(protectedState(initial));expect(dispatch).toEqual([]);
  await writeFile(info.outputPath('dependency-results.json'),JSON.stringify({kind,viewport:page.viewportSize(),original,converted:visual(converted,targetId),originalAction,confirmationWrites:1,cancelWrites:0,undoRestored:true,unrelatedWarning:false,publishedAndPoliciesUnchanged:true},null,2)+'\n');
});
