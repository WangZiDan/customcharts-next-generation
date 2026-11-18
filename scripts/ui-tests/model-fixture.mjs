import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { expect, fixturePassword } from './fixture.mjs';

export const reportId = 'r_manufacturing_review';
export const reportPath = '/api/reports/' + reportId;
export const tableName = '按架构、表名或显示名搜索表';

export function readDatabase(fixture, file, sql, ...args) {
  const db = new DatabaseSync(join(fixture, file), {readOnly: true});
  try { return db.prepare(sql).get(...args); }
  finally { db.close(); }
}

export function snapshot(fixture) {
  return {
    report: readDatabase(fixture, 'data/app.db', 'SELECT * FROM reports WHERE id=?', reportId),
    policy: readDatabase(fixture, 'data/access.db', 'SELECT * FROM board_policies WHERE id=?', reportId),
  };
}

export async function login(request, app, username) {
  const response = await request.post(app + '/api/auth/login', {data: {username, password: fixturePassword(app, username)}});
  expect(response.status()).toBe(200);
}

export async function openModel(page, app, fixture, {inactive = false, missingEndpoints = false, tableLimit} = {}) {
  const width = page.viewportSize().width;
  await page.setViewportSize({width, height: {1440: 900, 1366: 768, 375: 812}[width]});
  await login(page.request, app, 'manufacturing_admin');
  const url = app + reportPath;
  const response = await page.request.get(url);
  expect(response.status()).toBe(200);
  const {model, revision, datasourceId, doc} = await response.json();
  if (tableLimit !== undefined) {
    model.tables = model.tables.slice(0, tableLimit);
    const kept = new Set(model.tables.map(t => t.id));
    model.relationships = model.relationships.filter(r => kept.has(r.fromTable) && kept.has(r.toTable));
    model.measures = [];
    doc.pages = [{...doc.pages[0], visuals: [], filters: []}];
    doc.filters = [];
  }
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
  expect((await page.request.put(url, {data: {model, revision, doc: tableLimit === undefined ? undefined : doc}})).status()).toBe(200);
  const initial = snapshot(fixture);
  await page.goto(app + '/edit/' + reportId);
  await page.locator('.studio-stages').getByRole('button', {name: /连接模型/}).click();
  await expect(page.getByRole('searchbox', {name: tableName, exact: true})).toBeVisible();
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
