import {fixturePassword} from './fixture.mjs';
import {test,expect} from './fixture.mjs';
test('component search hands off focus without inserting and recovers filtered empty lists',async({auditedPage:page,app},info)=>{
  await page.goto(app+'/edit/r_manufacturing_review');
  await page.getByRole('textbox',{name:'用户名',exact:true}).fill('manufacturing_admin');
  await page.getByLabel('密码',{exact:true}).fill(fixturePassword(app,'manufacturing_admin'));
  await page.getByRole('button',{name:'登录',exact:true}).click();
  const library=page.getByRole('region',{name:'组件库',exact:true});
  await expect(page.locator('.editor')).toBeAttached();
  if(page.viewportSize().width===375){
    await page.screenshot({path:info.outputPath('mobile-affordance.png'),animations:'disabled'});
    // Baseline exposes a real compact drawer at 375px. Open it through its normal control.
    if(!await library.isVisible()){
      const toggle=page.getByRole('button',{name:'组件与图层',exact:true});
      await expect(toggle).toBeVisible();await toggle.click();
    }
  }
  await expect(library).toBeVisible();
  const search=library.getByRole('textbox',{name:'搜索组件',exact:true});
  await library.getByRole('button',{name:'表格',exact:true}).click();await search.fill('line');
  await expect(library.locator('[data-component-type]')).toHaveCount(0);
  await page.screenshot({path:info.outputPath(process.env.CC_SEARCH_BASELINE ? 'before-empty.png':'after-empty.png'),animations:'disabled'});
  if(process.env.CC_SEARCH_BASELINE)return;
  await library.getByRole('button',{name:'重置筛选',exact:true}).click();
  await expect(search).toBeFocused();await expect(search).toHaveValue('');
  await expect(library.locator('[data-component-type]')).toHaveCount(36);
  await search.fill('line');
  const count=await page.locator('[data-visual]').count();
  const first=library.locator('[data-component-type="line"]');
  await search.press('ArrowDown');await expect(first).toBeFocused();
  expect(await page.locator('[data-visual]').count()).toBe(count);
  await search.focus();await search.press('Enter');await expect(first).toBeFocused();
  expect(await page.locator('[data-visual]').count()).toBe(count);
  await page.screenshot({path:info.outputPath('keyboard-result.png'),animations:'disabled'});
  await first.press('Enter');await expect(page.locator('[data-visual]')).toHaveCount(count+1);
  // Existing narrow-screen insertion opens properties and closes the library. Reopen normally.
  if(page.viewportSize().width===375) await page.getByRole('button',{name:'组件与图层',exact:true}).click();
  await search.focus();await search.press('Escape');await expect(search).toHaveValue('');
  await expect(library.locator('[data-component-type]')).toHaveCount(36);
  await search.fill('不存在');await library.getByRole('button',{name:'清除组件搜索',exact:true}).click();await expect(search).toBeFocused();
  await library.getByRole('button',{name:'收藏',exact:true}).click();
  await expect(library.getByText('还没有收藏组件。切换到所有组件，点击星标收藏。')).toBeVisible();
  await library.getByRole('button',{name:'重置筛选',exact:true}).click();
  await expect(library.locator('[data-component-type]')).toHaveCount(36);
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  await page.screenshot({path:info.outputPath('recovered-inserted.png'),animations:'disabled'});
});
