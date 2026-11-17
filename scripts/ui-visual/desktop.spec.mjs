import {test,expect,login,settleFonts} from './fixture.mjs';
test('dense desktop navigation golden',async({auditedPage:page,app},info)=>{
  await login(page,app,'/');
  const nav=page.getByRole('navigation',{name:'已发布看板',exact:true});
  await expect(nav.getByRole('link')).toHaveCount(1);
  await page.getByLabel('显示密度',{exact:true}).selectOption('compact');
  await page.getByLabel('界面外观（不改变看板主题）',{exact:true}).selectOption('light');
  await expect(page.getByLabel('显示密度',{exact:true})).toHaveValue('compact');
  await settleFonts(page);
  await expect(page.getByRole('complementary',{name:'主导航',exact:true})).toHaveScreenshot('dense-navigation.png');
  await page.getByRole('complementary',{name:'主导航',exact:true}).screenshot({path:info.outputPath('navigation-actual.png'),animations:'disabled',caret:'hide'});
});
