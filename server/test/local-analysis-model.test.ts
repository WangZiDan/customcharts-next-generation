import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { planLocalAnalysis } from '../src/engine/local-analysis.ts';
import type { ModelDoc } from '../../shared/types.ts';
const model: ModelDoc = { tables: [{ id: 't', schema: 'confidential_schema', name: 'confidential_table', x: 0, y: 0, kind: 'table', columns: [
  { name: 'amount', label: '销售额', dataType: 'number', dbType: 'decimal', nullable: false },
  { name: 'region', label: '地区', dataType: 'string', dbType: 'text', nullable: false },
  { name: 'secret', hidden: true, dataType: 'string', dbType: 'text', nullable: false },
] }], relationships: [], measures: [] };
const original = '帮我比较各地区的销售额表现';
const mock = (fn: (url: string, init?: RequestInit) => Promise<Response>) => fn as typeof fetch;
describe('optional local model: disabled by default, no provider or data access', () => {
  it('makes no call when disabled or deterministic planning already works', async () => {
    const fetcher = mock(async () => { throw new Error('must not call'); });
    assert.notEqual((await planLocalAnalysis(original, model, { model: '', fetcher })).status, 'ready');
    assert.equal((await planLocalAnalysis('按地区统计销售额', model, { model: 'test-local', fetcher })).method, 'local-rules');
  });
  it('uses fixed loopback, no redirects, scoped names only and validates candidate', async () => {
    const fetcher = mock(async (url, init) => {
      assert.equal(url, 'http://127.0.0.1:11434/api/generate'); assert.equal(init?.redirect, 'error'); assert.ok(init?.signal);
      const body = JSON.parse(String(init?.body));
      assert.equal(body.stream, false); assert.equal(body.model, 'test-local');
      const input = JSON.parse(body.prompt); assert.equal(input.request, original);
      assert.ok(input.eligibleNames.includes('销售额')); assert.ok(!input.eligibleNames.includes('secret'));
      assert.equal(String(init?.body).includes('confidential_'), false);
      assert.equal(Object.keys(input).sort().join(','), 'eligibleNames,request');
      return Response.json({ response: JSON.stringify({ intent: '按地区统计销售额' }) });
    });
    const p = await planLocalAnalysis(original, model, { model: 'test-local', fetcher });
    assert.equal(p.status, 'ready'); assert.equal(p.method, 'local-model-assisted'); assert.match(p.assumptions[0]!, /模型理解/);
  });
  it('does not accept invented or unauthorized fields, unsupported filter semantics, or malformed output', async () => {
    for (const intent of ['按地区统计秘密收入', '销售额大于100', '统计不存在字段', '']) {
      const p = await planLocalAnalysis(original, model, { model: 'test-local', fetcher: mock(async () => Response.json({ response: JSON.stringify({ intent }) })) });
      assert.notEqual(p.status, 'ready'); assert.equal(p.method, 'local-rules');
    }
    const p = await planLocalAnalysis(original, model, { model: 'test-local', fetcher: mock(async () => new Response('not json')) });
    assert.equal(p.method, 'local-rules');
  });
  it('falls back on unavailable, oversized or failed local service without exposing response details', async () => {
    for (const fetcher of [mock(async () => new Response('private detail', { status: 503 })), mock(async () => new Response('x'.repeat(70000))), mock(async () => { throw new Error('private network detail'); })]) {
      const p = await planLocalAnalysis(original, model, { model: 'test-local', fetcher });
      assert.equal(p.method, 'local-rules'); assert.equal(JSON.stringify(p).includes('private'), false);
    }
  });
});
