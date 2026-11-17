import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { seedManufacturingDb } from '../../scripts/seed-manufacturing-db.ts';
import { openDriver } from '../src/db/drivers.ts';
import { parseConnString } from '../src/db/connstring.ts';
import { DIALECTS } from '../src/db/dialect.ts';
import { queryVisual } from '../src/engine/visual.ts';
import { clearQueryCache, type RunCtx } from '../src/engine/run.ts';
import { scopedVisual, scopedModel, type EffectiveAccess } from '../../shared/access.ts';
import type { ModelDoc, Visual } from '../../shared/types.ts';
import { SqliteStore } from '../src/store.ts';
import { AccessStore } from '../src/access.ts';
import { HttpError, registerRoutes } from '../src/routes.ts';
import { sha256 } from '../src/crypto.ts';
import { trendSummary } from '../../web/src/visuals/trend.ts';
const visual: Visual = { id: 'trend', type: 'trendKpi', x: 0, y: 0, w: 320, h: 220, z: 0, filters: [], format: {}, wells: {
 axis: [{ id: 'month', kind: 'column', field: { table: 'calendar', column: 'day_id' }, grain: 'month' }],
 values: [{ id: 'count', kind: 'column', field: { table: 'sales_orders', column: 'id' }, agg: 'countDistinct' }],
} };
const access: EffectiveAccess = { actions: ['view', 'design'], pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [], managed: true };
test('trend missing, zero, negative, gap and overflow semantics', () => {
 assert.equal(trendSummary([]).value, null);
 assert.equal(trendSummary([['a', 2]]).delta, null);
 assert.equal(trendSummary([['a', 2], ['b', null]]).delta, null);
 assert.equal(trendSummary([['a', 0], ['b', 2]]).percent, null);
 assert.equal(trendSummary([['a', -4], ['b', -2]]).percent, 50);
 assert.equal(trendSummary([['a', 4], ['b', 0]]).percent, -100);
 const gap = trendSummary([['a', 2], ['b', null], ['c', 4]]);
 assert.equal(gap.delta, 2); assert.equal(gap.previousPeriod, 'a'); assert.equal((gap.path.match(/M/g) ?? []).length, 2);
 assert.equal(trendSummary([['a', 2], ['b', Infinity]]).value, null);
 assert.equal(trendSummary([['a', -1e308], ['b', 1e308]]).delta, null);
});

test('trend real manufacturing joins, scoped Fastify publication, saved reopen, ACL and bounded SQL', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cc-heatmap-'));
  const previous = process.env.CC_EXTERNAL_SQLITE_DIR;
  process.env.CC_EXTERNAL_SQLITE_DIR = root;
  seedManufacturingDb(join(root, 'fixture.sqlite'));
  const driver = await openDriver(parseConnString('sqlite', 'fixture.sqlite'));
  const app = Fastify(), store = new SqliteStore(':memory:'), acl = new AccessStore(':memory:');
  try {
    const tables = await driver.listTables(), columns = await driver.listColumns(tables), fks = await driver.listForeignKeys();
    const model: ModelDoc = { tables: tables.map(t => ({ ...t, id: t.name, x: 0, y: 0, columns: columns[`main.${t.name}`]! })), relationships: fks.map((fk, i) => ({ id: String(i), fromTable: fk.table, fromColumn: fk.column, fromCard: 'many', toTable: fk.refTable, toColumn: fk.refColumn, toCard: 'one', active: true })), measures: [] };
    const ctx = (m = model): RunCtx => ({ dsId: root, model: m, dialect: DIALECTS.sqlite, driver, sql: [], warnings: new Set() });
    const actual = await queryVisual(ctx(), visual, []);
    const control = await driver.query("SELECT strftime('%Y-%m',c.day_id),COUNT(DISTINCT s.id) FROM sales_orders s JOIN calendar c ON c.day_id=s.order_date GROUP BY 1 ORDER BY 1");
    assert.deepEqual(actual.main.rows, control.rows);
    assert.equal(actual.main.rows.reduce((s, r) => s + Number(r[1]), 0), 3000);
    for (const item of Object.values(visual.wells).flat()) {
      const denied = { ...access, deniedFields: [item.field!] };
      assert.equal(scopedVisual(visual, model, denied), null);
      await assert.rejects(queryVisual(ctx(scopedModel(model, denied)), visual, []), /趋势指标卡/);
    }
    model.measures.push({ id: 'count', name: 'Count', table: 'sales_orders', expr: { t: 'agg', agg: 'countDistinct', field: { table: 'sales_orders', column: 'id' } } });
    const named = structuredClone(visual); named.wells.values = [{ id: 'count', kind: 'measure', measureId: 'count' }];
    assert.equal(scopedVisual(named, model, { ...access, deniedFields: [{ table: 'sales_orders', column: 'id' }] }), null);
    for (const key of ['axis', 'values']) {
      const bad = structuredClone(visual); bad.wells[key] = [];
      await assert.rejects(queryVisual(ctx(), bad, []), /趋势指标卡/);
      bad.wells[key] = [visual.wells[key]![0]!, visual.wells[key]![0]!];
      await assert.rejects(queryVisual(ctx(), bad, []), /趋势指标卡/);
    }
    const badDate = structuredClone(visual); badDate.wells.axis![0]!.field!.column = 'month_label';
    await assert.rejects(queryVisual(ctx(), badDate, []), /趋势指标卡/);
    const daily = structuredClone(visual); daily.wells.axis![0]!.grain = 'day';
    const bounded = await queryVisual(ctx(), { ...daily, sort: { itemId: 'count', dir: 'desc' }, topN: { n: 1, itemId: 'count', dir: 'top' } }, []);
    assert.equal(bounded.main.rows.length, 120); assert.equal(bounded.main.truncated, true);
    const dailyControl = await driver.query("SELECT c.day_id,COUNT(DISTINCT s.id) FROM sales_orders s JOIN calendar c ON c.day_id=s.order_date GROUP BY 1 ORDER BY 1 DESC LIMIT 120");
    assert.deepEqual(bounded.main.rows, dailyControl.rows.reverse());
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
    const query = (mode = 'published') => request('POST', '/api/query', { reportId: 'r', pageId: 'p', visualId: 'trend', mode, visual: { ...visual, wells: {} }, model: { tables: [] } });
    const result = await query(); assert.equal(result.statusCode, 200, result.body); assert.deepEqual(result.json().main.rows, actual.main.rows);
    for (const item of Object.values(visual.wells).flat()) { setGrant([item.field!]); const denied = await query(); assert.equal(denied.statusCode, 404, denied.body); assert.equal(denied.json().main, undefined); }
    setGrant(); const invalidDraft = await query('draft'); assert.equal(invalidDraft.statusCode, 400, invalidDraft.body);
    const draft = await request('POST', '/api/query', { reportId: 'r', pageId: 'p', visualId: 'trend', mode: 'draft', visual, model });
    assert.equal(draft.statusCode, 200, draft.body);
    const dateFilter = { id: 'date', field: { table: 'calendar', column: 'day_id' }, op: 'gte' as const, values: ['2026-06-01'] };
    const filtered = await request('POST', '/api/query', { reportId: 'r', pageId: 'p', visualId: 'trend', mode: 'published', extra: [dateFilter] });
    assert.equal(filtered.statusCode, 200, filtered.body);
    const filteredControl = await driver.query("SELECT strftime('%Y-%m',c.day_id),COUNT(DISTINCT s.id) FROM sales_orders s JOIN calendar c ON c.day_id=s.order_date WHERE c.day_id >= '2026-06-01' GROUP BY 1 ORDER BY 1");
    assert.deepEqual(filtered.json().main.rows, filteredControl.rows);
    assert.ok(filteredControl.rows.length < actual.main.rows.length);
    acl.savePolicy({ reportId: 'r', revision: acl.policy('r')!.revision, enabled: true, grants: [{ ...grant, actions: [...grant.actions], filters: [{ id: 'dept', field: { table: 'sales_orders', column: 'department_id' }, op: 'in', values: [1] }] }] });
    const combined = await request('POST', '/api/query', { reportId: 'r', pageId: 'p', visualId: 'trend', mode: 'published', extra: [dateFilter] });
    assert.equal(combined.statusCode, 200, combined.body);
    const combinedControl = await driver.query("SELECT strftime('%Y-%m',c.day_id),COUNT(DISTINCT s.id) FROM sales_orders s JOIN calendar c ON c.day_id=s.order_date WHERE c.day_id >= '2026-06-01' AND s.department_id=1 GROUP BY 1 ORDER BY 1");
    assert.deepEqual(combined.json().main.rows, combinedControl.rows);
    const scoped = ctx(); scoped.mandatoryFilters = [{ id: 'dept', field: { table: 'sales_orders', column: 'department_id' }, op: 'in', values: [1] }];
    assert.equal((await queryVisual(scoped, visual, [])).main.rows.reduce((n, row) => n + Number(row[1]), 0), 991);
  } finally { await app.close(); store.close(); acl.close(); await driver.close(); clearQueryCache(); if (previous === undefined) delete process.env.CC_EXTERNAL_SQLITE_DIR; else process.env.CC_EXTERNAL_SQLITE_DIR = previous; rmSync(root, { recursive: true, force: true }); }
});

test('trend React renderer preserves number formats, safe text, accessible SVG and missing latest status', async () => {
  const { readFileSync } = await import('node:fs');
  const { transformWithOxc } = await import('vite');
  const vm = await import('node:vm');
  const jsx = await import('react/jsx-runtime');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const format = await import('../../web/src/visuals/format.ts');
  const { defaultFormat } = await import('../../web/src/visuals/defaults.ts');
  const { themeOf } = await import('../../web/src/visuals/theme.ts');
  const source = await transformWithOxc(readFileSync(new URL('../../web/src/visuals/TrendKpi.tsx', import.meta.url), 'utf8'), 'TrendKpi.tsx', { jsx: { runtime: 'automatic' } });
  const compiled = source.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g, (_all, bindings, name) => `const {${bindings.replace(/\bas\b/g, ':')}} = require(${JSON.stringify(name)});`).replace('export function TrendKpi', 'function TrendKpi') + '\nexports.TrendKpi = TrendKpi;';
  const exports: any = {};
  vm.runInNewContext(compiled, { exports, require: (name: string) => name === 'react/jsx-runtime' ? jsx : name === './format.ts' ? format : { trendSummary } });
  const data = { main: { fields: [{}, { label: '<script>alert(1)</script>', format: { decimals: 2, prefix: '$', unit: 'none' } }], rows: [['2026-01', -4], ['2026-02', -2]], truncated: false } };
  const render = () => renderToStaticMarkup(jsx.jsx(exports.TrendKpi, { data, fmt: defaultFormat('trendKpi'), theme: themeOf(undefined) }));
  const html = render(); assert.match(html, /role="img"/); assert.match(html, /aria-label=/); assert.match(html, /\$-2\.00/); assert.match(html, /50\.0%/); assert.ok(!html.includes('<script>'));
  (data.main.rows as unknown[][]).push(['2026-03', null]);
  assert.match(render(), /最新期间无有效数值，不计算变化/);
});
