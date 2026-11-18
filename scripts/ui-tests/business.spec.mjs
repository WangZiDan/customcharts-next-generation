import {fixturePassword} from './fixture.mjs';
import {test, expect} from './fixture.mjs';
const visual=(page,id)=>page.locator(`[data-visual="${id}"]`);
async function login(page,app,path) {
  await page.goto(app+path);
  await page.getByRole('textbox',{name:'用户名',exact:true}).fill('manufacturing_viewer');
  await page.getByLabel('密码',{exact:true}).fill(fixturePassword(app,'manufacturing_viewer'));
  await page.getByRole('button',{name:'登录',exact:true}).click();
}
async function phone(page) {
  if(page.viewportSize().width<760) {
    await page.getByRole('button',{name:'手机单列阅读',exact:true}).click();
    await expect(page.getByRole('button',{name:'恢复原始画布',exact:true})).toBeVisible();
  }
}

test.describe('authorized single-customer navigation',()=> {
  test.use({seedMode:'--report-parameter'});
  test('typed customer selection opens authorized report and real matching rows',async({auditedPage:page,app},info)=>{
    await login(page,app,'/view/r_manufacturing_review?page=parameter_source');
    const picker=visual(page,'customer_key');
    await expect(picker.getByRole('checkbox',{name:'1',exact:true})).toBeAttached();
    await phone(page);
    await picker.locator('.slicer-items').getByText('1',{exact:true}).click();
    await expect(picker.getByRole('checkbox',{name:'1',exact:true})).toBeChecked();
    await expect(visual(page,'parameter_source_count').getByText('20',{exact:true})).toBeVisible();
    await page.screenshot({path:info.outputPath('customer-source.png'),animations:'disabled'});
    const response=page.waitForResponse(r=>r.status()===200 && r.request().method()==='POST' && r.url().endsWith('/api/query') && r.request().postDataJSON()?.visualId==='customer_count');
    await visual(page,'parameter_go').getByRole('button').press('Enter');
    const received=await response;
    expect((await received.json()).main.rows).toEqual([[20]]);
    await expect(page).toHaveURL(app+'/view/r_parameter_destination');
    await expect(visual(page,'customer_count').getByText('20',{exact:true})).toBeVisible();
    await expect(page.getByRole('status').filter({hasText:'跨看板单键上下文已验证'})).toBeVisible();
    const rows=visual(page,'customer_rows').locator('table tbody tr');
    await expect(rows).toHaveCount(20);
    const actual=await rows.evaluateAll(rows=>rows.map(row=>[...row.querySelectorAll('td')].slice(0,3).map(td=>Number(td.textContent))));
    expect(actual.every(([id,customer])=>id<=2000 && customer===1)).toBe(true);
    expect(new Set(actual.map(([id])=>id)).size).toBe(20);
    expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
    await info.attach('customer-result',{body:JSON.stringify({synthetic:true,count:20,uniqueOrders:20,allCustomerIds:1,authorizedIdUpperBound:2000,urlHasNoParameter:new URL(page.url()).search===''}),contentType:'application/json'});
    await page.screenshot({path:info.outputPath('customer-target.png'),animations:'disabled'});
  });
});

test.describe('same-page business action and chart linkage',()=> {
  test.use({seedMode:'--page-filter'});
  test('button narrows real linked chart and table then restores authored defaults',async({auditedPage:page,app},info)=>{
    await login(page,app,'/view/r_manufacturing_review?page=page_filter_review');
    const count=visual(page,'filter_count');
    await expect(count.getByText('670',{exact:true})).toBeVisible();
    await phone(page);
    const initialUrl=page.url();
    const snapshot=await (await page.request.get(app+'/api/reports/r_manufacturing_review/published')).json();
    await page.screenshot({path:info.outputPath('filter-before.png'),animations:'disabled'});
    const apply=visual(page,'filter_apply').getByRole('button');
    await apply.press('Enter');
    await expect(count.getByText('6',{exact:true})).toBeVisible();
    const rows=visual(page,'filter_detail').locator('table tbody tr');
    await expect(rows).toHaveCount(6);
    const actual=await rows.evaluateAll(rows=>rows.map(row=>[...row.querySelectorAll('td')].slice(0,3).map(td=>Number(td.textContent))));
    expect(actual.every(([id,department,customer])=>id<=2000&&department===1&&customer===1)).toBe(true);
    expect(new Set(actual.map(([id])=>id)).size).toBe(6);
    const chips=page.getByRole('region',{name:'当前生效的筛选'}).getByRole('listitem').filter({hasText:'按钮「按同号客户收窄（合成映射）」'});
    await expect(chips).toHaveCount(1);
    await expect(page).toHaveURL(initialUrl);
    await page.screenshot({path:info.outputPath('filter-after.png'),animations:'disabled'});
    await apply.press('Enter');
    await expect(chips).toHaveCount(1);
    await visual(page,'filter_reset').getByRole('button').press('Enter');
    await expect(count.getByText('670',{exact:true})).toBeVisible();
    await expect(chips).toHaveCount(0);
    expect((await (await page.request.get(app+'/api/reports/r_manufacturing_review/published')).json()).doc).toEqual(snapshot.doc);
    await page.screenshot({path:info.outputPath('filter-restored.png'),animations:'disabled'});
    await info.attach('filter-result',{body:JSON.stringify({synthetic:true,countBefore:670,countAfter:6,countRestored:670,uniqueMatchingOrders:6,publishedDefinitionUnchanged:true}),contentType:'application/json'});
  });
});
