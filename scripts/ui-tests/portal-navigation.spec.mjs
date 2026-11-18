import { test, expect, fixturePassword } from './fixture.mjs';

const home = { id: 'r_manufacturing_review', name: '制造企业经营分析 · 合成验收', page: 'sales' };
const href = report => `/view/${report.id}?page=${report.page}`;
const catalogNav = page => page.getByRole('navigation', { name: '已发布看板', exact: true });
const linkTo = (page, report) => catalogNav(page).getByRole('link', { name: report.name, exact: true });
const mobile = page => page.viewportSize().width <= 760;

async function login(request, app, username) {
  const response = await request.post(app + '/api/auth/login', {
    data: { username, password: fixturePassword(app, username) },
  });
  expect(response.status()).toBe(200);
  return response.json();
}

// Publish real snapshots with distinct starting pages against the owned synthetic SQLite source.
async function publishCatalog(admin, app, viewerId) {
  await login(admin, app, 'manufacturing_admin');
  const reports = {};
  for (const [key, name, page, order] of [
    ['finance', '财务收支', 'finance', 1],
    ['sales', '销售订单追踪', 'sales', 2],
    ['inventory', '库存与采购', 'inventory', 3],
    ['production', '生产与质量', 'production', 4],
    ['private', '集团预算内审', 'finance', 5],
  ]) {
    const copy = await admin.post(`${app}/api/reports/${home.id}/duplicate`);
    expect(copy.ok()).toBe(true);
    const { id } = await copy.json();
    const response = await admin.post(`${app}/api/reports/${id}/publish`, {
      data: { visibility: 'users', viewerIds: key === 'private' ? [] : [viewerId], menu: { name, startPageId: page, order } },
    });
    expect(response.ok()).toBe(true);
    reports[key] = { id, name, page };
  }
  return reports;
}

async function openRail(page) {
  if (mobile(page) && !await page.locator('#global-navigation.is-open').count()) {
    await page.getByRole('button', { name: '打开主导航', exact: true }).click();
  }
  await expect(catalogNav(page)).toBeVisible();
}

test('returning reader opens published dashboards directly and retains favorites and recent visits', async ({ auditedPage: page, app, request }, info) => {
  const user = await login(page.request, app, 'manufacturing_viewer');
  const { sales, production, inventory } = await publishCatalog(request, app, user.id);
  const key = 'cc:portal:v1:' + encodeURIComponent(user.id);
  await page.goto(app + '/');
  await openRail(page);
  for (const report of [inventory, production]) {
    await catalogNav(page).getByRole('button', { name: '收藏 ' + report.name, exact: true }).click();
  }
  for (const report of [sales, production, home]) {
    await openRail(page);
    await expect(linkTo(page, report)).toHaveAttribute('href', href(report));
    await linkTo(page, report).press('Enter');
    await expect(page).toHaveURL(app + href(report));
    await expect(page.getByRole('heading', { name: report.name, exact: true })).toBeVisible();
    await expect(page.getByLabel('当前看板页面', { exact: true })).toHaveValue(report.page);
  }
  await page.reload();
  await expect(page.locator('[data-visual="sales_orders"]').getByText('3,000', { exact: true })).toBeVisible();
  await expect(page.locator('[data-visual="sales_trend"] canvas')).toBeVisible();
  await openRail(page);
  await expect(catalogNav(page).getByRole('button', { name: '取消收藏 ' + inventory.name, exact: true })).toBeVisible();
  const prefs = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  expect(prefs.starred).toEqual([production.id, inventory.id]);
  expect(prefs.recent).toEqual([home.id, production.id, sales.id]);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  await page.evaluate(() => document.fonts.ready);
  const rail = page.locator('#global-navigation');
  const links = await rail.locator('a[href^="/view/"]').evaluateAll(nodes => nodes.map(anchor => anchor.getAttribute('href')));
  const first = await catalogNav(page).getByRole('link').first().boundingBox();
  await info.attach('rail-measurements', { contentType: 'application/json', body: JSON.stringify({
    width: page.viewportSize().width, links: links.length, distinctReports: new Set(links).size, firstCatalogRowTop: first.y,
  }) });
  await page.screenshot({ path: info.outputPath('returning-reader.png'), animations: 'disabled', caret: 'hide' });
});

test('one authorized row per dashboard with direct child-page selection, ordering and keyboard controls', async ({ auditedPage: page, app, request }) => {
  const user = await login(page.request, app, 'manufacturing_viewer');
  const { finance, sales, inventory, production, private: denied } = await publishCatalog(request, app, user.id);
  const key = 'cc:portal:v1:' + encodeURIComponent(user.id);
  const api = await page.request.get(app + '/api/publications');
  expect((await api.json()).menus.map(menu => menu.reportId)).toEqual([home, finance, sales, inventory, production].map(report => report.id));
  expect((await page.request.get(`${app}/api/reports/${denied.id}/published`)).status()).toBe(403);
  await page.goto(app + '/');
  await expect(page.getByRole('link', { name: '打开默认看板', exact: true })).toHaveAttribute('href', href(home));
  await page.evaluate(({ key, starred, recent }) => localStorage.setItem(key, JSON.stringify({ starred, recent })),
    { key, starred: [denied.id, production.id], recent: [inventory.id, denied.id] });
  const childPage = `/view/${sales.id}?page=inventory`;
  await page.goto(app + childPage);
  await expect(page.getByLabel('当前看板页面', { exact: true })).toHaveValue('inventory');
  await openRail(page);
  const rail = page.getByRole('complementary', { name: '主导航', exact: true });
  const nav = catalogNav(page);
  const active = linkTo(page, sales);
  const opener = page.getByRole('button', { name: '打开主导航', exact: true });
  await expect(active).toHaveAttribute('aria-current', 'page');
  await expect(linkTo(page, home)).toHaveAccessibleDescription('默认看板');
  await expect(linkTo(page, inventory)).toHaveAccessibleDescription('最近打开');
  await expect(nav.getByRole('listitem')).toHaveCount(5);
  await expect(rail.locator('a[href^="/view/"]')).toHaveCount(5);
  expect(await nav.getByRole('link').evaluateAll(nodes => nodes.map(node => node.getAttribute('href'))))
    .toEqual([home, sales, production, inventory, finance].map(href));
  await expect(rail.getByText(denied.name, { exact: true })).toHaveCount(0);
  await expect(rail.getByRole('link', { name: '数据连接', exact: true })).toHaveCount(0);
  expect((await linkTo(page, home).boundingBox()).y).toBeLessThan((await rail.getByRole('link', { name: '探索', exact: true }).boundingBox()).y);
  const reconciled = await page.evaluate(key => JSON.parse(localStorage.getItem(key)), key);
  expect([...reconciled.starred, ...reconciled.recent]).not.toContain(denied.id);
  if (mobile(page)) {
    await expect(active).toBeFocused();
    await rail.locator('a.next-brand').focus();
    await page.keyboard.press('Shift+Tab');
    await expect(rail.getByRole('button', { name: /的账号菜单$/ })).toBeFocused();
    await page.keyboard.press('Tab');
    await expect(rail.locator('a.next-brand')).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(opener).toBeFocused();
    await openRail(page);
  }
  const star = nav.getByRole('button', { name: '收藏 ' + finance.name, exact: true });
  await star.press('Space');
  const unstar = nav.getByRole('button', { name: '取消收藏 ' + finance.name, exact: true });
  await expect(unstar).toBeFocused();
  await expect(unstar).toHaveAttribute('aria-pressed', 'true');
  await unstar.press('Space');
  await expect(star).toBeFocused();
  await expect(star).toHaveAttribute('aria-pressed', 'false');
  await linkTo(page, production).press('Enter');
  await expect(page).toHaveURL(app + href(production));
  await expect(page.getByLabel('当前看板页面', { exact: true })).toHaveValue('production');
  if (mobile(page)) {
    await expect(opener).toBeFocused();
    await openRail(page);
    await linkTo(page, production).press('Enter');
    await expect(opener).toBeFocused();
  }
  await page.goBack();
  await expect(page).toHaveURL(app + childPage);
  await expect(page.getByLabel('当前看板页面', { exact: true })).toHaveValue('inventory');
  await page.keyboard.press('Control+k');
  const search = page.getByRole('textbox', { name: '全局搜索已发布看板' });
  await expect(search).toBeFocused();
  await search.fill(denied.name);
  await expect(page.getByRole('navigation', { name: '搜索结果' }).getByRole('link')).toHaveCount(0);
  await expect(page.getByText('没有匹配的已发布看板', { exact: true })).toBeVisible();
  await login(page.request, app, 'manufacturing_admin');
  await page.goto(app + '/workspace?section=sources');
  await openRail(page);
  const workspace = page.getByRole('navigation', { name: '工作空间', exact: true });
  await expect(workspace.getByRole('link', { name: '数据连接', exact: true })).toHaveAttribute('aria-current', 'page');
  await expect(workspace.getByRole('link', { name: '访问与协作', exact: true })).toHaveAttribute('href', '/workspace?section=users');
});

test('catalog loading, error, retry and empty state expose only the current response', async ({ page, app, request }) => {
  await login(page.request, app, 'manufacturing_viewer');
  await login(request, app, 'manufacturing_admin');
  let release;
  const pending = new Promise(resolve => { release = resolve; });
  const endpoint = app + '/api/publications';
  await page.route(endpoint, async route => {
    await pending;
    await route.fulfill({ status: 503, json: { error: '目录暂时不可用' } });
  });
  const nav = catalogNav(page);
  try {
    await page.goto(app + '/', { waitUntil: 'domcontentloaded' });
    await openRail(page);
    await expect(nav.getByRole('status')).toHaveText('正在加载看板…');
    await expect(nav.getByRole('link')).toHaveCount(0);
  } finally {
    release();
  }
  await expect(nav.getByRole('alert')).toContainText('目录暂时不可用');
  await expect(nav.getByRole('link')).toHaveCount(0);
  await page.unroute(endpoint);
  await nav.getByRole('button', { name: '重试', exact: true }).click();
  await expect(linkTo(page, home)).toBeVisible();
  expect((await request.post(`${app}/api/reports/${home.id}/unpublish`)).ok()).toBe(true);
  await page.evaluate(() => window.dispatchEvent(new Event('cc:publications')));
  await expect(nav.getByText('暂无可访问的已发布看板。')).toBeVisible();
  await expect(nav.getByRole('link')).toHaveCount(0);
  await expect(nav.getByRole('alert')).toHaveCount(0);
});
