import { test as base, expect } from '@playwright/test';
import { startCatalogServer } from './static-server.mjs';

const test = base.extend({
  catalog: [async ({}, provide) => {
    const server = await startCatalogServer();
    try { await provide(server.url); } finally { await server.close(); }
  }, { scope: 'worker' }],
  auditedCatalogPage: async ({ page, catalog, browser }, provide, info) => {
    const errors = [], external = [];
    page.on('pageerror', error => errors.push(String(error)));
    page.on('console', message => { if (message.type() === 'error') errors.push(message.text()); });
    await page.route('**/*', route => {
      if (new URL(route.request().url()).origin !== catalog) { external.push(route.request().url()); return route.abort(); }
      return route.continue();
    });
    await info.attach('catalog-runtime', { body: JSON.stringify({ synthetic: true, node: process.version, browser: browser.version(), browserSource: process.env.CC_BROWSER_CHROMIUM ? 'explicit system executable' : 'Playwright matching binary' }), contentType: 'application/json' });
    await provide(page);
    expect(errors, 'catalog browser and caught Storybook play errors').toEqual([]);
    expect(external, 'catalog must not contact external services').toEqual([]);
  },
});

test('built catalog dialog reopens, Escape closes and restores focus', async ({ auditedCatalogPage: page, catalog }, info) => {
  await page.goto(`${catalog}/iframe.html?id=foundation-controls--dialog&viewMode=story`);
  // The existing story play() opens/cancels first; wait for its real completion.
  await expect(page.getByText('已取消', { exact: true })).toBeVisible();
  const trigger = page.getByRole('button', { name: '打开测试弹窗', exact: true });
  await trigger.click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.screenshot({ path: info.outputPath('dialog-open.png'), animations: 'disabled' });
  await page.keyboard.press('Escape');
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();
  await trigger.click();
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByRole('dialog')).toHaveCount(0);
  await expect(trigger).toBeFocused();
});

for (const theme of ['light', 'dark']) {
  test(`375px catalog search and selection stay within viewport (${theme})`, async ({ auditedCatalogPage: page, catalog }, info) => {
    await page.setViewportSize({ width: 375, height: 900 });
    await page.goto(`${catalog}/iframe.html?id=foundation-controls--layout-and-library&viewMode=story&globals=theme:${theme}`);
    await expect(page.locator('.catalog-notice')).toBeVisible();
    await page.getByLabel('搜索组件', { exact: true }).fill('columnClustered');
    await expect(page.locator('[data-component-type]')).toHaveCount(1);
    await page.locator('[data-component-type="columnClustered"]').click();
    await expect(page.getByText('已选择组件类型：columnClustered', { exact: true })).toBeVisible();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
    await expect(page.locator('html')).toHaveAttribute('data-workspace-theme', theme);
    await page.screenshot({ path: info.outputPath(`library-${theme}-375.png`), animations: 'disabled', fullPage: true });
  });
}

test('catalog serves only build assets and refuses writes or traversal', async ({ catalog, request }) => {
  expect((await request.get(catalog + '/index.json')).status()).toBe(200);
  expect((await request.get(catalog + '/..%2fpackage.json')).status()).toBe(404);
  expect((await request.get(catalog + '/package.json')).status()).toBe(404);
  expect((await request.get(catalog + '/api/health')).status()).toBe(404);
  expect((await request.post(catalog + '/index.json')).status()).toBe(405);
});
