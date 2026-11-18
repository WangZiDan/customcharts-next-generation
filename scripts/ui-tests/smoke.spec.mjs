import {fixturePassword} from './fixture.mjs';
import {test, expect} from './fixture.mjs';
import AxeBuilder from '@axe-core/playwright';

async function audit(page, info, state) {
  const result = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  await info.attach(`axe-${state}`, {body:JSON.stringify({state,violations:result.violations,incomplete:result.incomplete},null,2),contentType:'application/json'});
  // Baseline is deliberately not a compliance pass: strict structural control checks only.
  const strict = new Set(['button-name','image-alt','label','select-name']);
  expect(result.violations.filter(v=>strict.has(v.id)), `${state}: unnamed interactive control`).toEqual([]);
}

test('real synthetic dashboard login, responsive viewer and accessibility baseline', async ({auditedPage:page, app}, info) => {
  await page.goto(app+'/');
  await expect(page.locator('input[name=username]')).toBeVisible();
  await audit(page,info,'login');
  await page.screenshot({path:info.outputPath('login.png'),animations:'disabled'});
  await page.locator('input[name=username]').fill('manufacturing_viewer');
  await page.locator('input[name=password]').fill(fixturePassword(app,'manufacturing_viewer'));
  await page.getByRole('button',{name:'登录',exact:true}).click();
  const nav=page.getByRole('navigation',{name:'已发布看板',exact:true});
  await expect(nav).toBeAttached();
  if (page.viewportSize().width < 760) await page.getByRole('button',{name:'打开主导航',exact:true}).click();
  await expect(nav).toBeVisible();
  await nav.getByRole('link').first().click();
  await expect(page.getByText('3,000',{exact:true}).first()).toBeVisible();
  await expect(page.locator('.viewer-stage canvas').first()).toBeVisible();
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath('viewer.png'),animations:'disabled'});
  await audit(page,info,'viewer');
  const open=page.getByRole('button',{name:'目录与筛选',exact:true});
  await open.click();
  await expect(page.getByRole('complementary',{name:'分析导航与筛选'})).toBeVisible();
  await page.screenshot({path:info.outputPath('filters-open.png'),animations:'disabled'});
  await page.getByRole('button',{name:'关闭目录与筛选',exact:true}).click();
  await expect(open).toBeFocused();
});

test('create real bound chart and reopen persisted configuration', async ({auditedPage:page,app}, info) => {
  test.skip(info.project.name !== 'chromium-1440', 'Authoring slice at desktop; viewer responsive coverage is separate');
  await page.goto(app+'/edit/r_manufacturing_review');
  await page.locator('input[name=username]').fill('manufacturing_admin');
  await page.locator('input[name=password]').fill(fixturePassword(app,'manufacturing_admin'));
  await page.getByRole('button',{name:'登录',exact:true}).click();
  await expect(page.getByLabel('看板名称')).toBeVisible();
  const read=async()=> (await (await page.request.get(app+'/api/reports/r_manufacturing_review')).json()).doc.pages.flatMap(p=>p.visuals);
  const before=(await read()).map(v=>v.id);
  const dock=page.getByRole('complementary',{name:'组件与图层',exact:true});
  await dock.getByRole('button',{name:'组件库',exact:true}).click();
  await dock.getByRole('textbox',{name:'搜索组件',exact:true}).fill('columnClustered');
  await dock.locator('[data-component-type="columnClustered"]').click();
  await expect(page.locator('.save-state')).toHaveText('已保存');
  const created=(await read()).filter(v=>!before.includes(v.id));
  expect(created).toHaveLength(1);
  const id=created[0].id;
  const dataButton=page.getByRole('group',{name:'分析工具面板'}).getByRole('button',{name:'字段',exact:true});
  if (await dataButton.getAttribute('aria-pressed')!=='true') await dataButton.click();
  await page.getByRole('textbox',{name:'搜索模型字段',exact:true}).fill('销售净额');
  const measure=page.locator('.frow').filter({hasText:'销售净额（元）'});
  await measure.locator('label.checkbox').click();
  await expect(measure.getByRole('checkbox')).toBeChecked();
  await expect(page.locator('.save-state')).toHaveText('已保存');
  const bound=(await read()).find(v=>v.id===id);
  expect(Object.values(bound.wells).flat().some(w=>w.measureId==='sales_yuan')).toBe(true);
  await expect(page.locator(`[data-visual="${id}"] canvas`)).toBeVisible();
  await page.screenshot({path:info.outputPath('bound-chart.png'),animations:'disabled'});
  await page.reload();
  await expect(page.getByLabel('看板名称')).toBeVisible();
  expect((await read()).find(v=>v.id===id).wells).toEqual(bound.wells);
  await expect(page.locator(`[data-visual="${id}"] canvas`)).toBeVisible();
  await page.screenshot({path:info.outputPath('reopened-chart.png'),animations:'disabled'});
});
