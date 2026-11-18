import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { test, expect, fixturePassword } from './fixture.mjs';

const reportId = 'r_manufacturing_review', pageId = 'ch10_inventory';
const heights = {1440: 900, 1366: 768, 375: 812};
const field = column => ({table: 'inventory', column});
const filter = (column, ...values) => ({id: 'filter_' + column, field: field(column), op: 'in', values});
const snapshot = '2026-01-01';
const rules = [
  {op: 'gte', value: 1069, label: '库存达标', icon: 'good'},
  {op: 'gt', value: 0, label: '低于目标', icon: 'warning'},
  {op: 'eq', value: 0, label: '缺货', icon: 'critical'},
];
async function read(request, url) {
  const res = await request.get(url);
  expect(res.status()).toBe(200);
  return res.json();
}
async function login(request, app, username) {
  expect((await request.post(app + '/api/auth/login', {data: {username, password: fixturePassword(app, username)}})).status()).toBe(200);
}
async function capture(page, info, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path: info.outputPath(name + '.png'), animations: 'disabled', caret: 'hide'});
}
function slicer(id, column, label, choices, selected, x) {
  return {id, type: 'slicer', x, y: 260, w: 300, h: 108, z: x, wells: {axis: [{id: column, kind: 'column', field: field(column), agg: 'none'}]},
    filters: [filter(column, ...choices)], slicer: {values: [selected]},
    format: {title: {show: true, text: label}, slicer: {orientation: 'horizontal', single: true, search: false}}};
}
async function prepare(request, app, theme) {
  const url = app + '/api/reports/' + reportId;
  await login(request, app, 'manufacturing_admin');
  const report = await read(request, url);
  report.doc.theme = {mode: theme, palette: 'default'};
  report.model.tables.find(t => t.id === 'inventory').columns.find(c => c.name === 'on_hand').label = '可用库存';
  report.doc.pages.push({id: pageId, name: '库存状态 · 1月1日', width: 720, height: 420, filters: [filter('snapshot_date', snapshot)],
    visuals: [slicer('dept_select','department_id','事业部',[1,4,5],4,24), slicer('product_select','product_id','产品编号',[1,13],1,356)]});
  expect((await request.put(url, {data: {revision: report.revision, doc: report.doc, model: report.model}})).status()).toBe(200);
  return url;
}
async function setDepartment(admin, url, pages, deniedFields = []) {
  const policy = await read(admin, url + '/access');
  const grant = policy.grants.find(g => g.id === 'grant_dept');
  Object.assign(grant, {pageIds: pages, deniedFields, filters: [filter('department_id', 5)]});
  expect((await admin.put(url + '/access', {data: policy})).status()).toBe(200);
}
function oracle(fixtureDir) {
  const db = new DatabaseSync(join(fixtureDir, 'external', 'manufacturing-v2.sqlite'), {readOnly: true});
  try {
    const statement = db.prepare('SELECT COUNT(*) AS n, SUM(on_hand) AS stock FROM inventory WHERE snapshot_date=? AND product_id=? AND department_id=?');
    return [[1,4],[1,5],[13,5],[1,1]].map(([product, department]) => ({product, department, ...statement.get(snapshot, product, department)}));
  } finally { db.close(); }
}
async function checkState(card, amount, label, icon) {
  const status = card.getByRole('status');
  await expect(status.locator('.card-value')).toHaveText(amount);
  await expect(status.locator('.status-badge')).toHaveText(label);
  await expect(status.locator('.status-badge')).toHaveAttribute('data-icon', icon);
  await expect(status.locator('svg[aria-hidden="true"]')).toBeVisible();
  const ratio = await status.locator('.status-badge').evaluate(el => {
    function luminance(rgb) {
      const [r,g,b] = rgb.match(/\d+/g).slice(0,3).map(n => n / 255).map(s => s <= 0.04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4);
      return .2126 * r + .7152 * g + .0722 * b;
    }
    const style = getComputedStyle(el), a = luminance(style.color), b = luminance(style.backgroundColor);
    return (Math.max(a,b) + .05) / (Math.min(a,b) + .05);
  });
  expect(ratio).toBeGreaterThanOrEqual(4.5);
  return ratio;
}
test('author and publish an inventory status card, filter real states and enforce reader scopes', async ({
  auditedPage: page, request: admin, app, fixtureDir, browser,
}, info) => {
  // Diagnostic only: never suppress console errors or weaken the explicit ACL 404 checks.
  // Browser page events exclude APIRequestContext probes below, so these identify
  // background UI failures, not the intentionally denied direct API assertions.
  let phase = 'setup';
  const started = Date.now(), requests = new WeakMap();
  let diagnostics = 0;
  const safePath = raw => {
    try { const url = new URL(raw); return url.origin === app ? url.pathname : '[other-origin]'; }
    catch { return '[no-url]'; }
  };
  const reportDiagnostic = detail => {
    if (diagnostics++ < 30) console.log('[status-card-network]', JSON.stringify({width:page.viewportSize()?.width, ms:Date.now()-started, ...detail}));
  };
  page.on('request', request => {
    const path = safePath(request.url());
    const record = {phaseStarted:phase, method:request.method(), path};
    if (path === '/api/query') {
      try {
        const body = request.postDataJSON();
        // Only identifiers of this owned synthetic fixture, never filter values or cookies.
        for (const key of ['mode', 'reportId', 'pageId', 'visualId']) if (typeof body?.[key] === 'string') record[key] = body[key];
      } catch { /* Non-JSON bodies have no diagnostic parameters. */ }
    }
    requests.set(request, record);
  });
  page.on('response', response => {
    if (response.status() >= 400) reportDiagnostic({event:'http-error', phaseCompleted:phase, status:response.status(), ...requests.get(response.request())});
  });
  page.on('console', message => {
    if (message.type() === 'error') reportDiagnostic({event:'console-error', phase, path:safePath(message.location().url), line:message.location().lineNumber});
  });
  const width = page.viewportSize().width, theme = width === 1366 ? 'dark' : 'light';
  await page.setViewportSize({width, height: heights[width]});
  const url = await prepare(admin, app, theme);
  const sql = oracle(fixtureDir);
  expect(sql.map(c => [c.n, c.stock])).toEqual([[1,1069],[1,928],[1,0],[0,null]]);
  await login(page.request, app, 'manufacturing_admin');
  const draftPath = app + '/edit/' + reportId + '?page=' + pageId;
  const viewPath = app + '/view/' + reportId + '?page=' + pageId;
  const before = await read(admin, url + '/published');
  phase = 'open-editor';
  await page.goto(draftPath);
  const library = page.getByRole('region', {name: '组件库', exact: true});
  if (width === 375) await page.getByRole('button', {name: '组件与图层', exact: true}).press('Enter');
  await library.getByRole('textbox', {name: '搜索组件'}).fill('状态卡');
  const tile = library.getByRole('button', {name: '新增状态卡', exact: true});
  await expect(tile).toBeVisible();
  await capture(page, info, 'library');
  await tile.press('Enter');
  const build = page.getByRole('complementary', {name: '分析工具', exact: true});
  const selected = page.locator('.canvas-page [data-visual].selected');
  await expect(selected).toContainText('状态卡');
  const id = await selected.getAttribute('data-visual');
  const card = page.locator('[data-visual="' + id + '"]');
  const chooser = build.getByRole('combobox', {name: '状态指标 · 选择字段', exact: true});
  await chooser.selectOption(JSON.stringify({kind: 'column', table: 'inventory', column: 'on_hand'}));
  await build.getByRole('button', {name: '状态指标 · 添加字段'}).press('Enter');
  await checkState(card, '1,069', '未匹配规则', 'unmatched');
  const chip = build.locator('.well .chip-main');
  await chip.press('Enter');
  await page.locator('.numfmt').getByPlaceholder('件', {exact: true}).fill('件');
  await chip.press('Enter');
  await checkState(card, '1,069件', '未匹配规则', 'unmatched');
  await build.getByRole('button', {name: /精调样式/}).click();
  for (const [i, rule] of rules.entries()) {
    await build.getByRole('button', {name: '添加状态规则'}).click();
    const group = build.getByRole('group', {name: '规则 ' + (i + 1), exact: true});
    await group.getByRole('combobox', {name: '条件', exact: true}).selectOption(rule.op);
    const threshold = group.getByRole('spinbutton', {name: '阈值'});
    await threshold.fill(String(rule.value)); await threshold.press('Enter');
    const label = group.getByRole('textbox', {name: '状态文字'});
    await label.fill(rule.label); await label.press('Enter');
    await group.getByRole('combobox', {name: '图标', exact: true}).selectOption(rule.icon);
  }
  await checkState(card, '1,069件', '库存达标', 'good');
  await build.getByRole('button', {name: '上移规则 2'}).press('Enter');
  await checkState(card, '1,069件', '低于目标', 'warning');
  const undo = page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true});
  await undo.click(); await checkState(card, '1,069件', '库存达标', 'good');
  await page.getByRole('button', {name: '重做（Ctrl+Y）', exact: true}).click();
  await checkState(card, '1,069件', '低于目标', 'warning'); await undo.click();
  await expect.poll(async () => {
    const report = await read(admin, url);
    return report.doc.pages.find(p => p.id === pageId).visuals.find(v => v.id === id)?.format?.status?.rules?.map(r => r.label);
  }).toEqual(rules.map(r => r.label));
  await capture(page, info, 'rules');
  await page.goto(draftPath + '&visual=' + id);
  await checkState(card, '1,069件', '库存达标', 'good');
  const reopened = (await read(admin, url)).doc.pages.find(p => p.id === pageId).visuals.find(v => v.id === id);
  expect(reopened.wells.values[0]).toMatchObject({field: field('on_hand'), agg: 'sum', format: {suffix: '件'}});
  expect(reopened.format.status.rules.map(({id: _id, ...rule}) => rule)).toEqual(rules);
  expect((await read(admin, url + '/published')).doc).toEqual(before.doc);
  phase = 'publish-owned-fixture';
  await page.getByRole('button', {name: '发布', exact: true}).click();
  const dialog = page.getByRole('dialog', {name: '发布到用户菜单'});
  await dialog.getByRole('combobox').selectOption(pageId);
  await dialog.getByRole('button', {name: '更新发布菜单', exact: true}).click();
  await expect(page).toHaveURL(viewPath);
  const published = (await read(admin, url + '/published')).doc;
  expect(published.pages.find(p => p.id === pageId).visuals.find(v => v.id === id)).toEqual(reopened);
  const draft = await read(admin, url);
  draft.doc.pages.find(p => p.id === pageId).visuals.find(v => v.id === id).format.status.rules[0].label = '仅草稿';
  expect((await admin.put(url, {data: {revision: draft.revision, doc: draft.doc}})).status()).toBe(200);
  phase = 'switch-viewer-cookie';
  await login(page.request, app, 'manufacturing_viewer');
  await page.goto(viewPath);
  if (width === 375) await page.getByRole('button', {name: '手机单列阅读', exact: true}).click();
  const contrast = [];
  contrast.push(await checkState(card, '1,069件', '库存达标', 'good'));
  await expect(card.locator('[data-export-state]')).toHaveAttribute('data-export-state', 'ready');
  await card.scrollIntoViewIfNeeded(); await capture(page, info, 'published');
  async function switchFilter(slicerId, choice, expected) {
    const [response] = await Promise.all([
      page.waitForResponse(r => r.url() === app + '/api/query' && r.request().postDataJSON()?.visualId === id),
      page.locator('[data-visual="' + slicerId + '"]').getByRole('button', {name: choice, exact: true}).click(),
    ]);
    expect(response.status()).toBe(200);
    expect((await response.json()).main.rows).toEqual([[expected]]);
  }
  phase = 'filter-department';
  await switchFilter('dept_select', '5', sql[1].stock);
  contrast.push(await checkState(card, '928件', '低于目标', 'warning'));
  await card.scrollIntoViewIfNeeded(); await capture(page, info, 'filtered');
  phase = 'filter-product';
  await switchFilter('product_select', '13', sql[2].stock);
  contrast.push(await checkState(card, '0件', '缺货', 'critical'));
  await card.scrollIntoViewIfNeeded(); await capture(page, info, 'zero');
  expect((await read(admin, url + '/published')).doc).toEqual(published);
  phase = 'set-department-scope';
  await setDepartment(admin, url, ['sales', pageId]);
  phase = 'switch-department-cookie';
  await login(page.request, app, 'manufacturing_department');
  await page.goto(viewPath);
  // Selected department 4 intersects the account's mandatory department 5 filter.
  contrast.push(await checkState(card, '—', '无数据', 'missing'));
  await card.scrollIntoViewIfNeeded(); await capture(page, info, 'empty');
  phase = 'filter-department';
  await switchFilter('dept_select', '5', sql[1].stock);
  await checkState(card, '928件', '低于目标', 'warning');
  for (const [pages, denied] of [[['sales',pageId], [field('on_hand')]], [['sales'], []]]) {
    phase = denied.length ? 'revoke-column' : 'revoke-page';
    await setDepartment(admin, url, pages, denied);
    phase += ':reload';
    await page.goto(viewPath);
    const visibleVisual = pages.includes(pageId) ? 'dept_select' : 'sales_orders';
    await expect(page.locator('[data-visual="' + visibleVisual + '"] [data-export-state="ready"]')).toBeVisible();
    await expect(card).toHaveCount(0);
    if (denied.length) await capture(page, info, 'column-denied');
    const res = await page.request.post(app + '/api/query', {data: {reportId, pageId, visualId: id, mode: 'published'}});
    expect(res.status()).toBe(404); expect(await res.json()).not.toHaveProperty('main');
    const scoped = await read(page.request, url + '/published');
    expect(JSON.stringify(scoped.doc)).not.toContain('库存达标');
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1)).toBe(true);
  phase = 'completed-body';
  await info.attach('status-evidence', {body: JSON.stringify({width, height: heights[width], theme, browser: browser.version(), snapshot, sql, contrast,
    measure: reopened.wells.values[0].field, aggregate: reopened.wells.values[0].agg, rules, rowScopeDepartment: 5,
    columnDenial: 404, pageDenial: 404}), contentType: 'application/json'});
});
