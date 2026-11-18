import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { writeFileSync } from 'node:fs';
import { test, expect, fixturePassword } from './fixture.mjs';

const reportId = 'r_manufacturing_review';
const visualId = 'production_trend';
const reportPath = '/api/reports/' + reportId;
const editorPath = '/edit/' + reportId + '?page=production&visual=' + visualId;
const chart = page => page.locator('[data-visual="' + visualId + '"]');
const selector = page => page.getByRole('combobox', {name: '更改当前类型', exact: true});
const dialog = page => page.getByRole('dialog', {name: '更改图表类型', exact: true});
const undo = page => page.getByRole('button', {name: '撤销（Ctrl+Z）', exact: true});
const redo = page => page.getByRole('button', {name: '重做（Ctrl+Y）', exact: true});
const savedVisual = doc => doc.pages.find(p => p.id === 'production').visuals.find(v => v.id === visualId);

async function read(request, url) {
  const response = await request.get(url);
  expect(response.status()).toBe(200);
  return response.json();
}

function rowsFrom(fixtureDir, file, sql, ...args) {
  const db = new DatabaseSync(join(fixtureDir, file), {readOnly: true});
  try { return db.prepare(sql).all(...args); }
  finally { db.close(); }
}

function snapshot(fixtureDir) {
  return {
    report: rowsFrom(fixtureDir, 'data/app.db', 'SELECT * FROM reports WHERE id=?', reportId)[0],
    policy: rowsFrom(fixtureDir, 'data/access.db', 'SELECT * FROM board_policies WHERE id=?', reportId)[0],
  };
}

function protectedState(fixtureDir) {
  const {report, policy} = snapshot(fixtureDir);
  return {policy, published: report.published_json, publishedRev: report.published_rev,
    publishedAt: report.published_at};
}

function reference(fixtureDir) {
  const rows = rowsFrom(fixtureDir, 'external/manufacturing-v2.sqlite',
    "SELECT strftime('%Y-%m',order_date) AS month, SUM(planned_quantity) AS planned, SUM(completed_quantity) AS completed FROM production_orders GROUP BY month ORDER BY month");
  expect(rows).toHaveLength(11);
  const total = rowsFrom(fixtureDir, 'external/manufacturing-v2.sqlite',
    'SELECT COUNT(*) AS count, SUM(planned_quantity) AS planned, SUM(completed_quantity) AS completed FROM production_orders')[0];
  expect(total.count).toBe(1200);
  expect(rows.reduce((sum, r) => sum + r.planned, 0)).toBe(total.planned);
  expect(rows.reduce((sum, r) => sum + r.completed, 0)).toBe(total.completed);
  return {rows, total, top: [...rows].sort((a, b) => b.completed - a.completed).slice(0, 5)};
}

async function openBuild(page) {
  const dock = page.getByRole('group', {name: '分析工具面板'}).getByRole('button', {name: '构建', exact: true});
  if (await dock.getAttribute('aria-pressed') !== 'true') await dock.press('Enter');
  await expect(selector(page)).toBeVisible();
}

async function capture(page, info, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({path: info.outputPath(name + '.png'), animations: 'disabled', caret: 'hide'});
}

async function prepare(page, app, fixtureDir) {
  const width = page.viewportSize().width;
  await page.setViewportSize({width, height: {1440: 900, 1366: 768, 375: 812}[width]});
  const username = 'manufacturing_admin';
  expect((await page.request.post(app + '/api/auth/login', {
    data: {username, password: fixturePassword(app, username)},
  })).status()).toBe(200);
  const url = app + reportPath;
  const report = await read(page.request, url);
  const published = (await read(page.request, url + '/published')).doc;
  const original = savedVisual(report.doc);
  expect(original.type).toBe('columnClustered');
  expect(original.wells.values.map(i => i.label)).toEqual(['计划', '完成']);
  expect(original.wells.axis[0].grain).toBe('month');
  // Disposable authored draft: make the loss of both dependent settings observable.
  original.sort = {itemId: original.wells.values[1].id, dir: 'desc'};
  original.topN = {itemId: original.wells.values[1].id, dir: 'top', n: 5};
  const {names} = await read(page.request, app + '/api/datasources/' + report.datasourceId + '/common-columns');
  for (const table of report.model.tables) for (const col of table.columns) {
    col.tech = names.includes(col.name.toLowerCase()) || undefined;
  }
  expect((await page.request.put(url, {
    data: {revision: report.revision, doc: report.doc, model: report.model},
  })).status()).toBe(200);
  const initial = snapshot(fixtureDir), protectedBefore = protectedState(fixtureDir);
  const requests = [], queries = [];
  page.on('request', request => {
    if (request.url() === url && request.method() === 'PUT') requests.push(request.postDataJSON());
  });
  page.on('response', response => {
    if (response.url() !== app + '/api/query' || response.request().method() !== 'POST') return;
    if (response.request().postDataJSON()?.visualId !== visualId) return;
    queries.push(response);
  });
  await page.goto(app + editorPath);
  await expect(chart(page)).toHaveClass(/selected/);
  await openBuild(page);
  await expect(selector(page)).toHaveValue('columnClustered');
  await expect(page.locator('.save-state')).toHaveText('已保存');
  await expect(undo(page)).toBeDisabled();
  await expect(redo(page)).toBeDisabled();
  return {width, url, original: structuredClone(original), model: report.model,
    initial, protectedBefore, published, requests, queries, sql: reference(fixtureDir)};
}

async function checkQuery(page, state, pie) {
  const expectedItems = [state.original.wells.axis[0].id, state.original.wells.values[0].id,
    ...pie ? [] : [state.original.wells.values[1].id]];
  const expected = (pie ? state.sql.rows : state.sql.top).map(r =>
    [r.month, r.planned, ...pie ? [] : [r.completed]]).sort((a, b) => a[0].localeCompare(b[0]));
  let observed;
  await expect.poll(async () => {
    const response = state.queries.at(-1);
    if (!response) return false;
    if (response.status() !== 200) return false;
    const body = await response.json();
    if (!body.main || body.main.fields.length !== expectedItems.length) return false;
    const indices = expectedItems.map(id => body.main.fields.findIndex(f => f.itemId === id));
    if (indices.some(i => i < 0)) return false;
    observed = body.main.rows.map(r => indices.map(i => r[i])).sort((a, b) => a[0].localeCompare(b[0]));
    return JSON.stringify(observed) === JSON.stringify(expected);
  }, {timeout: 15000}).toBe(true);
  await expect(chart(page).locator('canvas').first()).toBeAttached();
  await expect.poll(() => chart(page).locator('.echart canvas').first().evaluate(c => {
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let count = 0;
    for (let i = 0; i < data.length; i += 16) {
      if (data[i + 3] > 100 && Math.max(data[i], data[i + 1], data[i + 2]) - Math.min(data[i], data[i + 1], data[i + 2]) > 45) count++;
    }
    return count;
  })).toBeGreaterThan(25);
  expect(observed).toEqual(expected);
  return observed;
}

async function saved(page, state, expected) {
  await expect.poll(async () => savedVisual((await read(page.request, state.url)).doc)).toEqual(expected);
  await expect(page.locator('.save-state')).toHaveText('已保存');
}

async function noMutation(page, fixtureDir, state) {
  await page.waitForTimeout(950); // Longer than the real 700 ms editor save debounce.
  expect(state.requests).toHaveLength(0);
  expect(snapshot(fixtureDir)).toEqual(state.initial);
  await expect(undo(page)).toBeDisabled();
  await expect(redo(page)).toBeDisabled();
}

async function propose(page) {
  await selector(page).focus();
  await selector(page).selectOption('pie');
  const warning = dialog(page);
  await expect(warning).toBeVisible();
  await expect(warning).toContainText('移除的字段绑定（1）');
  const dropped = warning.getByRole('listitem').filter({hasText: 'production_orders.completed_quantity'});
  await expect(dropped).toContainText('完成');
  await expect(dropped).toContainText('求和');
  await expect(warning).toContainText('排序：完成（降序）');
  await expect(warning).toContainText('前 5 项：完成');
  await expect(warning.getByRole('button', {name: '取消', exact: true})).toBeFocused();
  await expect(selector(page)).toHaveValue('columnClustered');
  return warning;
}

if (process.env.CC_CHART_CONVERSION_CAPTURE === 'baseline') {
  test('baseline: choosing a one-value chart silently removes the completed series', async ({auditedPage: page, app, fixtureDir}, info) => {
    const state = await prepare(page, app, fixtureDir);
    await checkQuery(page, state, false);
    await capture(page, info, 'before');
    await selector(page).focus();
    await selector(page).selectOption('pie');
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(async () => savedVisual((await read(page.request, state.url)).doc).type).toBe('pie');
    const changed = savedVisual((await read(page.request, state.url)).doc);
    expect(changed.wells.values).toEqual([state.original.wells.values[0]]);
    expect(changed.sort).toBeUndefined();
    expect(changed.topN).toBeUndefined();
    const rows = await checkQuery(page, state, true);
    await capture(page, info, 'unguarded-conversion');
    expect(protectedState(fixtureDir)).toEqual(state.protectedBefore);
    writeFileSync(info.outputPath('baseline.json'), JSON.stringify({
      viewport: page.viewportSize(), original: state.original, converted: changed,
      sql: state.sql, rows, warningCount: await dialog(page).count(),
      publishedAndAclUnchanged: true,
    }, null, 2) + '\n');
  });
}

test('chart conversion discloses lost bindings, cancels without writes and preserves undo plus publication', async ({auditedPage: page, app, fixtureDir}, info) => {
  const state = await prepare(page, app, fixtureDir);
  const beforeRows = await checkQuery(page, state, false);
  await capture(page, info, 'before');
  let warning = await propose(page);
  const geometry = await warning.evaluate(el => {
    const r = el.getBoundingClientRect(), body = el.querySelector('.modal-body');
    return {left: r.left, right: r.right, top: r.top, bottom: r.bottom, viewport: [innerWidth, innerHeight],
      rootOverflow: document.documentElement.scrollWidth - innerWidth,
      bodyOverflow: body ? body.scrollWidth - body.clientWidth : 0};
  });
  expect(geometry.left).toBeGreaterThanOrEqual(0);
  expect(geometry.right).toBeLessThanOrEqual(geometry.viewport[0] + 1);
  expect(geometry.top).toBeGreaterThanOrEqual(0);
  expect(geometry.bottom).toBeLessThanOrEqual(geometry.viewport[1] + 1);
  expect(geometry.rootOverflow).toBeLessThanOrEqual(1);
  expect(geometry.bodyOverflow).toBeLessThanOrEqual(1);
  await capture(page, info, 'warning');
  await noMutation(page, fixtureDir, state);
  await page.keyboard.press('Enter'); // Safe default focus is Cancel.
  await expect(warning).toHaveCount(0);
  await expect(selector(page)).toBeFocused();
  await noMutation(page, fixtureDir, state);
  warning = await propose(page);
  await page.keyboard.press('Escape');
  await expect(warning).toHaveCount(0);
  await expect(selector(page)).toBeFocused();
  await noMutation(page, fixtureDir, state);

  // Lossless conversion remains a one-step operation, not a warning habit.
  await selector(page).selectOption('barClustered');
  await expect(dialog(page)).toHaveCount(0);
  const horizontal = {...state.original, type: 'barClustered'};
  await saved(page, state, horizontal);
  await checkQuery(page, state, false);
  await undo(page).press('Enter');
  await saved(page, state, state.original);
  await expect(undo(page)).toBeDisabled();
  await expect(redo(page)).toBeEnabled();

  warning = await propose(page);
  const committedBefore = state.requests.length;
  await warning.getByRole('button', {name: '仍然更改', exact: true}).press('Enter');
  await expect(warning).toHaveCount(0);
  await expect(selector(page)).toBeFocused();
  const convertedAxis = structuredClone(state.original.wells.axis);
  // Existing type adaptation normalizes nonaggregated dim-well items to omit agg.
  for (const item of convertedAxis) delete item.agg;
  const converted = {...state.original, type: 'pie',
    wells: {axis: convertedAxis, values: [state.original.wells.values[0]]}};
  delete converted.sort;
  delete converted.topN;
  await saved(page, state, converted);
  await expect.poll(() => state.requests.length).toBe(committedBefore + 1);
  const afterRows = await checkQuery(page, state, true);
  await capture(page, info, 'converted');
  expect(protectedState(fixtureDir)).toEqual(state.protectedBefore);
  await undo(page).press('Enter');
  await saved(page, state, state.original);
  await expect(selector(page)).toHaveValue('columnClustered');
  await expect(undo(page)).toBeDisabled();
  expect(await checkQuery(page, state, false)).toEqual(beforeRows);
  await capture(page, info, 'undo');
  await redo(page).press('Enter');
  await saved(page, state, converted);
  await expect(redo(page)).toBeDisabled();
  expect(await checkQuery(page, state, true)).toEqual(afterRows);
  await page.reload();
  await expect(chart(page)).toHaveClass(/selected/);
  await openBuild(page);
  await expect(selector(page)).toHaveValue('pie');
  await expect(undo(page)).toBeDisabled();
  await saved(page, state, converted);
  await checkQuery(page, state, true);
  await capture(page, info, 'reopened');
  expect((await read(page.request, state.url + '/published')).doc).toEqual(state.published);
  expect(protectedState(fixtureDir)).toEqual(state.protectedBefore);
  writeFileSync(info.outputPath('measurements.json'), JSON.stringify({
    viewport: page.viewportSize(), synthetic: true, geometry, original: state.original, converted,
    sql: state.sql, beforeRows, afterRows, reportWrites: state.requests.length,
    cancelWrites: 0, singleDestructiveAction: true, undoRestoredOriginalBindingIds: true,
    publishedAndAclUnchanged: true,
  }, null, 2) + '\n');
});
