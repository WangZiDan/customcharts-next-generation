import { DatabaseSync } from 'node:sqlite';
import { isDeepStrictEqual } from 'node:util';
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
  return {width, url, app, frames: new Map(), seen: new Set(), checks: [], original: structuredClone(original), model: report.model,
    initial, protectedBefore, published, requests, queries, sql: reference(fixtureDir)};
}

// Host caches complete query results for 60s. Revisiting a conversion can repaint
// its old result correctly without any new HTTP response. Inspect each proof separately.
function queryShape(v) {
  return {type: v.type, wells: v.wells, filters: v.filters, sort: v.sort ?? null, topN: v.topN ?? null};
}
function dataRows(data, ids) {
  const fields = data.main?.fields ?? [];
  const indices = ids.map(id => fields.findIndex(f => f.itemId === id));
  if (fields.length !== ids.length || indices.some(i => i < 0)) return {observedFieldIds: fields.map(f => f.itemId)};
  return data.main.rows.map(r => indices.map(i => r[i])).sort((a, b) => a[0].localeCompare(b[0]));
}

// Measure only the real, painted chromatic marks on the ECharts canvas. Exclude
// neutral text/grid and sample occupancy by position AND hue. This distinguishes
// horizontal bars, vertical bars and the circle even on the narrow authoring tray.
async function paintProfile(canvas) {
  return canvas.evaluate(c => {
    const w = c.width, h = c.height, rgba = c.getContext('2d').getImageData(0, 0, w, h).data;
    const bins = Array(32 * 20 * 3).fill(0);
    let ink = 0;
    for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
      const at = (y * w + x) * 4, r = rgba[at], g = rgba[at + 1], b = rgba[at + 2];
      if (rgba[at + 3] <= 180 || Math.max(r, g, b) - Math.min(r, g, b) < 55) continue;
      const hue = r >= g && r >= b ? 0 : g >= b ? 1 : 2;
      bins[3 * (32 * Math.floor(20 * y / h) + Math.floor(32 * x / w)) + hue]++;
      ink++;
    }
    return {w, h, ink, bins};
  });
}
function paintDifference(a, b) {
  const aa = Math.ceil(a.w / 2) * Math.ceil(a.h / 2), bb = Math.ceil(b.w / 2) * Math.ceil(b.h / 2);
  return a.bins.reduce((n, v, i) => n + Math.abs(v / aa - b.bins[i] / bb), 0) /
    Math.max(a.ink / aa, b.ink / bb, Number.EPSILON);
}
async function checkPaint(page, state, type, phase) {
  const canvas = chart(page).locator('.echart canvas').first(), prior = state.frames.get(type);
  await expect(canvas).toBeVisible();
  await expect(chart(page).locator('.vz-loading')).toHaveCount(0);
  await page.evaluate(() => document.fonts.ready);
  let last, frame, stable = 0;
  const diagnostics = () => !frame ? {} : {size: [frame.w, frame.h], ink: frame.ink, stable,
    differences: Object.fromEntries([...state.frames].map(([k, f]) => [k, paintDifference(frame, f)]))};
  await expect.poll(async () => {
    frame = await paintProfile(canvas);
    stable = frame.ink > 25 && last && paintDifference(frame, last) < .001 ? stable + 1 : 0;
    last = frame;
    return {stable: stable >= 3,
      matchesPrior: !prior || paintDifference(frame, prior) <= .035,
      differsFromOtherTypes: [...state.frames].every(([other, seen]) => other === type || paintDifference(frame, seen) >= .15)};
  }, {message: phase + ': settled painted marks must match the same type and differ from every other type', intervals: [120], timeout: 10000})
    .toEqual({stable: true, matchesPrior: true, differsFromOtherTypes: true}).catch(e => {
      throw new Error(phase + ': ' + JSON.stringify(diagnostics()) + '\n' + e.message, {cause: e});
    });
  if (!prior) state.frames.set(type, frame);
  return {canvas: [frame.w, frame.h], coloredSamples: frame.ink, priorDifference: prior ? paintDifference(frame, prior) : null,
    otherDifferences: Object.fromEntries([...state.frames].filter(([k]) => k !== type).map(([k, v]) => [k, paintDifference(frame, v)]))};
}

async function checkQuery(page, state, type, phase) {
  const report = await read(page.request, state.url), v = savedVisual(report.doc);
  const label = phase + ' type=' + type + ' revision=' + report.revision;
  expect(v.type, label).toBe(type);
  const pie = type === 'pie', ids = [state.original.wells.axis[0].id, state.original.wells.values[0].id,
    ...pie ? [] : [state.original.wells.values[1].id]];
  const expected = (pie ? state.sql.rows : state.sql.top).map(r =>
    [r.month, r.planned, ...pie ? [] : [r.completed]]).sort((a, b) => a[0].localeCompare(b[0]));
  const shape = queryShape(v), sheet = report.doc.pages.find(p => p.id === 'production');
  const matches = response => {
    const sent = response.request().postDataJSON();
    return response.status() === 200 && sent.mode === 'draft' && sent.visualId === visualId &&
      sent.pageId === sheet.id && sent.reportId === reportId && isDeepStrictEqual(queryShape(sent.visual), shape) &&
      isDeepStrictEqual(sent.pageFilters, sheet.filters) && isDeepStrictEqual(sent.reportFilters, report.doc.filters) &&
      isDeepStrictEqual(sent.extra, []);
  };
  let captured;
  await expect.poll(async () => {
    captured = state.queries.filter(matches).at(-1);
    return captured ? dataRows(await captured.json(), ids) : {
      matchingEditorResponse: false, observed: state.queries.map(r => [r.status(), r.request().postDataJSON()?.visual?.type])};
  }, {message: label + ': editor response for this exact binding/sort/Top N must equal SQLite', timeout: 15000}).toEqual(expected);
  const sameResponse = state.seen.has(captured);
  state.seen.add(captured);

  // A fresh, independent authorized query under this same fixture session checks
  // the *persisted* current draft after undo/redo, not merely a past valid result.
  const direct = await page.request.post(state.app + '/api/query', {data: {
    mode: 'draft', reportId, pageId: sheet.id, visualId, model: report.model, visual: v,
    extra: [], pageFilters: sheet.filters, reportFilters: report.doc.filters}});
  expect(direct.status(), label + ': fresh query status').toBe(200);
  expect(dataRows(await direct.json(), ids), label + ': fresh current-draft rows').toEqual(expected);
  const paint = await checkPaint(page, state, type, label);
  state.checks.push({phase, type, revision: report.revision, matchedEarlierEditorResponse: sameResponse,
    rowCount: expected.length, fieldIds: ids, ...paint});
  return expected;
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
    await checkQuery(page, state, 'columnClustered', 'baseline-before');
    await capture(page, info, 'before');
    await selector(page).focus();
    await selector(page).selectOption('pie');
    await expect(dialog(page)).toHaveCount(0);
    await expect.poll(async () => savedVisual((await read(page.request, state.url)).doc).type).toBe('pie');
    const changed = savedVisual((await read(page.request, state.url)).doc);
    expect(changed.wells.values).toEqual([state.original.wells.values[0]]);
    expect(changed.sort).toBeUndefined();
    expect(changed.topN).toBeUndefined();
    const rows = await checkQuery(page, state, 'pie', 'baseline-unguarded');
    await capture(page, info, 'unguarded-conversion');
    expect(protectedState(fixtureDir)).toEqual(state.protectedBefore);
    writeFileSync(info.outputPath('baseline.json'), JSON.stringify({
      viewport: page.viewportSize(), original: state.original, converted: changed,
      sql: state.sql, rows, checks: state.checks, warningCount: await dialog(page).count(),
      publishedAndAclUnchanged: true,
    }, null, 2) + '\n');
  });
}

test('chart conversion discloses lost bindings, cancels without writes and preserves undo plus publication', async ({auditedPage: page, app, fixtureDir}, info) => {
  const state = await prepare(page, app, fixtureDir);
  const beforeRows = await checkQuery(page, state, 'columnClustered', 'before');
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
  await checkQuery(page, state, 'barClustered', 'lossless');
  await undo(page).press('Enter');
  await saved(page, state, state.original);
  await expect(undo(page)).toBeDisabled();
  await expect(redo(page)).toBeEnabled();
  await checkQuery(page, state, 'columnClustered', 'undo-lossless');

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
  const afterRows = await checkQuery(page, state, 'pie', 'converted');
  await capture(page, info, 'converted');
  expect(protectedState(fixtureDir)).toEqual(state.protectedBefore);
  await undo(page).press('Enter');
  await saved(page, state, state.original);
  await expect(selector(page)).toHaveValue('columnClustered');
  await expect(undo(page)).toBeDisabled();
  expect(await checkQuery(page, state, 'columnClustered', 'undo-destructive')).toEqual(beforeRows);
  await capture(page, info, 'undo');
  await redo(page).press('Enter');
  await saved(page, state, converted);
  await expect(redo(page)).toBeDisabled();
  expect(await checkQuery(page, state, 'pie', 'redo-destructive')).toEqual(afterRows);
  state.queries.length = 0; // A full navigation must capture a fresh editor response.
  await page.reload();
  await expect(chart(page)).toHaveClass(/selected/);
  await openBuild(page);
  await expect(selector(page)).toHaveValue('pie');
  await expect(undo(page)).toBeDisabled();
  await saved(page, state, converted);
  await checkQuery(page, state, 'pie', 'reopened');
  await capture(page, info, 'reopened');
  expect((await read(page.request, state.url + '/published')).doc).toEqual(state.published);
  expect(protectedState(fixtureDir)).toEqual(state.protectedBefore);
  writeFileSync(info.outputPath('measurements.json'), JSON.stringify({
    viewport: page.viewportSize(), synthetic: true, geometry, original: state.original, converted,
    sql: state.sql, beforeRows, afterRows, checks: state.checks, reportWrites: state.requests.length,
    cancelWrites: 0, singleDestructiveAction: true, undoRestoredOriginalBindingIds: true,
    publishedAndAclUnchanged: true,
  }, null, 2) + '\n');
});
