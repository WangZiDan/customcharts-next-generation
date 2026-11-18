import {fixturePassword} from './fixture.mjs';
import {test,expect} from './fixture.mjs';
async function login(page,app,user,password,path='/workspace?section=catalog'){
  await page.goto(app+path);
  await page.getByRole('textbox',{name:'用户名',exact:true}).fill(user);
  await page.getByLabel('密码',{exact:true}).fill(password);
  await page.getByRole('button',{name:'登录',exact:true}).click();
}
test('new metric is located without clearing search; draft survives reload, publication and viewer stay protected',async({auditedPage:page,app,browser},info)=>{
  await login(page,app,'manufacturing_admin',fixturePassword(app,'manufacturing_admin'));
  await expect(page.getByRole('heading',{name:'数据图谱',exact:true})).toBeVisible();
  const report=app+'/api/reports/r_manufacturing_review';
  const before=await (await page.request.get(report)).json();
  const published=await (await page.request.get(report+'/published')).json();
  const search=page.getByRole('textbox',{name:'搜索数据图谱',exact:true});
  await search.fill('sales_orders');
  await page.screenshot({path:info.outputPath('before-save.png'),animations:'disabled'});
  await page.getByRole('button',{name:'新建指标',exact:true}).click();
  const name=`合成 Save & Locate ${page.viewportSize().width}`;
  await page.getByRole('textbox',{name:'指标名称',exact:true}).fill(name);
  await page.screenshot({path:info.outputPath('configure-draft.png'),animations:'disabled'});
  const savedResponse=page.waitForResponse(r=>r.request().method()==='POST'&&r.url().endsWith('/measures'));
  await page.getByRole('button',{name:'保存到草稿模型',exact:true}).click();
  const response=await savedResponse;expect(response.status()).toBe(201);
  const saved=await response.json();
  const panel=page.getByRole('region',{name:'刚保存的草稿指标',exact:true});
  await expect(panel).toBeVisible();await expect(panel).toBeFocused();
  await expect(panel.getByRole('heading',{name,exact:true})).toBeVisible();
  await expect(panel.getByRole('status')).toHaveText('已保存到草稿模型 · 已定位新指标');
  await expect(search).toHaveValue('sales_orders');
  await expect(panel.getByRole('link')).toHaveAttribute('href','/edit/r_manufacturing_review?design=model');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  const after=await (await page.request.get(report)).json();
  expect(after.model.measures.length).toBe(before.model.measures.length+1);
  expect(after.model.measures.find(m=>m.id===saved.id)?.name).toBe(name);
  expect(after.revision).toBe(saved.revision);
  expect((await (await page.request.get(report+'/published')).json())).toEqual(published);
  await page.screenshot({path:info.outputPath('located-draft.png'),animations:'disabled'});
  // Search changes do not duplicate or hide the saved-result card.
  await search.fill(name);await expect(page.getByRole('heading',{name,exact:true})).toHaveCount(1);
  await panel.getByRole('button',{name:'收起保存结果',exact:true}).click();
  await expect(panel).toHaveCount(0);await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
  await page.reload();await expect(page.getByRole('heading',{name:'数据图谱',exact:true})).toBeVisible();
  await page.getByRole('button',{name:'指标',exact:true}).click();await search.fill(name);
  await expect(page.getByRole('heading',{name,exact:true})).toBeVisible();
  await page.screenshot({path:info.outputPath('reloaded-draft.png'),animations:'disabled'});
  const viewerContext=await browser.newContext({viewport:page.viewportSize()});
  try{
    const viewer=await viewerContext.newPage();
    const viewerErrors=[];viewer.on('pageerror',error=>viewerErrors.push(String(error)));
    viewer.on('console',message=>{if(message.type()==='error')viewerErrors.push(message.text());});
    await login(viewer,app,'manufacturing_viewer',fixturePassword(app,'manufacturing_viewer'),'/');
    await expect(viewer.getByRole('navigation',{name:'已发布看板',exact:true})).toBeAttached();
    await expect(viewer.getByRole('button',{name:'新建指标',exact:true})).toHaveCount(0);
    const restricted=await viewer.request.post(app+'/api/data-library/r_manufacturing_review/measures',{data:{revision:saved.revision,name:'不应保存的查看者指标',left:{table:before.model.tables[0].id,column:before.model.tables[0].columns[0].name,agg:'count'}}});
    expect(restricted.status()).toBe(403);
    expect(viewerErrors).toEqual([]);
    expect((await (await page.request.get(report)).json())).toEqual(after);
    expect((await (await page.request.get(report+'/published')).json())).toEqual(published);
  }finally{await viewerContext.close();}
  await info.attach('metric-proof',{body:JSON.stringify({synthetic:true,id:saved.id,revision:saved.revision,searchPreserved:true,loadedFromPersistedDraft:true,publishedUnchanged:true,viewerAuthorStatus:403}),contentType:'application/json'});
});
