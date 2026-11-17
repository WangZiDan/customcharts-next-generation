// Synthetic response-boundary regression tests only; no external database or provider.
import assert from 'node:assert/strict';
import { test, type TestContext } from 'node:test';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { AccessStore } from '../src/access.ts';
import { SqliteStore, type StoredReport } from '../src/store.ts';
import { TextileStore } from '../src/textile/store.ts';
import { HttpError, registerRoutes } from '../src/routes.ts';
import { newToken, sha256 } from '../src/crypto.ts';
import type { Driver } from '../src/db/drivers.ts';
import type { BoardGrant } from '../../shared/access.ts';

async function fixture(t: TestContext, admin = false) {
  const app = Fastify(), store = new SqliteStore(':memory:'), access = new AccessStore(':memory:'), textileStore = new TextileStore(':memory:');
  const token = newToken();
  const user = store.createUser({ username: 'synthetic', displayName: 'Synthetic only', role: admin ? 'editor' : 'viewer', passwordHash: '' });
  store.createSession(sha256(token), user.id, new Date(Date.now() + 60000).toISOString());
  const dsId = `synthetic_${newToken()}`;
  store.saveDataSource({ id: dsId, name: 'Fake driver only', kind: 'postgres', mode: 'fields', host: 'not-used', secretEnc: null, createdAt: '', updatedAt: '' });
  const report: StoredReport = {
    id: 'r', name: 'Synthetic report', datasourceId: dsId, rev: 1, updatedAt: '', createdBy: user.id,
    published: null, publishedRev: 1, publishedAt: '2026-01-01', visibility: 'users', viewerIds: [], allowExport: false,
    model: { tables: [{ id: 'sample', schema: 'public', name: 'sample', kind: 'table', x: 0, y: 0, columns: [
      { name: 'amount', label: '数量', dataType: 'number', dbType: 'int', nullable: false },
    ] }], relationships: [], measures: [] },
    doc: { pages: [{ id: 'p', name: 'P', width: 1000, height: 700, filters: [], visuals: [{
      id: 'v', type: 'card', x: 0, y: 0, w: 120, h: 100, z: 0, filters: [], format: {},
      wells: { values: [{ id: 'a', kind: 'column', field: { table: 'sample', column: 'amount' }, agg: 'sum' }] },
    }] }], filters: [], theme: { mode: 'light', palette: 'default' } },
  };
  report.published = structuredClone({ datasourceId: dsId, name: report.name, model: report.model, doc: report.doc });
  store.saveReport(report);
  const grant: BoardGrant = { id: 'g', subject: 'user', subjectId: user.id, actions: ['view', 'design', 'export'], pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [] };
  const setGrant = (patch: Partial<BoardGrant> = {}) => access.savePolicy({ reportId: report.id, revision: access.policy(report.id)?.revision ?? 0, enabled: true, grants: [{ ...grant, ...patch }] });
  setGrant();
  let finishQuery = async () => {};
  let calls = 0;
  const driver: Driver = {
    kind: 'postgres', query: async () => { calls++; await finishQuery(); return { rows: [[7]], columns: ['m0'] }; },
    listTables: async () => [], listColumns: async () => ({}), listForeignKeys: async () => [],
    serverVersion: async () => 'synthetic', close: async () => {},
  };
  await app.register(cookie);
  app.setErrorHandler((e, _req, reply) => reply.status(e instanceof HttpError ? e.status : 500).send({ error: e instanceof Error ? e.message : 'error' }));
  registerRoutes(app, { store, accessStore: access, textileStore, driverFor: async () => driver });
  await app.ready();
  t.after(async () => { await app.close(); access.close(); textileStore.close(); store.close(); });
  const request = (mode = 'published', exportRows = false) => app.inject({ method: 'POST', url: '/api/query', cookies: { cc_session: token }, payload: { reportId: 'r', pageId: 'p', visualId: 'v', mode, exportRows } });
  const analysis = () => app.inject({ method: 'POST', url: '/api/reports/r/analysis', cookies: { cc_session: token }, payload: { prompt: '统计数量', pageId: 'p' } });
  const changeReport = (change: (r: StoredReport) => void) => { const current = store.getReport('r')!; change(current); store.saveReport(current); };
  return { store, access, user, token, setGrant, request, analysis, changeReport, calls: () => calls, onFinish: (fn: () => void) => { finishQuery = async () => { fn(); }; } };
}

function denied(response: { statusCode: number; json(): any }, status = 409) {
  assert.equal(response.statusCode, status);
  const body = response.json();
  assert.equal(typeof body.error, 'string');
  for (const key of ['main', 'rows', 'sql', 'report', 'plan']) assert.equal(key in body, false);
}

test('unchanged published, draft and export queries return their normal data', async t => {
  const f = await fixture(t);
  for (const [mode, exported] of [['published', false], ['draft', false], ['published', true]] as const) {
    const r = await f.request(mode, exported);
    assert.equal(r.statusCode, 200, r.body);
    assert.deepEqual(r.json().main.rows, [[7]]);
  }
});

test('unchanged analysis also works with mandatory saved filters', async t => {
  const f = await fixture(t);
  f.changeReport(r => { r.doc.filters = [{ id: 'fixed', field: { table: 'sample', column: 'amount' }, op: 'gt', values: [0] }]; r.rev++; });
  const r = await f.analysis();
  assert.equal(r.statusCode, 200, r.body);
  assert.equal(r.json().plan.status, 'ready');
  assert.ok(r.json().report);
});

for (const kind of ['logout', 'disabled', 'expired'] as const) test(`response requires a current session/account: ${kind}`, async t => {
  const f = await fixture(t);
  f.onFinish(() => {
    if (kind === 'disabled') f.store.updateUser(f.user.id, { disabled: true });
    else {
      f.store.deleteSession(sha256(f.token));
      if (kind === 'expired') f.store.createSession(sha256(f.token), f.user.id, '2000-01-01');
    }
  });
  denied(await f.request(), 401);
  assert.equal(f.calls(), 1);
});

for (const kind of ['view', 'export', 'rows', 'group'] as const) test(`changed effective authorization rejects an old result: ${kind}`, async t => {
  const f = await fixture(t);
  if (kind === 'group') {
    f.access.saveGroup({ id: 'team', name: 'Synthetic team', userIds: [f.user.id], homeReportId: null });
    f.setGrant({ subject: 'group', subjectId: 'team' });
  }
  f.onFinish(() => {
    if (kind === 'group') f.access.saveGroup({ id: 'team', name: 'Synthetic team', userIds: [], homeReportId: null });
    else if (kind === 'rows') f.setGrant({ filters: [{ id: 'scope', field: { table: 'sample', column: 'amount' }, op: 'gt', values: [5] }] });
    else f.setGrant({ actions: kind === 'export' ? ['view', 'design'] : [] });
  });
  denied(await f.request('published', kind === 'export'));
});

test('changed administrator role does not return old administrator SQL', async t => {
  const f = await fixture(t, true);
  f.onFinish(() => f.store.updateUser(f.user.id, { role: 'viewer' }));
  denied(await f.request());
});

for (const kind of ['unpublish', 'republish', 'source'] as const) test(`changed publication selection rejects an old result: ${kind}`, async t => {
  const f = await fixture(t);
  f.onFinish(() => f.changeReport(r => {
    if (kind === 'unpublish') { r.published = null; r.publishedAt = null; r.publishedRev = null; }
    else if (kind === 'republish') { r.publishedAt = '2026-01-02'; r.publishedRev = 2; }
    else r.published!.datasourceId = 'another-source';
  }));
  denied(await f.request());
});

test('unpublished draft edits do not interrupt the unchanged published version', async t => {
  const f = await fixture(t);
  f.onFinish(() => f.changeReport(r => { r.rev++; r.name = 'New draft name'; r.datasourceId = 'new-draft-source'; }));
  const r = await f.request();
  assert.equal(r.statusCode, 200, r.body);
  assert.deepEqual(r.json().main.rows, [[7]]);
});

for (const analysis of [false, true]) test(`${analysis ? 'analysis' : 'draft query'} rejects changed draft revision`, async t => {
  const f = await fixture(t);
  f.onFinish(() => f.changeReport(r => { r.rev++; }));
  denied(await (analysis ? f.analysis() : f.request('draft')));
});

test('analysis checks effective authorization again after query completion', async t => {
  const f = await fixture(t);
  f.onFinish(() => f.setGrant({ actions: ['view'] }));
  denied(await f.analysis());
});

// Publishing the same revision in the same clock tick changes no query content.
test('same-tick same-revision publication metadata refresh remains compatible', async t => {
  const f = await fixture(t);
  f.onFinish(() => f.changeReport(r => { r.published = structuredClone(r.published); r.published!.menu = { name: 'New menu label', order: 1, startPageId: 'p' }; }));
  const r = await f.request();
  assert.equal(r.statusCode, 200, r.body);
});

test('a failed query rechecks authorization before returning administrator detail', async t => {
  const f = await fixture(t, true);
  f.onFinish(() => { f.store.updateUser(f.user.id, { disabled: true }); throw new Error('synthetic driver detail'); });
  const r = await f.request();
  denied(r, 401);
  assert.equal(r.body.includes('synthetic driver detail'), false);
});
