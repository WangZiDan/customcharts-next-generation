import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { newToken, sha256 } from '../src/crypto.ts';
import type { Driver } from '../src/db/drivers.ts';
import { HttpError, registerRoutes } from '../src/routes.ts';
import { SqliteStore } from '../src/store.ts';

describe('字段统计接口', () => {
  const app = Fastify(); const store = new SqliteStore(':memory:');
  let queries = 0; let metadata = 0; let lastSql = '';
  const editor = newToken(); const viewer = newToken();
  before(async () => {
    await app.register(cookie);
    app.setErrorHandler((e, _req, reply) => reply.status(e instanceof HttpError ? e.status : 500).send({ error: e instanceof Error ? e.message : 'error' }));
    for (const [role, token] of [['editor', editor], ['viewer', viewer]] as const) {
      const u = store.createUser({ username: role, displayName: role, role, passwordHash: '' });
      store.createSession(sha256(token), u.id, new Date(Date.now() + 60_000).toISOString());
    }
    store.saveDataSource({ id: 'd', name: 'fake', kind: 'mssql', mode: 'env', envVar: 'CC_FIXTURE_A', secretEnc: null, createdAt: 'before', updatedAt: 'before' });
    registerRoutes(app, { store, driverFor: async (ds): Promise<Driver> => ({
      kind: 'mssql', close: async () => {}, serverVersion: async () => 'fixture', listForeignKeys: async () => [],
      listTables: async () => { metadata++; return Array.from({ length: 6 }, (_, i) => ({ schema: 's', name: `t${i}`, kind: 'table' as const, estRows: 1 })); },
      listColumns: async (tables) => Object.fromEntries(tables.map((t) => [`${t.schema}.${t.name}`, [
        { name: 'value', dbType: 'int', dataType: 'number', nullable: true },
        { name: 'credential_value', dbType: 'varchar', dataType: 'string', nullable: true, comment: '普通字段；内容是密码' },
      ]])),
      query: async (sql) => { queries++; lastSql = sql; return { columns: ['value'], rows: [[ds.envVar === 'CC_FIXTURE_B' ? 2 : 1]] }; },
    }) });
    await app.ready();
  });
  after(async () => { await app.close(); store.close(); });
  const request = (columns: string[], token = editor) => app.inject({ method: 'POST', url: '/api/datasources/d/profile', cookies: { cc_session: token }, payload: { schema: 's', name: 't0', columns } });
  it('敏感字段不进入SELECT，全敏感请求不取样，限制1000行', async () => {
    const sensitive = await request(['credential_value']);
    assert.equal(sensitive.statusCode, 200); assert.equal(sensitive.json().columns.credential_value.sensitive, true); assert.equal(queries, 0);
    const res = await request(['value', 'credential_value']);
    assert.equal(res.statusCode, 200); assert.match(lastSql, /TOP \(1000\)/); assert.doesNotMatch(lastSql, /credential_value/);
    assert.equal(res.json().sampled, 1);
  });
  it('命中缓存时仍拒绝未登录者和查看者', async () => {
    const q = queries;
    assert.equal((await request(['value', 'credential_value'])).statusCode, 200); assert.equal(queries, q);
    assert.equal((await request(['value', 'credential_value'], viewer)).statusCode, 403);
    assert.equal((await app.inject({ method: 'POST', url: '/api/datasources/d/profile', payload: { schema: 's', name: 't0' } })).statusCode, 401);
  });
  it('更新同一数据源后立即重新取元数据和样本', async () => {
    const headers = { cookie: `cc_session=${editor}` };
    await app.inject({ method: 'GET', url: '/api/datasources/d/common-columns', headers });
    const q = queries; const m = metadata;
    const update = await app.inject({ method: 'PUT', url: '/api/datasources/d', headers, payload: { name: 'changed', kind: 'mssql', mode: 'env', envVar: 'CC_FIXTURE_B' } });
    assert.equal(update.statusCode, 200);
    const res = await request(['value', 'credential_value']);
    assert.equal(res.json().columns.value.min, 2); assert.equal(queries, q + 1);
    await app.inject({ method: 'GET', url: '/api/datasources/d/common-columns', headers });
    assert.equal(metadata, m + 1);
  });
});
