import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { seedManufacturingDb } from '../../scripts/seed-manufacturing-db.ts';
import { openDriver } from '../src/db/drivers.ts';
import { parseConnString } from '../src/db/connstring.ts';
import { DIALECTS } from '../src/db/dialect.ts';
import { queryVisual } from '../src/engine/visual.ts';
import { clearQueryCache, type RunCtx } from '../src/engine/run.ts';
import { scopedVisual, scopedModel, type EffectiveAccess } from '../../shared/access.ts';
import type { Cell, ModelDoc, Visual, VisualData } from '../../shared/types.ts';
import { buildChart } from '../../web/src/visuals/chartOption.ts';
import { defaultFormat } from '../../web/src/visuals/defaults.ts';
import { themeOf } from '../../web/src/visuals/theme.ts';
import { SqliteStore } from '../src/store.ts';
import { AccessStore } from '../src/access.ts';
import { HttpError, registerRoutes } from '../src/routes.ts';
import { sha256 } from '../src/crypto.ts';
import * as echarts from 'echarts/core';
import { HeatmapChart } from 'echarts/charts';
import { GridComponent, VisualMapComponent, TooltipComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';

const visual: Visual = { id: 'heat', type: 'heatmap', x: 0, y: 0, w: 700, h: 400, z: 0, filters: [], format: {}, wells: {
  x: [{ id: 'month', kind: 'column', field: { table: 'calendar', column: 'month_label' } }],
  y: [{ id: 'dept', kind: 'column', field: { table: 'departments', column: 'name' } }],
  values: [{ id: 'count', kind: 'column', field: { table: 'sales_orders', column: 'id' }, agg: 'countDistinct' }],
} };
const access: EffectiveAccess = { actions: ['view', 'design'], pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [], managed: true };
const dataOf = (rows: Cell[][]): VisualData => ({ main: { fields: [
  { key: 'x', itemId: 'month', well: 'x', role: 'dim', label: 'Month', dataType: 'string', field: visual.wells.x![0]!.field },
  { key: 'y', itemId: 'dept', well: 'y', role: 'dim', label: 'Department', dataType: 'string', field: visual.wells.y![0]!.field },
  { key: 'm', itemId: 'count', well: 'values', role: 'measure', label: 'Count', dataType: 'number', format: { decimals: 2, prefix: '$' } },
], rows, truncated: false }, warnings: [], ms: 0 });
const render = (rows: Cell[][]) => buildChart(visual, defaultFormat('heatmap'), dataOf(rows), themeOf({ mode: 'light', palette: 'default' }), null, { w: 700, h: 400 });

test('heatmap typed categories, sparse cells, zero, formatting, selection, cardinality and real ECharts render', () => {
  const result = render([[1, 'a', 0], ['1', 'a', -2], [null, 'a', 4], ['missing', 'b', null], ['bad', 'b', Infinity], ['nan', 'b', NaN]]);
  assert.equal(result.option.series[0].data.length, 3);
  assert.deepEqual(result.option.series[0].data.map((c: any) => c.value), [[0, 0, 0], [1, 0, -2], [2, 0, 4]]);
  assert.equal(result.option.visualMap.dimension, 2);
  assert.equal(result.option.visualMap.min, -2);
  assert.match(result.option.tooltip.formatter({ value: [0, 0, 0] }), /\$0\.00/);
  assert.equal(result.option.series[0].data[2].sel.filters[0].op, 'isNull');
  assert.notEqual(result.option.series[0].data[0].sel.key, result.option.series[0].data[1].sel.key);
  assert.equal(render([]).option, null);
  assert.equal(render([['a', 'b', null]]).option, null);
  assert.equal(render(Array.from({ length: 201 }, (_, i) => [i, 'a', 1])).option, null);
  assert.equal(render(Array.from({ length: 5001 }, (_, i) => [i, 'a', 1])).option, null);
  assert.equal(render([['a', 'b', 1], ['a', 'b', 2]]).option, null);
  const bad = dataOf([]); bad.main.fields.pop();
  assert.match(buildChart(visual, defaultFormat('heatmap'), bad, themeOf(undefined), null, { w: 1, h: 1 }).hint!, /配置/);
  const fmt = defaultFormat('heatmap'); fmt.heatmap.scale = 'diverging'; fmt.heatmap.reverse = true; fmt.labels.show = true;
  const key = result.option.series[0].data[0].sel.key;
  const dark = buildChart(visual, fmt, dataOf([[1, 'a', 0], ['1', 'a', -2]]), themeOf({ mode: 'dark', palette: 'warm' }), new Set([key]), { w: 700, h: 400 });
  assert.deepEqual([dark.option.visualMap.min, dark.option.visualMap.max], [-2, 2]);
  assert.equal(dark.option.series[0].data[1].itemStyle.opacity, 0.28);
  echarts.use([HeatmapChart, GridComponent, VisualMapComponent, TooltipComponent, SVGRenderer]);
  const chart = echarts.init(null, undefined, { renderer: 'svg', ssr: true, width: 700, height: 400 });
  try { chart.setOption(dark.option); const svg = chart.renderToSVGString(); assert.match(svg, /<svg/); assert.match(svg, /Department/); assert.ok(svg.length > 2000); }
  finally { chart.dispose(); }
});

test('heatmap real manufacturing joins, scoped Fastify publication, saved reopen, ACL and bounded SQL', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cc-heatmap-'));
  const previous = process.env.CC_EXTERNAL_SQLITE_DIR;
  process.env.CC_EXTERNAL_SQLITE_DIR = root;
  seedManufacturingDb(join(root, 'fixture.sqlite'));
  const db = new DatabaseSync(join(root, 'fixture.sqlite'));
  db.exec(`CREATE TABLE cells(x TEXT, y TEXT, value REAL); WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<5100) INSERT INTO cells SELECT printf('%05d',i),'y',i FROM n; CREATE TABLE sparse(x TEXT,y TEXT,value REAL); INSERT INTO sparse VALUES('a','a',0),('a','b',NULL),('b','b',-2),('c','c',1e999);`);
  db.close();
  const driver = await openDriver(parseConnString('sqlite', 'fixture.sqlite'));
  const app = Fastify(), store = new SqliteStore(':memory:'), acl = new AccessStore(':memory:');
  try {
    const tables = await driver.listTables(), columns = await driver.listColumns(tables), fks = await driver.listForeignKeys();
    const model: ModelDoc = { tables: tables.map(t => ({ ...t, id: t.name, x: 0, y: 0, columns: columns[`main.${t.name}`]! })), relationships: fks.map((fk, i) => ({ id: String(i), fromTable: fk.table, fromColumn: fk.column, fromCard: 'many', toTable: fk.refTable, toColumn: fk.refColumn, toCard: 'one', active: true })), measures: [] };
    const ctx = (m = model): RunCtx => ({ dsId: root, model: m, dialect: DIALECTS.sqlite, driver, sql: [], warnings: new Set() });
    const actual = await queryVisual(ctx(), visual, []);
    const control = await driver.query('SELECT c.month_label,d.name,COUNT(DISTINCT s.id) FROM sales_orders s JOIN calendar c ON c.day_id=s.order_date LEFT JOIN departments d ON d.id=s.department_id GROUP BY c.month_label,d.name ORDER BY c.month_label,d.name IS NULL,d.name');
    assert.deepEqual(actual.main.rows, control.rows);
    assert.equal(actual.main.rows.reduce((s, r) => s + Number(r[2]), 0), 3000);
    for (const item of Object.values(visual.wells).flat()) {
      const denied = { ...access, deniedFields: [item.field!] };
      assert.equal(scopedVisual(visual, model, denied), null);
      await assert.rejects(queryVisual(ctx(scopedModel(model, denied)), visual, []), /热力图/);
    }
    model.measures.push({ id: 'count', name: 'Count', table: 'sales_orders', expr: { t: 'agg', agg: 'countDistinct', field: { table: 'sales_orders', column: 'id' } } });
    const named = structuredClone(visual); named.wells.values = [{ id: 'count', kind: 'measure', measureId: 'count' }];
    assert.equal(scopedVisual(named, model, { ...access, deniedFields: [{ table: 'sales_orders', column: 'id' }] }), null);
    for (const key of ['x', 'y', 'values']) {
      const bad = structuredClone(visual); bad.wells[key] = [];
      await assert.rejects(queryVisual(ctx(), bad, []), /热力图/);
      bad.wells[key] = [visual.wells[key]![0]!, visual.wells[key]![0]!];
      await assert.rejects(queryVisual(ctx(), bad, []), /热力图/);
    }
    const cells = structuredClone(visual);
    for (const [well, column] of [['x', 'x'], ['y', 'y'], ['values', 'value']]) cells.wells[well!] = [{ id: well!, kind: 'column', field: { table: 'cells', column: column! }, agg: well === 'values' ? 'sum' : 'none' }];
    const bounded = await queryVisual(ctx(), { ...cells, topN: { n: 100000, itemId: 'values', dir: 'top' } }, []);
    assert.equal(bounded.main.rows.length, 5000); assert.equal(bounded.main.truncated, true);
    const top = await queryVisual(ctx(), { ...cells, topN: { n: 2, itemId: 'values', dir: 'top' }, sort: { itemId: 'x', dir: 'asc' } }, []);
    assert.deepEqual(top.main.rows, [['05099', 'y', 5099], ['05100', 'y', 5100]]); assert.equal(top.main.truncated, false);
    for (const items of Object.values(cells.wells)) items[0]!.field!.table = 'sparse';
    const sparse = await queryVisual(ctx(), cells, []);
    assert.deepEqual(sparse.main.rows, [['a', 'a', 0], ['a', 'b', null], ['b', 'b', -2], ['c', 'c', null]]);
    await app.register(cookie);
    app.setErrorHandler((e, _q, r) => r.status(e instanceof HttpError ? e.status : 500).send({ error: e instanceof Error ? e.message : 'error' }));
    const user = store.createUser({ username: 'synthetic', displayName: 'Synthetic', role: 'editor', passwordHash: '' });
    store.createSession(sha256('heatmap-token'), user.id, new Date(Date.now() + 300000).toISOString());
    store.saveDataSource({ id: 'ds', name: 'Synthetic', kind: 'sqlite', database: 'fixture.sqlite', secretEnc: null, mode: 'fields', createdAt: '', updatedAt: '' });
    const doc = { theme: { mode: 'light' as const, palette: 'default' }, filters: [], pages: [{ id: 'p', name: 'Heatmap', width: 1000, height: 700, filters: [], visuals: [visual] }] };
    store.saveReport({ id: 'r', name: 'Heatmap', datasourceId: 'ds', model, doc, rev: 1, updatedAt: '', createdBy: user.id, published: null, publishedRev: null, publishedAt: null, visibility: 'all', viewerIds: [], allowExport: false });
    const grant = { id: 'g', subject: 'user' as const, subjectId: user.id, actions: ['view', 'design', 'publish'] as const, pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [] };
    const setGrant = (deniedFields: {table:string;column:string}[] = []) => acl.savePolicy({ reportId: 'r', revision: acl.policy('r')?.revision ?? 0, enabled: true, grants: [{ ...grant, actions: [...grant.actions], deniedFields }] });
    setGrant(); registerRoutes(app, { store, accessStore: acl, driverFor: async () => driver });
    const request = (method: 'POST'|'GET'|'PUT', url: string, payload?: any) => app.inject({ method, url, cookies: { cc_session: 'heatmap-token' }, payload });
    const saved = await request('PUT', '/api/reports/r', { model, doc }); assert.equal(saved.statusCode, 200, saved.body);
    const reopened = await request('GET', '/api/reports/r'); assert.equal(reopened.statusCode, 200, reopened.body);
    assert.deepEqual(reopened.json().doc.pages[0].visuals[0], visual);
    const published = await request('POST', '/api/reports/r/publish', {}); assert.equal(published.statusCode, 200, published.body);
    store.updateUser(user.id, { role: 'viewer' });
    const query = (mode = 'published') => request('POST', '/api/query', { reportId: 'r', pageId: 'p', visualId: 'heat', mode, visual: { ...visual, wells: {} }, model: { tables: [] } });
    const result = await query(); assert.equal(result.statusCode, 200, result.body); assert.deepEqual(result.json().main.rows, actual.main.rows);
    for (const item of Object.values(visual.wells).flat()) { setGrant([item.field!]); const denied = await query(); assert.equal(denied.statusCode, 404, denied.body); assert.equal(denied.json().main, undefined); }
    setGrant(); const invalidDraft = await query('draft'); assert.equal(invalidDraft.statusCode, 400, invalidDraft.body);
    const draft = await request('POST', '/api/query', { reportId: 'r', pageId: 'p', visualId: 'heat', mode: 'draft', visual, model });
    assert.equal(draft.statusCode, 200, draft.body);
    const selected = buildChart(visual, defaultFormat('heatmap'), actual, themeOf(undefined), null, { w: 700, h: 400 }).option.series[0].data[0].sel;
    const filtered = await queryVisual(ctx(), visual, selected.filters);
    assert.deepEqual(filtered.main.rows, [actual.main.rows[0]]);
    const scoped = ctx(); scoped.mandatoryFilters = [{ id: 'dept', field: { table: 'sales_orders', column: 'department_id' }, op: 'in', values: [1] }];
    assert.equal((await queryVisual(scoped, visual, [])).main.rows.reduce((n, row) => n + Number(row[2]), 0), 991);
  } finally { await app.close(); store.close(); acl.close(); await driver.close(); clearQueryCache(); if (previous === undefined) delete process.env.CC_EXTERNAL_SQLITE_DIR; else process.env.CC_EXTERNAL_SQLITE_DIR = previous; rmSync(root, { recursive: true, force: true }); }
});
