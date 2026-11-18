import {fixturePassword} from './fixture.mjs';
import {test, expect} from './fixture.mjs';
test('reader rail keyboard entry, immediate Escape and nonmodal Tab preserve page selection', async ({auditedPage:page,app}) => {
  await page.goto(app+'/view/r_manufacturing_review');
  await page.locator('input[name=username]').fill('manufacturing_viewer');
  await page.locator('input[name=password]').fill(fixturePassword(app,'manufacturing_viewer'));
  await page.getByRole('button',{name:'登录',exact:true}).click();
  const open=page.getByRole('button',{name:/^目录与筛选/});
  const close=page.getByRole('button',{name:'关闭目录与筛选',exact:true});
  const rail=page.getByRole('complementary',{name:'分析导航与筛选'});
  await expect(open).toBeVisible();
  for(let i=0;i<2;i++) {
    await open.focus(); await open.press('Enter'); await expect(close).toBeFocused();
    await close.press('Escape'); await expect(open).toBeFocused(); await expect(rail).toBeHidden();
  }
  await open.press('Enter'); await close.press('Tab');
  await expect(rail.getByRole('navigation',{name:'分析页面'}).getByRole('button').first()).toBeFocused();
  await page.keyboard.press('Shift+Tab'); await expect(close).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  expect(await page.locator('#reader-navigation').evaluate(el=>el.contains(document.activeElement))).toBe(false);
  await close.click(); await open.click(); await expect(close).toBeFocused();
  const pages=rail.getByRole('navigation',{name:'分析页面'}).getByRole('button');
  const selector=page.getByRole('combobox',{name:'当前看板页面'});
  const values=await selector.locator('option').evaluateAll(options=>options.map(o=>o.value));
  expect(values.length).toBeGreaterThan(1);
  await pages.nth(1).click(); await expect(selector).toHaveValue(values[1]); await expect(open).toBeFocused();
  await selector.selectOption(values[0]); await expect(selector).toHaveValue(values[0]);
  await expect(rail).toBeHidden();
});
