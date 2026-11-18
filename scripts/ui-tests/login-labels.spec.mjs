import {randomBytes} from 'node:crypto';
import {fixturePassword} from './fixture.mjs';
import {test,expect} from './fixture.mjs';
import AxeBuilder from '@axe-core/playwright';
test('visible authentication labels focus their real controls and keyboard login succeeds',async({auditedPage:page,app},info)=>{
  await page.goto(app+'/');
  const username=page.getByRole('textbox',{name:'用户名',exact:true});
  const password=page.getByLabel('密码',{exact:true});
  await expect(username).toBeFocused();
  // Move away first: autofocusing username must not masquerade as a successful label click.
  await password.click();
  await page.locator('.field-label').getByText('用户名',{exact:true}).click();
  const usernameFocused=await username.evaluate(el=>el===document.activeElement);
  await page.screenshot({path:info.outputPath(process.env.CC_LABEL_BASELINE ? 'before-label-click.png':'after-label-click.png'),animations:'disabled'});
  const before=!!process.env.CC_LABEL_BASELINE;
  expect(usernameFocused).toBe(!before);
  await username.click();
  await page.locator('.field-label').getByText('密码',{exact:true}).click();
  expect(await password.evaluate(el=>el===document.activeElement)).toBe(!before);
  if(before){await info.attach('baseline-gap',{body:'Actual visible username/password text clicks do not focus their inputs. Inputs still have valid aria-label names.',contentType:'text/plain'});return;}
  await expect(username).toHaveAccessibleName('用户名');await expect(password).toHaveAccessibleName('密码');
  expect(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1)).toBe(true);
  const axe=await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
  expect(axe.violations).toEqual([]);
  await info.attach('login-axe',{body:JSON.stringify({violations:axe.violations,incomplete:axe.incomplete}),contentType:'application/json'});
  // Keep credentials out of screenshots; capture genuine label focus before filling.
  await page.screenshot({path:info.outputPath('password-label-focus.png'),animations:'disabled'});
  await username.fill('manufacturing_viewer');await password.fill(fixturePassword(app,'manufacturing_viewer'));
  await password.press('Enter');
  await expect(page.getByRole('navigation',{name:'已发布看板',exact:true})).toBeAttached();
  await page.screenshot({path:info.outputPath('signed-in.png'),animations:'disabled'});
});

test.describe('first-run labels in a new throwaway platform database',()=>{
  test.use({seedMode:'--first-setup'});
  test('all four setup labels focus controls; mismatch alert and corrected setup still work',async({auditedPage:page,app},info)=>{
    await page.goto(app+'/');
    await expect(page.getByRole('heading',{name:'创建第一个账号',exact:true})).toBeVisible();
    for(const name of ['用户名','显示名（可不填）','密码','再输入一次密码']){
      const field=page.getByLabel(name,{exact:true});
      const alternate=page.getByLabel(name==='用户名'?'密码':'用户名',{exact:true});
      await alternate.click();
      await page.locator('.field-label').getByText(name,{exact:true}).click();
      expect(await field.evaluate(el=>el===document.activeElement)).toBe(!process.env.CC_LABEL_BASELINE);
    }
    await page.screenshot({path:info.outputPath(process.env.CC_LABEL_BASELINE?'setup-before.png':'setup-after.png'),animations:'disabled'});
    if(process.env.CC_LABEL_BASELINE)return;
    const username=page.getByLabel('用户名',{exact:true}),password=page.getByLabel('密码',{exact:true}),confirm=page.getByLabel('再输入一次密码',{exact:true});
    const setupPassword=randomBytes(32).toString('base64url');
    await username.fill('synthetic_label_setup');
    await password.fill(setupPassword);await confirm.fill(randomBytes(32).toString('base64url'));
    await confirm.press('Enter');await expect(page.getByRole('alert')).toHaveText('两次输入的密码不一样');
    expect((await (await page.request.get(app+'/api/auth/state')).json()).needsSetup).toBe(true);
    await confirm.fill(setupPassword);
    const response=page.waitForResponse(r=>r.url().endsWith('/api/auth/setup')&&r.request().method()==='POST');
    await confirm.press('Enter');expect((await response).status()).toBe(200);
    await expect(page.getByRole('heading',{name:'创建第一个账号',exact:true})).toHaveCount(0);
    const state=await (await page.request.get(app+'/api/auth/state')).json();
    expect(state.needsSetup).toBe(false);expect(state.user.username).toBe('synthetic_label_setup');
    await info.attach('setup-scope',{body:'Only freshly created temporary SQLite platform database; synthetic account deleted with fixture. Existing auth behavior unchanged.',contentType:'text/plain'});
  });
});
