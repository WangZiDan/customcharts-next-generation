import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { writeFile } from 'node:fs/promises';
import { test, expect, fixturePassword } from './fixture.mjs';

// Baseline runs carry only this spec onto a separately built, unchanged pre-fix
// version; CC_COPY_BUTTON_CAPTURE=baseline explicitly reproduces its old binding.
test.use({seedMode:'--report-parameter'});
const baseline=process.env.CC_COPY_BUTTON_CAPTURE==='baseline';
const reportId='r_manufacturing_review',sourcePageId='parameter_source',sourceId='customer_key',buttonId='parameter_go';
const status=page=>page.getByRole('status',{name:'按钮配置检查',exact:true});
const undo=page=>page.getByRole('button',{name:'撤销（Ctrl+Z）',exact:true});
const redo=page=>page.getByRole('button',{name:'重做（Ctrl+Y）',exact:true});
const sourcePage=doc=>doc.pages.find(p=>p.id===sourcePageId);
function snapshot(dir){
  const rows=(file,sql)=>{const db=new DatabaseSync(join(dir,file),{readOnly:true});try{return db.prepare(sql).all();}finally{db.close();}};
  return {reports:rows('data/app.db','SELECT * FROM reports ORDER BY id'),policies:rows('data/access.db','SELECT * FROM board_policies ORDER BY id')};
}
const rawDoc=s=>JSON.parse(s.reports.find(r=>r.id===reportId).doc_json);
function protectedState(s){return {policies:s.policies,reports:s.reports.map(r=>r.id===reportId?{id:r.id,published:r.published_json,publishedAt:r.published_at,publishedRev:r.published_rev,model:r.model_json,allowExport:r.allow_export,visibility:r.visibility,viewers:r.viewer_ids_json}:r)};}
async function read(page,url){const response=await page.request.get(url);expect(response.status()).toBe(200);return response.json();}
async function build(page){const button=page.getByRole('group',{name:'分析工具面板'}).getByRole('button',{name:'构建',exact:true});await expect(button).toBeVisible();if(await button.getAttribute('aria-pressed')!=='true')await button.press('Enter');}
async function keyboard(page,key){await build(page);await page.getByRole('group',{name:'分析工具面板'}).getByRole('button',{name:'构建',exact:true}).focus();await page.keyboard.press(key);}
async function selectVisual(page,current,id){
  const view=page.locator('.studio-report'),toggle=view.getByRole('button',{name:'组件与图层',exact:true});
  await expect(toggle).toHaveAttribute('aria-controls','studio-library-dock');await expect(toggle).toHaveAttribute('aria-expanded',/^(true|false)$/);
  if(await toggle.getAttribute('aria-expanded')==='false')await toggle.press('Enter');
  const dock=view.getByRole('complementary',{name:'组件与图层',exact:true});await expect(dock).toBeVisible();
  const tab=dock.getByRole('group',{name:'组件与图层切换',exact:true}).getByRole('button',{name:'页面与图层',exact:true});
  if(await tab.getAttribute('aria-pressed')==='false')await tab.press('Enter');
  const outline=dock.getByRole('complementary',{name:'页面与图层',exact:true});
  const target=current.visuals.find(v=>v.id===id);expect(target).toBeTruthy();
  await outline.getByRole('textbox',{name:'查找页面或组件',exact:true}).fill(target.format.title.text);
  const section=outline.locator('.studio-outline-page').filter({has:page.locator('.studio-outline-page-head[data-current="true"]')});await expect(section).toHaveCount(1);
  // Duplicate titles are intentional. Resolve the exact ID's stable position in
  // the persisted current page, then verify the actual selected canvas identity.
  const siblings=current.visuals.filter(v=>v.format.title.text===target.format.title.text);
  const matches=section.locator('.studio-outline-objects').getByRole('button').and(section.getByTitle(target.format.title.text,{exact:true}));
  await expect(matches).toHaveCount(siblings.length);await matches.nth(siblings.findIndex(v=>v.id===id)).press('Enter');
  await expect(page.locator('[data-visual="'+id+'"]')).toHaveClass(/\bselected\b/);await build(page);
}
async function choosePage(page,name){const tab=page.locator('.page-tab').filter({has:page.getByText(name,{exact:true})});await expect(tab).toHaveCount(1);await tab.click();await expect(tab).toHaveClass(/\bactive\b/);}
async function capture(page,info,name,control){
  await control.scrollIntoViewIfNeeded();await page.evaluate(()=>document.fonts.ready);
  const geometry=await control.evaluate(el=>{const r=el.getBoundingClientRect(),pane=el.querySelector('.modal-body')||el.closest('.pane-scroll');return {box:r.toJSON(),viewport:{width:innerWidth,height:innerHeight},text:el.textContent,rootOverflow:document.documentElement.scrollWidth-innerWidth,paneOverflow:pane?pane.scrollWidth-pane.clientWidth:0,visible:r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&[[.1,.2],[.9,.2],[.5,.5],[.1,.8],[.9,.8]].every(([x,y])=>el.contains(document.elementFromPoint(r.x+r.width*x,r.y+r.height*y))) };});
  await page.screenshot({path:info.outputPath(name+'.png'),animations:'disabled',caret:'hide'});await writeFile(info.outputPath(name+'.json'),JSON.stringify(geometry,null,2)+'\n');
  expect(geometry.visible).toBe(true);expect(geometry.rootOverflow).toBeLessThanOrEqual(1);expect(geometry.paneOverflow).toBeLessThanOrEqual(1);
}
for(const kind of ['reportParameter','exportExcel'])test((baseline?'baseline: ':'')+kind+' copied page and selection keep their own local button references',async({auditedPage:page,app,fixtureDir},info)=>{
  test.setTimeout(150000);
  const width=page.viewportSize().width;await page.setViewportSize({width,height:{1440:900,1366:768,375:812}[width]});
  const username='manufacturing_admin';expect((await page.request.post(app+'/api/auth/login',{data:{username,password:fixturePassword(app,username)}})).status()).toBe(200);
  const url=app+'/api/reports/'+reportId,saved=await read(page,url),p=sourcePage(saved.doc);
  const {names}=await read(page,app+'/api/datasources/'+saved.datasourceId+'/common-columns');for(const table of saved.model.tables)for(const col of table.columns)col.tech=names.includes(col.name.toLowerCase())||undefined;
  p.name='复制按钮检查';const source=p.visuals.find(v=>v.id===sourceId),button=p.visuals.find(v=>v.id===buttonId);p.visuals=[source,button];p.links=[];
  source.type=kind==='reportParameter'?'slicer':'table';source.format.title.text='需要一起复制的客户组件';source.wells={[kind==='reportParameter'?'axis':'columns']:[{...source.wells.axis[0],agg:'none',grain:'raw'}]};
  button.format.title={...button.format.title,text:'复制后的本页按钮'};button.buttonAction=kind==='reportParameter'?{kind,label:'使用本页客户来源',sourceVisualId:sourceId,reportId:'r_parameter_destination',pageId:'customer_detail'}:{kind,label:'导出本页客户明细',targetVisualId:sourceId};
  const destination=saved.doc.pages.find(cp=>cp.id==='sales');destination.name='跨页粘贴检查';destination.visuals=[{...structuredClone(source),format:{...structuredClone(source.format),title:{...source.format.title,text:'别页同 ID 的无关客户组件'}}}];destination.links=[];
  expect((await page.request.put(url,{data:{revision:saved.revision,doc:saved.doc,model:saved.model}})).status()).toBe(200);
  const initial=snapshot(fixtureDir),original=rawDoc(initial),originalPage=sourcePage(original),originalAction=originalPage.visuals.find(v=>v.id===buttonId).buttonAction;
  const ref=kind==='reportParameter'?'sourceVisualId':'targetVisualId',picker=page.getByRole('combobox',{name:kind==='reportParameter'?'跨看板参数来源':'Excel 目标明细表',exact:true});
  const writes=[],dispatch=[];page.on('request',r=>{const path=new URL(r.url()).pathname;if(r.url()===url&&r.method()==='PUT')writes.push(r.postDataJSON());if(/\/(prepare-parameter|parameter-context|publish|export|refresh-page)$/.test(path)||(path==='/api/query'&&r.method()==='POST'&&r.postDataJSON()?.exportRows))dispatch.push(path);});page.on('download',()=>dispatch.push('download'));
  const current=()=>rawDoc(snapshot(fixtureDir));
  async function savedExactly(expected){await expect.poll(current).toEqual(expected);await expect(page.locator('.save-state')).toHaveText('已保存');expect(protectedState(snapshot(fixtureDir))).toEqual(protectedState(initial));expect(dispatch).toEqual([]);}
  async function inspectButton(currentPage,id,target,state='ready'){await selectVisual(page,currentPage,id);await expect(status(page)).toHaveAttribute('data-state',state);await expect(picker).toHaveValue(target);}
  function assertPair(copies){expect(copies).toHaveLength(2);const s=copies.find(v=>v.type===source.type),b=copies.find(v=>v.buttonAction?.kind===kind);expect(s.id).not.toBe(sourceId);expect(b.id).not.toBe(buttonId);expect(b.buttonAction).toEqual({...originalAction,[ref]:s.id});expect(s.wells[Object.keys(s.wells)[0]][0].id).not.toBe(Object.values(source.wells)[0][0].id);return {source:s,button:b};}
  await page.goto(app+'/edit/'+reportId+'?page='+sourcePageId+'&visual='+buttonId);await inspectButton(originalPage,buttonId,sourceId);await expect(undo(page)).toBeDisabled();await capture(page,info,'original-ready',status(page));
  await page.getByRole('button',{name:'页面操作',exact:true}).press('Enter');await page.getByRole('button',{name:'复制这一页',exact:true}).press('Enter');
  await expect.poll(()=>current().pages.length).toBe(original.pages.length+1);await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(1);
  const duplicated=current(),copy=duplicated.pages.find(cp=>!original.pages.some(op=>op.id===cp.id));expect(copy).toBeTruthy();expect(sourcePage(duplicated)).toEqual(originalPage);expect(duplicated.pages.filter(cp=>cp.id!==copy.id)).toEqual(original.pages);
  const copiedSource=copy.visuals.find(v=>v.type===source.type),copiedButton=copy.visuals.find(v=>v.buttonAction?.kind===kind);
  if(baseline){expect(copiedButton.buttonAction).toEqual(originalAction);expect(copy.visuals.some(v=>v.id===sourceId)).toBe(false);await inspectButton(copy,copiedButton.id,sourceId,'stale');await capture(page,info,'page-copy-stale',status(page));expect(protectedState(snapshot(fixtureDir))).toEqual(protectedState(initial));expect(dispatch).toEqual([]);return;}
  assertPair(copy.visuals);await inspectButton(copy,copiedButton.id,copiedSource.id);await capture(page,info,'page-copy-ready',status(page));
  await undo(page).press('Enter');await savedExactly(original);await expect(undo(page)).toBeDisabled();expect(writes).toHaveLength(2);
  await redo(page).press('Enter');await savedExactly(duplicated);expect(writes).toHaveLength(3);await choosePage(page,copy.name);await inspectButton(copy,copiedButton.id,copiedSource.id);
  await page.reload();await choosePage(page,copy.name);await inspectButton(copy,copiedButton.id,copiedSource.id);await capture(page,info,'page-copy-reopened',status(page));await savedExactly(duplicated);
  // Reopening starts a fresh history. Group and paste both cloned objects through
  // actual keyboard controls; metadata grouping must not break ID remapping.
  await choosePage(page,originalPage.name);await keyboard(page,'Control+a');await page.getByRole('button',{name:'组合',exact:true}).press('Enter');
  await expect.poll(()=>sourcePage(current()).visuals.every(v=>!!v.groupId)).toBe(true);await expect(page.locator('.save-state')).toHaveText('已保存');const grouped=current();
  await keyboard(page,'Control+c');const beforePaste=writes.length;await keyboard(page,'Control+v');await expect.poll(()=>sourcePage(current()).visuals.length).toBe(4);await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(beforePaste+1);
  const pasted=current(),pastedPage=sourcePage(pasted),newPair=assertPair(pastedPage.visuals.filter(v=>![sourceId,buttonId].includes(v.id)));
  expect(newPair.source.groupId).toBeTruthy();expect(newPair.source.groupId).toBe(newPair.button.groupId);expect(newPair.source.groupId).not.toBe(sourcePage(grouped).visuals[0].groupId);expect(pastedPage.visuals.filter(v=>[sourceId,buttonId].includes(v.id))).toEqual(sourcePage(grouped).visuals);
  // Selecting a grouped member intentionally selects the group, so undo group
  // paste before proving the independent copied-button selector on the next step.
  await undo(page).press('Enter');await savedExactly(grouped);await redo(page).press('Enter');await savedExactly(pasted);await undo(page).press('Enter');await savedExactly(grouped);await undo(page).press('Enter');await savedExactly(duplicated);
  await keyboard(page,'Control+a');const beforeDuplicate=writes.length;await keyboard(page,'Control+d');await expect.poll(()=>sourcePage(current()).visuals.length).toBe(4);await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(beforeDuplicate+1);
  const samePage=current(),same=sourcePage(samePage),pair=assertPair(same.visuals.filter(v=>![sourceId,buttonId].includes(v.id)));await inspectButton(same,pair.button.id,pair.source.id);await capture(page,info,'selection-copy-ready',status(page));await undo(page).press('Enter');await savedExactly(duplicated);
  // A different page deliberately contains an unrelated object with the SAME
  // raw source ID. Button-only paste must reject, not silently bind to that object.
  await inspectButton(originalPage,buttonId,sourceId);await keyboard(page,'Control+c');await choosePage(page,destination.name);
  const beforeRejected=snapshot(fixtureDir),beforeRejectedWrites=writes.length;await keyboard(page,'Control+v');
  const refusal=page.getByRole('dialog',{name:'未粘贴组件',exact:true});await expect(refusal).toBeVisible();
  await expect(refusal).toContainText('没有粘贴。跨页复制交互按钮时，请同时复制它引用的来源切片器或目标明细表。');await expect(refusal.getByRole('button',{name:'返回编辑',exact:true})).toBeFocused();
  await capture(page,info,'cross-page-paste-rejected',refusal);await page.keyboard.press('Escape');await expect(refusal).toHaveCount(0);
  await page.waitForTimeout(900);expect(snapshot(fixtureDir)).toEqual(beforeRejected);expect(writes).toHaveLength(beforeRejectedWrites);
  // Rejection preserves the clipboard. Returning and pasting on the SAME page
  // retains the original valid source without changing remote published targets.
  await choosePage(page,originalPage.name);const beforeButtonPaste=writes.length;await keyboard(page,'Control+v');await expect.poll(()=>sourcePage(current()).visuals.length).toBe(3);await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(beforeButtonPaste+1);
  const single=current(),singlePage=sourcePage(single),buttonOnly=singlePage.visuals.find(v=>![sourceId,buttonId].includes(v.id));expect(buttonOnly.buttonAction).toEqual(originalAction);expect(buttonOnly.x).toBe(Math.max(0,Math.min(button.x+24,originalPage.width-button.w)));expect(buttonOnly.y).toBe(Math.max(0,Math.min(button.y+24,originalPage.height-button.h)));await inspectButton(singlePage,buttonOnly.id,sourceId);await capture(page,info,'button-only-original-source',status(page));await undo(page).press('Enter');await savedExactly(duplicated);
  // Recovery-positive: copying the WHOLE pair into the same collision page is
  // allowed, but must reference its new local copy, never that page's old ID.
  await choosePage(page,originalPage.name);await keyboard(page,'Control+a');await keyboard(page,'Control+c');await choosePage(page,destination.name);
  const destinationBefore=duplicated.pages.find(cp=>cp.id===destination.id),beforePairPaste=writes.length;
  await keyboard(page,'Control+v');await expect(refusal).toHaveCount(0);
  await expect.poll(()=>current().pages.find(cp=>cp.id===destination.id).visuals.length).toBe(destinationBefore.visuals.length+2);
  await expect(page.locator('.save-state')).toHaveText('已保存');expect(writes).toHaveLength(beforePairPaste+1);
  const crossPageDoc=current(),crossPage=crossPageDoc.pages.find(cp=>cp.id===destination.id);
  const crossPair=assertPair(crossPage.visuals.filter(v=>!destinationBefore.visuals.some(prior=>prior.id===v.id)));
  expect(crossPair.button.buttonAction[ref]).not.toBe(sourceId);
  expect(crossPage.visuals.filter(v=>destinationBefore.visuals.some(prior=>prior.id===v.id))).toEqual(destinationBefore.visuals);
  expect({...crossPage,visuals:destinationBefore.visuals}).toEqual(destinationBefore);
  expect(crossPageDoc.pages.filter(cp=>cp.id!==destination.id)).toEqual(duplicated.pages.filter(cp=>cp.id!==destination.id));
  expect({...crossPageDoc,pages:duplicated.pages}).toEqual(duplicated);
  await inspectButton(crossPage,crossPair.button.id,crossPair.source.id);await capture(page,info,'cross-page-pair-ready',status(page));await savedExactly(crossPageDoc);
  await undo(page).press('Enter');await savedExactly(duplicated);expect(writes).toHaveLength(beforePairPaste+2);
  await writeFile(info.outputPath('copy-results.json'),JSON.stringify({kind,viewport:page.viewportSize(),referenceField:ref,pageCopy:{originalSourceId:sourceId,copiedSourceId:copiedSource.id,copiedButtonId:copiedButton.id},pageCopyWrites:1,undoRedoExact:true,reopenedReady:true,groupPasteAtomic:true,groupIdentitiesFresh:true,selectionDuplicateAtomic:true,buttonOnlySamePageRetainsSource:true,crossPageCollisionRejected:true,crossPageRejectedWrites:0,clipboardSurvivesRejection:true,crossPagePairTargetsFreshLocalCopy:true,crossPagePairPasteWrites:1,crossPagePairUndoWrites:1,crossPageCollisionObjectUnchanged:true,originalPageUnchanged:true,publishedAndPoliciesUnchanged:true,noActionDispatch:true},null,2)+'\n');
});
