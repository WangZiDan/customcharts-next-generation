import { writeFile } from 'node:fs/promises';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { test, expect, fixturePassword } from './fixture.mjs';

// Baseline: copy this spec alone into a separately built 630c326 checkout and run:
// CC_BUTTON_READINESS_CAPTURE=baseline npm run test:ui -- button-action-readiness.spec.mjs --grep 'stored report target'
// Candidate: npm run test:ui -- button-action-readiness.spec.mjs
// Each viewport owns random-account credentials, isolated SQLite and a real local server.
test.use({seedMode:'--report-parameter'});
const baseline = process.env.CC_BUTTON_READINESS_CAPTURE === 'baseline';
const report = 'r_manufacturing_review', pageId = 'parameter_source';
const endpoint = '/api/reports/' + report;
const destination = 'r_parameter_destination';
const stale = 'r_removed_synthetic_destination';
const status = page => page.getByRole('status', {name:'按钮配置检查', exact:true});
const form = page => page.locator('.button-action-editor');
const target = page => form(page).getByRole('combobox', {name:'目标已发布看板', exact:true});
const retry = page => page.getByRole('button', {name:'重新读取目标列表', exact:true});

function read(fixture, file, sql, ...args) {
  const db = new DatabaseSync(join(fixture,file),{readOnly:true});
  try { return db.prepare(sql).all(...args); } finally { db.close(); }
}
function snapshot(fixture) {
  return {reports:read(fixture,'data/app.db','SELECT * FROM reports ORDER BY id'),
    policies:read(fixture,'data/access.db','SELECT * FROM board_policies ORDER BY id')};
}
function unchangedPublications(before, after) {
  expect(after.policies).toEqual(before.policies);
  for (const original of before.reports) {
    const actual = after.reports.find(r=>r.id===original.id);
    if (original.id !== report) expect(actual).toEqual(original);
    else {
      for (const key of ['published_json','published_rev','published_at','model_json','allow_export','visibility','viewer_ids_json']) expect(actual[key],key).toEqual(original[key]);
    }
  }
}
async function getReport(page, app) {
  const response = await page.request.get(app+endpoint);
  expect(response.status()).toBe(200);
  return response.json();
}
function actionOf(saved,id) { return saved.doc.pages.find(p=>p.id===pageId).visuals.find(v=>v.id===id).buttonAction; }
async function signIn(page, app, username) {
  expect((await page.request.post(app+'/api/auth/login',{data:{username,password:fixturePassword(app,username)}})).status()).toBe(200);
  const auth=await page.request.get(app+'/api/auth/state');
  expect(auth.status()).toBe(200); expect((await auth.json()).user.username).toBe(username);
}
async function initialize(page, app, configure) {
  const width = page.viewportSize().width;
  await page.setViewportSize({width,height:{1440:900,1366:768,375:812}[width]});
  await signIn(page,app,'manufacturing_admin');
  const saved=await getReport(page,app);
  const common=await page.request.get(app+'/api/datasources/'+saved.datasourceId+'/common-columns');
  expect(common.status()).toBe(200);
  const {names}=await common.json();
  for(const table of saved.model.tables) for(const col of table.columns) col.tech=names.includes(col.name.toLowerCase()) || undefined;
  configure?.(saved);
  expect((await page.request.put(app+endpoint,{data:{doc:saved.doc,model:saved.model,revision:saved.revision}})).status()).toBe(200);
  return getReport(page,app);
}
async function open(page,app,id) {
  await page.goto(app+'/edit/'+report+'?page='+pageId+'&visual='+id);
  await expect(page.locator('[data-visual="'+id+'"]')).toHaveClass(/selected/);
  await page.getByRole('group',{name:'分析工具面板'}).getByRole('button',{name:'构建',exact:true}).click();
  await expect(form(page)).toBeVisible();
  await expect(page.locator('.save-state')).toHaveText('已保存');
}
// Same audit as auditedPage, except the expected resource message for one injected 503 and
// one real reader-only 403 on the exact parameter-targets endpoint. All other errors fail.
async function audit(page,app,info,{faultPath}={}) {
  const errors=[], external=[], forbidden=[], expectedErrors=[], responses=[];
  page.on('pageerror',e=>errors.push(e.stack||String(e)));
  page.on('console',m=>{
    if(m.type()!=='error') return;
    if(faultPath && m.location().url===app+faultPath && /^Failed to load resource: the server responded with a status of (?:503|403)\b/.test(m.text())) expectedErrors.push(m.text());
    else errors.push(m.text());
  });
  page.on('response',r=>{if(faultPath && r.url()===app+faultPath) responses.push(r.status());});
  page.on('request',r=>{if(/\/(prepare-parameter|parameter-context|publish|export|refresh-page)(?:\?|$)/.test(new URL(r.url()).pathname)) forbidden.push([r.method(),new URL(r.url()).pathname]);});
  page.on('download',()=>forbidden.push('download'));
  await page.context().route('**/*',route=>{
    if(new URL(route.request().url()).origin!==app){external.push(route.request().url());return route.abort();}
    return route.continue();
  });
  return async()=>{
    await info.attach('runtime-audit',{body:JSON.stringify({errors,external,forbidden,expectedErrors,responses}),contentType:'application/json'});
    expect(errors).toEqual([]); expect(external).toEqual([]); expect(forbidden).toEqual([]);
    if(faultPath) for(const expected of [503,403]) expect(responses.filter(s=>s===expected)).toHaveLength(1);
  };
}
async function capture(page,info,name,control) {
  await control.scrollIntoViewIfNeeded();
  await page.evaluate(()=>document.fonts.ready);
  const measurement=await control.evaluate(el=>{
    const r=el.getBoundingClientRect(),pane=el.closest('.pane-scroll');
    const points=[[.1,.2],[.9,.2],[.5,.5],[.1,.8],[.9,.8]];
    return {box:r.toJSON(),viewport:{width:innerWidth,height:innerHeight},text:el.textContent,
      value:el.value??null,state:el.getAttribute('data-state'),focused:el===document.activeElement,
      visible:r.left>=0&&r.right<=innerWidth+1&&r.top>=0&&r.bottom<=innerHeight+1&&points.every(([x,y])=>el.contains(document.elementFromPoint(r.x+r.width*x,r.y+r.height*y))),
      rootOverflow:document.documentElement.scrollWidth-innerWidth,paneOverflow:pane?pane.scrollWidth-pane.clientWidth:0};
  });
  await page.screenshot({path:info.outputPath(name+'.png'),animations:'disabled',caret:'hide'});
  await writeFile(info.outputPath(name+'.json'),JSON.stringify(measurement,null,2)+'\n');
  expect(measurement.visible).toBe(true); expect(measurement.rootOverflow).toBeLessThanOrEqual(1); expect(measurement.paneOverflow).toBeLessThanOrEqual(1);
}

test('stored report target stays distinct from blank and author replacement survives reopening',async({page,app,fixtureDir,browser},info)=>{
  const finish=await audit(page,app,info);
  await info.attach('runtime',{body:JSON.stringify({node:process.version,browser:browser.version(),synthetic:true}),contentType:'application/json'});
  await initialize(page,app,saved=>{
    const p=saved.doc.pages.find(p=>p.id===pageId), seed=p.visuals.find(v=>v.id==='parameter_go');
    seed.buttonAction={kind:'reportLink',label:'已存目标待检查',reportId:stale};
    p.visuals.push({...structuredClone(seed),id:'blank_link',y:400,buttonAction:{kind:'reportLink',label:'新链接待配置',reportId:''}});
  });
  const initial=snapshot(fixtureDir);
  await open(page,app,'parameter_go');
  await expect(target(page).locator('option[value="'+destination+'"]')).toHaveCount(1);
  expect(actionOf(await getReport(page,app),'parameter_go').reportId).toBe(stale);
  if(baseline){
    await expect(target(page)).toHaveValue('');
    await expect(target(page).locator('option:checked')).toHaveText('选择当前可访问的已发布看板');
    await expect(status(page)).toHaveCount(0);
    await capture(page,info,'stale-target',target(page));
  }else{
    await expect(status(page)).toHaveAttribute('data-state','stale');
    await expect(target(page)).toHaveValue(stale);
    await expect(target(page).locator('option:checked')).not.toHaveText(/选择当前可访问/);
    await expect(form(page)).not.toContainText(stale);
    await capture(page,info,'stale-status',status(page));
    await target(page).focus(); await capture(page,info,'stale-target',target(page));
  }
  await page.waitForTimeout(900);
  expect(snapshot(fixtureDir)).toEqual(initial);
  await open(page,app,'blank_link');
  await expect(target(page)).toHaveValue('');
  if(!baseline){await expect(status(page)).toHaveAttribute('data-state','missing');await capture(page,info,'blank-status',status(page));}
  await capture(page,info,'blank-target',target(page));
  if(baseline){await page.waitForTimeout(900);expect(snapshot(fixtureDir)).toEqual(initial);await finish();return;}
  await open(page,app,'parameter_go');
  await expect(status(page)).toHaveAttribute('data-state','stale');
  await target(page).selectOption(destination);
  await expect(status(page)).toHaveAttribute('data-state','ready');
  await expect.poll(async()=>actionOf(await getReport(page,app),'parameter_go')).toEqual({kind:'reportLink',label:'已存目标待检查',reportId:destination});
  await expect(page.locator('.save-state')).toHaveText('已保存');
  const expected=JSON.parse(initial.reports.find(r=>r.id===report).doc_json);
  expected.pages.find(p=>p.id===pageId).visuals.find(v=>v.id==='parameter_go').buttonAction.reportId=destination;
  expect((await getReport(page,app)).doc).toEqual(expected);
  await open(page,app,'parameter_go');
  await expect(status(page)).toHaveAttribute('data-state','ready');
  await expect(target(page)).toHaveValue(destination);
  await capture(page,info,'reopened-status',status(page));
  await target(page).focus(); await capture(page,info,'reopened-target',target(page));
  unchangedPublications(initial,snapshot(fixtureDir));
  await finish();
});

test('parameter target loading failure retries without clearing the saved receiver or invoking it',async({page,app,fixtureDir,browser},info)=>{
  test.skip(baseline,'The baseline capture is the stored-report-target case only.');
  const path=endpoint+'/parameter-targets';
  const finish=await audit(page,app,info,{faultPath:path});
  await info.attach('runtime',{body:JSON.stringify({node:process.version,browser:browser.version(),synthetic:true}),contentType:'application/json'});
  const saved=await initialize(page,app), original=actionOf(saved,'parameter_go'), initial=snapshot(fixtureDir);
  let calls=0,release;
  const gate=new Promise(resolve=>{release=resolve;});
  await page.route(app+path,async route=>{
    calls++;
    if(calls===1){await gate;return route.fulfill({status:503,contentType:'application/json',body:JSON.stringify({error:'合成测试：临时不可用'})});}
    return route.continue();
  });
  await open(page,app,'parameter_go');
  const receiver=form(page).getByRole('combobox',{name:'跨看板参数目标',exact:true});
  await expect(status(page)).toHaveAttribute('data-state','loading');
  await expect(receiver).toHaveValue(JSON.stringify([original.reportId,original.pageId]));
  await capture(page,info,'loading-status',status(page));
  release();
  await expect(status(page)).toHaveAttribute('data-state','error');
  await capture(page,info,'failed-status',status(page));
  await expect(receiver).toHaveValue(JSON.stringify([original.reportId,original.pageId]));
  expect(actionOf(await getReport(page,app),'parameter_go')).toEqual(original);
  await retry(page).focus(); await page.keyboard.press('Enter');
  await expect(status(page)).toHaveAttribute('data-state','ready');
  await expect(receiver.locator('option:checked')).toContainText('合成客户详情看板');
  await expect(receiver).toHaveAccessibleDescription('合成客户详情看板 / 客户详情受理页 / customer_id (number)');
  expect(calls).toBe(2);
  await capture(page,info,'recovered-status',status(page));
  await receiver.focus(); await capture(page,info,'recovered-target',receiver);
  // The editor is still open while another tab changes the same browser session to a
  // genuine view-only synthetic account. This endpoint response comes from Fastify.
  await signIn(page,app,'manufacturing_department');
  const rejected=page.waitForResponse(r=>r.url()===app+path && r.status()===403);
  await retry(page).press('Enter');
  expect((await rejected).status()).toBe(403);
  await expect(status(page)).toHaveAttribute('data-state','denied');
  await signIn(page,app,'manufacturing_admin');
  await expect(receiver).toHaveValue(JSON.stringify([original.reportId,original.pageId]));
  await expect(form(page)).not.toContainText('合成客户详情看板');
  await capture(page,info,'permission-denied',status(page));
  await retry(page).press('Space');
  await expect(status(page)).toHaveAttribute('data-state','ready');
  expect(calls).toBe(4);
  await page.waitForTimeout(900); expect(snapshot(fixtureDir)).toEqual(initial);
  await open(page,app,'parameter_go');
  await expect(status(page)).toHaveAttribute('data-state','ready');
  await expect(receiver).toHaveValue(JSON.stringify([original.reportId,original.pageId]));
  await page.waitForTimeout(900); expect(snapshot(fixtureDir)).toEqual(initial);
  await finish();
});

test('local navigation Excel and required page-filter mappings become configured and persist',async({page,app,fixtureDir},info)=>{
  test.skip(baseline,'Local-kind readiness is candidate-only.');
  const finish=await audit(page,app,info);
  await initialize(page,app,saved=>{
    const p=saved.doc.pages.find(p=>p.id===pageId);
    // Add a real, field-bound table to the same disposable authoring page; leave
    // the published snapshot untouched. Its saved columns come from the seed.
    const detail=saved.doc.pages.flatMap(p=>p.visuals).find(v=>v.type==='table'&&v.wells.columns?.length);
    expect(detail).toBeTruthy();
    p.visuals.push({...structuredClone(detail),id:'authoring_detail',x:24,y:520,w:800,h:300});
    p.visuals.find(v=>v.id==='parameter_go').buttonAction={kind:'navigate',label:'本地动作配置验收',pageId:'',carry:[]};
  });
  const initial=snapshot(fixtureDir);
  const combo=name=>form(page).getByRole('combobox',{name,exact:true});
  const expectedDoc=JSON.parse(initial.reports.find(r=>r.id===report).doc_json);
  async function savedAction(expected) {
    await expect.poll(async()=>actionOf(await getReport(page,app),'parameter_go')).toEqual(expected);
    await expect(page.locator('.save-state')).toHaveText('已保存');
    expectedDoc.pages.find(p=>p.id===pageId).visuals.find(v=>v.id==='parameter_go').buttonAction=expected;
    expect((await getReport(page,app)).doc).toEqual(expectedDoc);
    unchangedPublications(initial,snapshot(fixtureDir));
  }
  // The stored fixture and the authorized editor response are intentionally different:
  // scopedDoc removes a navigate action with no accessible destination, including a blank one.
  const seedAction={kind:'navigate',label:'本地动作配置验收',pageId:'',carry:[]};
  expect(actionOf({doc:expectedDoc},'parameter_go')).toEqual(seedAction);
  expect(actionOf(await getReport(page,app),'parameter_go')).toBeUndefined();
  await open(page,app,'parameter_go');
  const label=form(page).getByRole('textbox',{name:'按钮文字',exact:true}), icon=combo('按钮图标');
  await expect(label).toHaveValue('查看详情');
  await expect(icon).toHaveValue('arrow');
  await expect(status(page)).toHaveAttribute('data-state','missing');
  await expect(combo('按钮参数来源').locator('option:checked')).toHaveText('不传递参数');
  await combo('按钮目标页面').selectOption('sales');
  await expect(status(page)).toHaveAttribute('data-state','ready');
  await savedAction({kind:'navigate',label:'查看详情',icon:'arrow',pageId:'sales',carry:[]});
  // Author distinct appearance through the UI only after the target is valid.
  const appearance={label:'本地动作配置验收',icon:'none'};
  await label.fill(appearance.label);
  await icon.selectOption(appearance.icon);
  await savedAction({kind:'navigate',...appearance,pageId:'sales',carry:[]});
  await open(page,app,'parameter_go');
  await expect(label).toHaveValue(appearance.label);
  await expect(icon).toHaveValue(appearance.icon);

  await combo('按钮点击动作').selectOption('exportExcel');
  await expect(status(page)).toHaveAttribute('data-state','missing');
  await combo('Excel 目标明细表').selectOption('authoring_detail');
  await expect(status(page)).toHaveAttribute('data-state','ready');
  await savedAction({kind:'exportExcel',...appearance,targetVisualId:'authoring_detail'});
  await open(page,app,'parameter_go');
  await expect(combo('Excel 目标明细表')).toHaveValue('authoring_detail');
  await expect(label).toHaveValue(appearance.label);
  await expect(icon).toHaveValue(appearance.icon);
  await expect(status(page)).toHaveAttribute('data-state','ready');

  await combo('按钮点击动作').selectOption('applyPageFilter');
  await expect(status(page)).toHaveAttribute('data-state','missing');
  const source=combo('按钮参数来源');
  await expect(source.locator('option:checked')).toHaveText('选择来源字段');
  await expect(source.locator('option').filter({hasText:'不传递参数'})).toHaveCount(0);
  const field={table:'sales_orders',column:'customer_id'};
  const value=JSON.stringify(field);
  await source.selectOption(value);
  await expect(combo('按钮参数目标')).toHaveValue(value);
  await expect(status(page)).toHaveAttribute('data-state','ready');
  const action={kind:'applyPageFilter',...appearance,carry:[{source:field,target:field}]};
  await savedAction(action);
  await open(page,app,'parameter_go');
  await expect(combo('按钮点击动作')).toHaveValue('applyPageFilter');
  await expect(label).toHaveValue(appearance.label);
  await expect(icon).toHaveValue(appearance.icon);
  await expect(source).toHaveValue(value);
  await expect(combo('按钮参数目标')).toHaveValue(value);
  await expect(status(page)).toHaveAttribute('data-state','ready');
  await capture(page,info,'local-filter-ready',status(page));
  await capture(page,info,'local-filter-mapping',combo('按钮参数目标'));
  await page.waitForTimeout(900);
  await savedAction(action);
  await finish();
});
