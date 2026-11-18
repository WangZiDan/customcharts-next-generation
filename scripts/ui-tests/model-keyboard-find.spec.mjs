import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test, expect, fixturePassword } from './fixture.mjs';

const reportId = 'r_manufacturing_review';
const reportPath = '/api/reports/' + reportId;
const tableName = '按架构、表名或显示名搜索表';
const relationName = '按表、字段、基数或状态搜索关联';
const search = (page, name) => page.getByRole('searchbox', {name, exact: true});
const results = page => page.locator('.model-nav-results button');
const panel = page => page.getByRole('region', {name: '关联配置'});

function readDatabase(fixture, file, sql, ...args) {
  const db = new DatabaseSync(join(fixture, file), {readOnly: true});
  try { return db.prepare(sql).get(...args); }
  finally { db.close(); }
}

function snapshot(fixture) {
  return {
    report: readDatabase(fixture, 'data/app.db', 'SELECT * FROM reports WHERE id=?', reportId),
    policy: readDatabase(fixture, 'data/access.db', 'SELECT * FROM board_policies WHERE id=?', reportId),
  };
}

async function login(request, app, username) {
  const response = await request.post(app + '/api/auth/login', {data: {username, password: fixturePassword(app, username)}});
  expect(response.status()).toBe(200);
}

async function openModel(page, app, fixture, {inactive = false, missingEndpoints = false} = {}) {
  const width = page.viewportSize().width;
  await page.setViewportSize({width, height: {1440: 900, 1366: 768, 375: 812}[width]});
  await login(page.request, app, 'manufacturing_admin');
  const url = app + reportPath;
  const response = await page.request.get(url);
  expect(response.status()).toBe(200);
  const {model, revision, datasourceId} = await response.json();
  // Set up the fields pane's usual first-load normalization before measuring writes.
  const common = await page.request.get(app + '/api/datasources/' + datasourceId + '/common-columns');
  expect(common.status()).toBe(200);
  const {names} = await common.json();
  for (const table of model.tables) {
    for (const col of table.columns) col.tech = names.includes(col.name.toLowerCase()) || undefined;
  }
  if (inactive || missingEndpoints) model.relationships[0].active = false;
  if (missingEndpoints) {
    const first = model.relationships[0];
    const broken = {...first, toTable: 'missing_endpoint'};
    model.relationships.splice(0, 1, {...broken, id: 'missing_first'}, first, {...broken, id: 'missing_between'});
  }
  expect((await page.request.put(url, {data: {model, revision}})).status()).toBe(200);
  const initial = snapshot(fixture);
  await page.goto(app + '/edit/' + reportId);
  await page.locator('.studio-stages').getByRole('button', {name: /连接模型/}).click();
  await expect(search(page, tableName)).toBeVisible();
  await expect(page.locator('.react-flow__node').first()).toBeVisible();
  await expect(page.locator('.save-state')).toHaveText('已保存');
  const requests = [];
  page.on('request', request => {
    if (!['GET','HEAD'].includes(request.method())) requests.push([request.method(), new URL(request.url()).pathname]);
  });
  return async () => {
    await page.waitForTimeout(900); // Longer than the editor's 700 ms save debounce.
    expect(requests).toEqual([]);
    expect(snapshot(fixture)).toEqual(initial);
    await expect(page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true})).toBeDisabled();
  };
}

async function tabTo(page, control) {
  for (let n = 0; n < 8; n++) {
    if (await control.evaluate(el => el === document.activeElement)) return;
    await page.keyboard.press('Tab');
  }
  await expect(control).toBeFocused();
}

async function onScreen(control) {
  return control.evaluate(el => {
    const b = el.getBoundingClientRect();
    const points = [[0.05,0.1], [0.95,0.1], [0.5,0.5], [0.05,0.9], [0.95,0.9]];
    return {x:b.x, y:b.y, width:b.width, height:b.height, focused:el === document.activeElement,
      visible:b.width > 0 && b.height > 0 && b.left >= 0 && b.right <= innerWidth + 1 && b.top >= 0 && b.bottom <= innerHeight + 1 &&
        points.every(([x,y]) => el.contains(document.elementFromPoint(b.x + b.width*x, b.y + b.height*y)))};
  });
}

async function evidence(page, info, name, controls, detail = {}) {
  await page.evaluate(() => document.fonts.ready);
  const measurements = {viewport: page.viewportSize(), ...detail};
  for (const [key, control] of Object.entries(controls)) measurements[key] = await onScreen(control);
  await page.screenshot({path: info.outputPath(name + '.png'), animations: 'disabled', caret: 'hide'});
  await writeFile(info.outputPath(name + '.json'), JSON.stringify(measurements, null, 2));
  return measurements;
}

async function findFirst(page, info, mode, query, key) {
  const input = search(page, mode === 'table' ? tableName : relationName);
  await tabTo(page, input);
  await page.keyboard.type(query);
  const first = results(page).first();
  await expect(results(page)).toHaveCount(1);
  const controls = {search: input, result: first};
  const start = await evidence(page, info, mode + '-search', controls);
  await page.keyboard.press(key);
  const transfer = await evidence(page, info, mode + '-first', controls);
  // Save both focus positions before checking the transfer, including on the untouched baseline.
  expect(transfer.result.focused).toBe(true);
  expect(start.search.focused && start.search.visible && transfer.result.visible).toBe(true);
  await expect(input).toHaveAccessibleDescription(/Enter.*Esc/);
  await expect(first).toHaveAttribute('aria-pressed', 'false');
  await expect(page.locator('.model-panel')).toHaveCount(0);
  return first;
}

test('table applied search focuses a result, then locates its authored node', async ({auditedPage: page, app, fixtureDir, playwright}, info) => {
  const unchanged = await openModel(page, app, fixtureDir);
  const first = await findFirst(page, info, 'table', 'sales_orders', 'ArrowDown');
  const canvas = page.locator('.react-flow');
  const node = canvas.locator('.react-flow__node[data-id="sales_orders"]');
  const camera = page.locator('.react-flow__viewport');
  const overview = await camera.getAttribute('style');
  const zoom = () => camera.evaluate(el => new DOMMatrix(getComputedStyle(el).transform).a);
  const initialZoom = await zoom();
  await page.keyboard.press('Enter');
  await expect(first).toHaveAttribute('aria-pressed', 'true');
  await expect(node).toHaveClass(/selected/);
  await expect(page.locator('.model-panel')).toContainText('main.sales_orders');
  let previous = overview;
  await expect.poll(async () => {
    const current = await camera.getAttribute('style');
    const settled = current !== overview && current === previous;
    previous = current;
    return settled;
  }).toBe(true);
  await expect.poll(async () => {
    const box = await node.boundingBox(), view = await canvas.boundingBox();
    return box.x >= view.x - 1 && box.y >= view.y - 1 &&
      box.x + box.width <= view.x + view.width + 1 && box.y + box.height <= view.y + view.height + 1;
  }).toBe(true);
  const finalZoom = await zoom();
  expect(finalZoom).toBeGreaterThan(initialZoom);
  const world = await node.evaluate(el => {
    const {e:x, f:y} = new DOMMatrix(getComputedStyle(el).transform);
    return {x,y};
  });
  const stored = JSON.parse(snapshot(fixtureDir).report.model_json).tables.find(t => t.id === 'sales_orders');
  expect(world).toEqual({x:stored.x, y:stored.y});
  if (page.viewportSize().width === 375) await canvas.evaluate(el => el.scrollIntoView({block:'center'}));
  const located = await evidence(page, info, 'table-located', {node, heading:node.locator('.tnode-head'), canvas}, {world, initialZoom, finalZoom});
  expect(located.heading.visible).toBe(true);
  await unchanged();

  const reader = await playwright.request.newContext();
  try {
    await login(reader, app, 'manufacturing_department');
    const source = readDatabase(fixtureDir, 'external/manufacturing-v2.sqlite',
      'SELECT count(DISTINCT id) AS orders FROM sales_orders WHERE department_id=1');
    const result = await reader.post(app + '/api/query', {data: {mode:'published', reportId, pageId:'sales', visualId:'sales_orders'}});
    expect(result.status()).toBe(200);
    expect((await result.json()).main.rows).toEqual([[source.orders]]);
    expect(source.orders).toBe(991);
  } finally { await reader.dispose(); }
});

test('relationship applied search opens exact endpoints and returns focus to its trigger', async ({auditedPage: page, app, fixtureDir}, info) => {
  const unchanged = await openModel(page, app, fixtureDir);
  await page.getByRole('group', {name: '模型导航类型'}).getByRole('button', {name: /^关联/}).click();
  const first = await findFirst(page, info, 'relationship', 'sales_orders customer_id', 'Enter');
  await page.keyboard.press('Space');
  const details = panel(page);
  await expect(details).toBeFocused();
  await expect(details.locator('.rel-end b')).toHaveText(['销售订单', '客户']);
  await expect(details.locator('.rel-end > span.ellipsis')).toHaveText(['customer_id', 'id']);
  await expect(details.getByRole('switch')).toBeChecked();
  await evidence(page, info, 'relationship-open', {panel: details});
  await page.keyboard.press('Tab');
  await expect(details.getByRole('button', {name: '关闭', exact: true})).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(first).toBeFocused();
  expect((await onScreen(first)).visible).toBe(true);
  await page.keyboard.press('Escape');
  await expect(search(page, relationName)).toBeFocused();
  await expect(search(page, relationName)).toHaveValue('sales_orders customer_id');
  expect((await onScreen(search(page, relationName))).visible).toBe(true);
  await page.keyboard.press('Enter');
  await page.keyboard.press('Enter');
  await expect(details).toBeFocused();
  await search(page, relationName).fill('no-such-relation');
  await expect(first).toHaveCount(0);
  await details.getByRole('button', {name: '关闭', exact: true}).click();
  await expect(search(page, relationName)).toBeFocused();
  await expect(search(page, relationName)).toHaveValue('no-such-relation');
  await unchanged();
});

async function checkComposition(page, input) {
  const ime = await page.context().newCDPSession(page);
  try {
    await ime.send('Input.imeSetComposition', {text: '销售', selectionStart: 2, selectionEnd: 2});
    await expect(input).toHaveValue('销售');
    for (const options of [{key:'Enter', isComposing:true}, {key:'ArrowDown', isComposing:true}, {key:'Enter', keyCode:229}, {key:'ArrowDown', shiftKey:true}]) {
      expect(await input.evaluate((el, options) => el.dispatchEvent(new KeyboardEvent('keydown', {bubbles:true, cancelable:true, ...options})), options)).toBe(true);
      await expect(input).toBeFocused();
    }
    await ime.send('Input.insertText', {text: '销售'});
    await expect(input).toHaveValue('销售');
    await input.fill('');
  } finally { await ime.detach(); }
  await expect(page.locator('.model-panel')).toHaveCount(0);
}

test('movement skips missing endpoints, keeps independent searches and leaves Tab native', async ({auditedPage: page, app, fixtureDir}) => {
  const unchanged = await openModel(page, app, fixtureDir, {missingEndpoints: true});
  const table = search(page, tableName), relationship = search(page, relationName);
  const modes = page.getByRole('group', {name: '模型导航类型'});
  const rows = results(page);
  await tabTo(page, table);
  await checkComposition(page, table);
  await page.keyboard.press('Enter');
  await expect(rows.first()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press('Home');
  await page.keyboard.press('ArrowUp');
  await expect(table).toBeFocused();
  await table.fill('no-such-table');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await expect(table).toBeFocused();
  await expect(rows).toHaveCount(0);
  await expect(page.locator('.model-panel')).toHaveCount(0);
  await table.fill('sales_orders');
  await rows.first().click();
  await expect(page.locator('.model-panel')).toContainText('main.sales_orders');
  await page.locator('.model-panel').getByRole('button', {name:'关闭', exact:true}).click();

  await modes.getByRole('button', {name:/^关联/}).click();
  await tabTo(page, relationship);
  await checkComposition(page, relationship);
  await expect(rows.nth(0)).toBeDisabled();
  await expect(rows.nth(2)).toBeDisabled();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(rows.nth(3)).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(rows.nth(1)).toBeFocused();
  await page.keyboard.press('End');
  await expect(rows.last()).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(rows.last()).toBeFocused();
  await page.keyboard.press('Tab');
  await expect(page.locator('.model-diagnostics summary')).toBeFocused();
  await page.keyboard.press('Shift+Tab');
  await expect(rows.last()).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(relationship).toBeFocused();
  await relationship.fill('未启用');
  await rows.filter({hasText:'未启用'}).and(page.locator(':enabled')).click();
  await expect(panel(page).getByRole('switch')).not.toBeChecked();
  await panel(page).getByRole('button', {name:'关闭', exact:true}).click();
  for (const [query, count] of [['missing_endpoint',2], ['no-such-relation',0]]) {
    await relationship.fill(query);
    await expect(rows).toHaveCount(count);
    await expect(page.locator('.model-nav-results button:enabled')).toHaveCount(0);
    await page.keyboard.press('Enter');
    await page.keyboard.press('ArrowDown');
    await expect(relationship).toBeFocused();
    await expect(page.locator('.model-panel')).toHaveCount(0);
  }
  await modes.getByRole('button', {name:/^表/}).click();
  await expect(table).toHaveValue('sales_orders');
  await modes.getByRole('button', {name:/^关联/}).click();
  await expect(relationship).toHaveValue('no-such-relation');
  await unchanged();
});

test.describe('phone focus after an explicit relationship edit', () => {
  test.skip(({viewport}) => viewport.width !== 375, 'Phone-only check for a removed trigger');

  test('enabling the filtered relationship returns focus to the visible search on close', async ({auditedPage: page, app, fixtureDir}, info) => {
    await openModel(page, app, fixtureDir, {inactive: true});
    const before = snapshot(fixtureDir);
    const expectedModel = JSON.parse(before.report.model_json);
    const inactive = expectedModel.relationships.filter(r => !r.active);
    expect(inactive).toHaveLength(1);
    inactive[0].active = true;
    const saves = [];
    page.on('request', request => {
      if (request.method() === 'PUT' && request.url() === app + reportPath) saves.push(request.postDataJSON());
    });

    await page.getByRole('group', {name: '模型导航类型'}).getByRole('button', {name:/^关联/}).click();
    const input = search(page, relationName);
    await tabTo(page, input);
    await input.fill('未启用');
    const rows = results(page);
    await expect(rows).toHaveCount(1);
    await expect(rows).toBeEnabled();
    const trigger = await rows.elementHandle();
    await page.keyboard.press('ArrowDown');
    await expect(rows).toBeFocused();
    await page.keyboard.press('Enter');
    const details = panel(page);
    await expect(details).toBeFocused();
    const toggle = details.getByRole('switch');
    await expect(toggle).not.toBeChecked();
    await toggle.click();
    await expect(toggle).toBeChecked();
    await expect(rows).toHaveCount(0);
    expect(await trigger.evaluate(el => el.isConnected)).toBe(false);
    await expect(details).toBeVisible();
    await details.getByRole('button', {name:'关闭', exact:true}).click();
    await expect(input).toBeFocused();
    await expect(input).toHaveValue('未启用');
    await expect(page.locator('.model-nav-no-results')).toHaveText('没有匹配的关联');
    await expect.poll(() => snapshot(fixtureDir).report.rev).toBe(before.report.rev + 1);
    await expect(page.locator('.save-state')).toHaveText('已保存');
    expect((await evidence(page, info, 'relationship-return', {search:input}, {relationshipId:inactive[0].id})).search.visible).toBe(true);
    await page.waitForTimeout(900);
    expect(saves).toHaveLength(1);
    expect(saves[0].model).toEqual(expectedModel);
    const after = snapshot(fixtureDir);
    expect(JSON.parse(after.report.model_json)).toEqual(expectedModel);
    expect(after.report.rev).toBe(before.report.rev + 1);
    expect(after.report.updated_at > before.report.updated_at).toBe(true);
    // Compare every other stored field, including raw published_json, its revision and timestamp.
    expect({...after.report, model_json:before.report.model_json, rev:before.report.rev, updated_at:before.report.updated_at}).toEqual(before.report);
    expect(after.policy).toEqual(before.policy);
  });
});
