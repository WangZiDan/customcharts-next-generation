import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { AccessStore } from '../src/access.ts';
import { SqliteStore, type StoredReport } from '../src/store.ts';
import { TextileStore } from '../src/textile/store.ts';
import { createOrderDemo } from '../src/textile/order-demo.ts';
import { registerRoutes, HttpError } from '../src/routes.ts';
import { newToken, sha256 } from '../src/crypto.ts';
import type { BoardGrant } from '../../shared/access.ts';

describe('local analysis routes keep existing authorization boundary', () => {
  const app = Fastify(), store = new SqliteStore(':memory:'), access = new AccessStore(':memory:'), business = new TextileStore(':memory:');
  const admin = newToken(), designer = newToken(), viewer = newToken();
  let designerId = '';
  const board: StoredReport = {
    id: 'analysis-board', name: 'Synthetic analysis fixture', datasourceId: 'builtin_textile', rev: 1, updatedAt: new Date().toISOString(), createdBy: null,
    published: null, publishedRev: null, publishedAt: null, visibility: 'all', viewerIds: [], allowExport: false,
    model: { tables: [{ id: 'lines', name: 'lines', schema: 'textile', kind: 'table', x: 0, y: 0, columns: [
      { name: 'quantity', label: '数量', dataType: 'number', dbType: 'REAL', nullable: true },
      { name: 'color_name', label: '颜色名称', dataType: 'string', dbType: 'TEXT', nullable: true },
    ] }], relationships: [], measures: [] },
    doc: { pages: [{ id: 'p', name: 'P', width: 1000, height: 700, visuals: [], filters: [] }], filters: [], theme: { mode: 'light', palette: 'default' } },
  };
  const grant = (): BoardGrant => ({ id: 'g', subject: 'user', subjectId: designerId, actions: ['design'], pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [] });
  const setGrant = (patch: Partial<BoardGrant>) => access.savePolicy({ reportId: board.id, revision: access.policy(board.id)?.revision ?? 0, enabled: true, grants: [{ ...grant(), ...patch }] });
  const query = (token: string, prompt = '统计数量', pageId = 'p') => app.inject({ method: 'POST', url: `/api/reports/${board.id}/analysis`, cookies: { cc_session: token }, payload: { prompt, pageId } });
  before(async () => {
    await app.register(cookie);
    app.setErrorHandler((e, _req, reply) => reply.status(e instanceof HttpError ? e.status : 500).send({ error: e instanceof Error ? e.message : 'error' }));
    for (const [role, token] of [['editor', admin], ['viewer', designer], ['viewer', viewer]] as const) {
      const u = store.createUser({ username: token, displayName: 'Synthetic test only', role, passwordHash: '' });
      store.createSession(sha256(token), u.id, new Date(Date.now() + 300000).toISOString());
      if (token === designer) designerId = u.id;
    }
    createOrderDemo(business); store.saveReport(board); setGrant({});
    registerRoutes(app, { store, accessStore: access, textileStore: business }); await app.ready();
  });
  after(async () => { await app.close(); store.close(); access.close(); business.close(); });
  it('rejects logged-out and viewer-only requests', async () => {
    assert.equal((await query('')).statusCode, 401);
    assert.equal((await query(viewer)).statusCode, 403);
  });
  it('admin gets bounded local report, with no SQL or raw rows', async () => {
    const r = await query(admin); assert.equal(r.statusCode, 200, r.body);
    assert.equal(r.json().plan.status, 'ready'); assert.equal(r.json().report.method, 'local-rules');
    assert.equal(r.json().report.rowsAnalyzed, 1);
    assert.equal('sql' in r.json(), false); assert.equal('data' in r.json(), false);
    assert.equal('sql' in r.json().report, false);
  });
  it('allowed designers can plan, hidden fields are never offered', async () => {
    setGrant({}); const r = await query(designer); assert.equal(r.statusCode, 200, r.body); assert.equal(r.json().plan.status, 'ready');
    setGrant({ deniedFields: [{ table: 'lines', column: 'quantity' }] });
    const hidden = await query(designer); assert.equal(hidden.statusCode, 200, hidden.body); assert.equal(hidden.json().plan.status, 'clarify'); assert.equal(hidden.json().report, undefined);
  });
  it('page and component whitelists fail closed for free analysis', async () => {
    setGrant({ pageIds: ['another'] }); assert.equal((await query(designer)).statusCode, 403);
    setGrant({ visualIds: [] }); assert.equal((await query(designer)).statusCode, 403);
    setGrant({}); assert.equal((await query(designer, '统计数量', 'missing')).statusCode, 403);
  });
  it('keeps saved fixed filters mandatory and rejects denied fixed fields', async () => {
    setGrant({});
    board.doc.filters = [{ id: 'f', field: { table: 'lines', column: 'quantity' }, op: 'gt', values: [1e12] }]; store.saveReport(board);
    const empty = await query(admin); assert.equal(empty.statusCode, 200, empty.body);
    assert.ok(empty.json().report.metrics.length === 0 || empty.json().report.metrics.every((m: { max: number }) => m.max === 0));
    setGrant({ deniedFields: [{ table: 'lines', column: 'color_name' }] });
    board.doc.filters = [{ id: 'f', field: { table: 'lines', column: 'color_name' }, op: 'in', values: ['synthetic'] }]; store.saveReport(board);
    assert.equal((await query(designer)).statusCode, 403);
    board.doc.filters = [{ id: 'f', field: { table: 'missing', column: 'unknown' }, op: 'in', values: ['synthetic'] }]; store.saveReport(board);
    assert.equal((await query(admin)).statusCode, 400);
    board.doc.filters = []; store.saveReport(board);
  });
  it('mandatory row permissions cannot be ignored when the relation is missing', async () => {
    setGrant({ filters: [{ id: 'mandatory', field: { table: 'missing', column: 'unknown' }, op: 'in', values: ['synthetic'] }] });
    const r = await query(designer); assert.equal(r.statusCode, 400, r.body);
    setGrant({});
  });
  it('rechecks permissions after optional local model I/O', async () => {
    setGrant({});
    const oldModel = process.env.CC_LOCAL_ANALYSIS_MODEL;
    const oldFetch = globalThis.fetch;
    process.env.CC_LOCAL_ANALYSIS_MODEL = 'mock-only';
    globalThis.fetch = async () => {
      setGrant({ actions: ['view'] });
      return Response.json({ response: JSON.stringify({ intent: '统计数量' }) });
    };
    try {
      const r = await query(designer, '帮我看看数量表现');
      assert.equal(r.statusCode, 403, r.body);
    } finally {
      globalThis.fetch = oldFetch;
      if (oldModel === undefined) delete process.env.CC_LOCAL_ANALYSIS_MODEL;
      else process.env.CC_LOCAL_ANALYSIS_MODEL = oldModel;
      setGrant({});
    }
  });
  it('does not accept unspecified filters or requests as natural-language SQL', async () => {
    setGrant({}); const r = await query(admin, '数量大于100'); assert.equal(r.statusCode, 200); assert.equal(r.json().plan.status, 'unsupported');
    assert.equal((await query(admin, 'a'.repeat(501))).statusCode, 400);
  });
});
