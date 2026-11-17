import {test,expect,login,settleFonts} from './fixture.mjs';
test.use({seedMode:'--page-filter'});
test('mobile active filter controls golden',async({auditedPage:page,app},info)=>{
  await login(page,app,'/view/r_manufacturing_review?page=page_filter_review');
  const count=page.locator('[data-visual="filter_count"]');
  await expect(count.getByText('670',{exact:true})).toBeVisible();
  await page.locator('[data-visual="filter_apply"]').getByRole('button').press('Enter');
  await expect(count.getByText('6',{exact:true})).toBeVisible();
  const controls=page.getByRole('region',{name:'当前生效的筛选',exact:true});
  await expect(controls.getByRole('listitem')).toHaveCount(3);
  await expect(controls.getByRole('button',{name:'清除全部',exact:true})).toBeVisible();
  await controls.scrollIntoViewIfNeeded();
  await settleFonts(page);
  await expect(controls).toHaveScreenshot('active-filter-controls.png');
  await controls.screenshot({path:info.outputPath('filter-controls-actual.png'),animations:'disabled',caret:'hide'});
});
