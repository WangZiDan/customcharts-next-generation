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
import { progressSummary } from '../../web/src/visuals/progress.ts';
const visual: Visual = { id: 'progress', type: 'progressCard', x: 0, y: 0, w: 360, h: 240, z: 0, filters: [], format: {}, wells: {
 values: [{ id: 'actual', kind: 'column', field: { table: 'production_orders', column: 'completed_quantity' }, agg: 'sum' }],
 target: [{ id: 'target', kind: 'column', field: { table: 'production_orders', column: 'planned_quantity' }, agg: 'sum' }],
} };
const access: EffectiveAccess = { actions: ['view', 'design'], pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [], managed: true };
test('progress finite, null, zero, negative, overflow and unclamped ratio semantics', () => {
 assert.equal(progressSummary(120,100).percent,120); assert.equal(progressSummary(120,100).bar,100);
 assert.equal(progressSummary(-20,100).percent,-20); assert.equal(progressSummary(-20,100).bar,0);
 for (const target of [0,-1,null,Infinity,'100']) assert.equal(progressSummary(20,target).percent,null);
 assert.equal(progressSummary(null,100).actual,null); assert.equal(progressSummary(0,100).percent,0);
 assert.equal(progressSummary(1e308,1e-308).percent,null); assert.equal(progressSummary(1e308,-1e308).delta,null);
 assert.equal(progressSummary(80,100).delta,-20);
});
test('progress real aggregate, saved reopen, scoped publication, filters and ACL', async () => {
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
    const control = await driver.query("SELECT SUM(completed_quantity),SUM(planned_quantity) FROM production_orders");
    assert.deepEqual(actual.main.rows, control.rows);
    for (const item of Object.values(visual.wells).flat()) {
      const denied = { ...access, deniedFields: [item.field!] };
      assert.equal(scopedVisual(visual, model, denied), null);
      await assert.rejects(queryVisual(ctx(scopedModel(model, denied)), visual, []), /目标进度卡/);
    }
    const missing = structuredClone(visual); missing.wells.target = [];
    await assert.rejects(queryVisual(ctx(), missing, []), /目标进度卡/);
    const extra = structuredClone(visual); extra.wells.values!.push(extra.wells.values![0]!);
    await assert.rejects(queryVisual(ctx(), extra, []), /目标进度卡/);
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
    const query = (mode = 'published') => request('POST', '/api/query', { reportId: 'r', pageId: 'p', visualId: 'progress', mode, visual: { ...visual, wells: {} }, model: { tables: [] } });
    const result = await query(); assert.equal(result.statusCode, 200, result.body); assert.deepEqual(result.json().main.rows, actual.main.rows);
    for (const item of Object.values(visual.wells).flat()) { setGrant([item.field!]); const denied = await query(); assert.equal(denied.statusCode, 404, denied.body); assert.equal(denied.json().main, undefined); }
    setGrant(); const invalidDraft = await query('draft'); assert.equal(invalidDraft.statusCode, 400, invalidDraft.body);
    const draft = await request('POST', '/api/query', { reportId: 'r', pageId: 'p', visualId: 'progress', mode: 'draft', visual, model });
    assert.equal(draft.statusCode, 200, draft.body);
    const departmentFilter = { id: 'dept', field: { table: 'production_orders', column: 'department_id' }, op: 'in' as const, values: [4] };
    const filtered = await request('POST', '/api/query', { reportId: 'r', pageId: 'p', visualId: 'progress', mode: 'published', extra: [departmentFilter] });
    const filteredControl = await driver.query("SELECT SUM(completed_quantity),SUM(planned_quantity) FROM production_orders WHERE department_id=4");
    assert.equal(filtered.statusCode,200,filtered.body); assert.deepEqual(filtered.json().main.rows,filteredControl.rows);
    acl.savePolicy({ reportId: 'r', revision: acl.policy('r')!.revision, enabled: true, grants: [{ ...grant, actions: [...grant.actions], filters: [departmentFilter] }] });
    assert.deepEqual((await query()).json().main.rows,filteredControl.rows);
  } finally { await app.close(); store.close(); acl.close(); await driver.close(); clearQueryCache(); if (previous === undefined) delete process.env.CC_EXTERNAL_SQLITE_DIR; else process.env.CC_EXTERNAL_SQLITE_DIR = previous; rmSync(root, { recursive: true, force: true }); }
});

test('progress actual React renderer escapes labels, formats two measures and exposes bounded accessible progress', async () => {
  const { readFileSync } = await import('node:fs'), vm = await import('node:vm');
  const { transformWithOxc } = await import('vite'), jsx = await import('react/jsx-runtime');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const format = await import('../../web/src/visuals/format.ts');
  const { defaultFormat } = await import('../../web/src/visuals/defaults.ts');
  const { themeOf } = await import('../../web/src/visuals/theme.ts');
  const source = await transformWithOxc(readFileSync(new URL('../../web/src/visuals/ProgressCard.tsx', import.meta.url), 'utf8'), 'ProgressCard.tsx', { jsx: { runtime: 'automatic' } });
  const compiled = source.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g, (_all, bindings, name) => `const {${bindings.replace(/\bas\b/g, ':')}} = require(${JSON.stringify(name)});`).replace('export function ProgressCard', 'function ProgressCard') + '\nexports.ProgressCard = ProgressCard;';
  const exports: any = {};
  vm.runInNewContext(compiled, { exports, require: (name: string) => name === 'react/jsx-runtime' ? jsx : name === './format.ts' ? format : { progressSummary } });
  const data = { main: { fields: [{ label: '<script>bad</script>', format: { decimals: 2, prefix: '$', unit: 'none' } }, { label: '目标', format: { decimals: 1, prefix: '$', unit: 'none' } }], rows: [[120,100]], truncated: false } };
  const render = () => renderToStaticMarkup(jsx.jsx(exports.ProgressCard, { data, fmt: defaultFormat('progressCard'), theme: themeOf(undefined) }));
  const html = render(); assert.match(html,/role="progressbar"/); assert.match(html,/aria-valuenow="100"/); assert.match(html,/120.0%/); assert.match(html,/\$120.00/); assert.match(html,/\$100.0/); assert.ok(!html.includes('<script>'));
  data.main.rows = [[0,0]]; assert.match(render(),/目标为零/); assert.ok(!render().includes('role="progressbar"'));
  data.main.rows = [[-20,100]]; assert.match(render(),/aria-valuenow="0"/); assert.match(render(),/-20.0%/);
});
