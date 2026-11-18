import {fixturePassword} from './fixture.mjs';
import { test, expect } from './fixture.mjs';
import AxeBuilder from '@axe-core/playwright';

async function sample(locator) {
  return locator.evaluateAll(nodes => nodes.filter(e => e.getClientRects().length).map(e => {
    const style = getComputedStyle(e);
    const rgb = color => color.match(/[\d.]+/g).map(Number);
    let parent = e, background;
    while (parent) {
      const bg = rgb(getComputedStyle(parent).backgroundColor);
      if (bg.length === 3 || bg[3] === 1) { background = bg; break; }
      parent = parent.parentElement;
    }
    if (!background) throw new Error('No opaque background for audited shell text');
    const luminance = color => {
      const c = color.slice(0,3).map(v => v / 255).map(v => v <= .04045 ? v / 12.92 : ((v+.055)/1.055)**2.4);
      return .2126*c[0]+.7152*c[1]+.0722*c[2];
    };
    const fg = rgb(style.color), a = luminance(fg), b = luminance(background);
    return {text:e.textContent.trim(),foreground:style.color,background:background.slice(0,3),contrast:(Math.max(a,b)+.05)/(Math.min(a,b)+.05)};
  }));
}
const railSelectors = '.next-rail-label, .next-rail-label > span, .next-published-nav a[aria-current="page"] > span, .next-report-link > a > small, .next-primary-nav > a[href="/"] > span, .next-rail-footer > small[role="status"], .workspace-theme-label, .home-user-name, .home-user-role';

test('stable shell text contrast in both themes without changing authored report', async ({auditedPage:page,app}, info) => {
  await page.goto(app+'/view/r_manufacturing_review');
  await page.locator('input[name=username]').fill('manufacturing_viewer');
  await page.locator('input[name=password]').fill(fixturePassword(app,'manufacturing_viewer'));
  await page.getByRole('button',{name:'登录',exact:true}).click();
  await expect(page.getByText('3,000',{exact:true}).first()).toBeVisible();
  const readPublished = async () => { const response = await page.request.get(app+'/api/reports/r_manufacturing_review/published'); expect(response.ok()).toBe(true); return response.json(); };
  const before = await readPublished();
  const mobile = page.viewportSize().width < 760;
  const results = [];
  for (const theme of ['light','dark']) {
    if (mobile) await page.getByRole('button',{name:'打开主导航',exact:true}).click();
    await page.getByLabel('界面外观（不改变看板主题）',{exact:true}).selectOption(theme);
    await expect(page.locator('html')).toHaveAttribute('data-workspace-theme',theme);
    const rail = page.locator('.next-rail').locator(railSelectors);
    const snapshots = [];
    for(let i=0;i<3;i++) { await page.waitForTimeout(120); snapshots.push(await sample(rail)); }
    expect(snapshots[0].length).toBeGreaterThanOrEqual(8);
    expect(snapshots[0].map(item => item.text)).toContain('默认');
    expect(snapshots[1]).toEqual(snapshots[0]); expect(snapshots[2]).toEqual(snapshots[0]);
    for(const item of snapshots[0]) expect(item.contrast,`${theme}: ${item.text}`).toBeGreaterThanOrEqual(4.5);
    const railAxe = await new AxeBuilder({page}).include('.next-rail').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
    await page.screenshot({path:info.outputPath(`${theme}-rail.png`),animations:'disabled'});
    if (mobile) await page.getByRole('button',{name:'关闭主导航',exact:true}).click();
    const crumb = await sample(page.locator('.next-breadcrumb'));
    for(const item of crumb) expect(item.contrast,`${theme} breadcrumb`).toBeGreaterThanOrEqual(4.5);
    const topAxe = await new AxeBuilder({page}).include('.next-topbar').withTags(['wcag2a','wcag2aa','wcag21aa']).analyze();
    const trim = result => ({violations:result.violations,incomplete:result.incomplete});
    results.push({theme,samples:snapshots,breadcrumb:crumb,rail:trim(railAxe),topbar:trim(topAxe)});
    await info.attach(`shell-${theme}`,{body:JSON.stringify(results.at(-1)),contentType:'application/json'});
    expect(railAxe.violations.filter(v=>v.id==='color-contrast')).toEqual([]);
    expect(topAxe.violations.filter(v=>v.id==='color-contrast')).toEqual([]);
    await page.screenshot({path:info.outputPath(`${theme}-viewer.png`),animations:'disabled'});
  }
  expect(await readPublished()).toEqual(before);
});
