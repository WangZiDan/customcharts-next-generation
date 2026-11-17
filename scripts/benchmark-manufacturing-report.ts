/** Loopback-only benchmark of an already initialized synthetic acceptance installation. */
import assert from 'node:assert/strict';
import { performance } from 'node:perf_hooks';
import type { PublishedReport, QueryRequest, VisualData } from '../shared/types.ts';

const port = Number(process.argv[2] ?? 8799);
if (!Number.isSafeInteger(port) || port < 1024 || port > 65535) throw new Error('Pass the local synthetic fixture port (>=1024).');
const base = `http://127.0.0.1:${port}`;
const reportId = 'r_manufacturing_review';
const request = async (path: string, init?: RequestInit) => {
  const res = await fetch(base + path, { ...init, redirect: 'error', signal: AbortSignal.timeout(25_000) });
  assert.equal(res.status, 200, `fixture request failed: ${path}, HTTP ${res.status}`);
  return res;
};
await request('/api/health/ready');
const login = await request('/api/auth/login', {
  method: 'POST', headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username: 'manufacturing_viewer', password: 'SyntheticViewer2026!' }),
});
const cookie = login.headers.get('set-cookie')?.split(';')[0];
assert.ok(cookie && /^cc_session(?:_[a-z0-9]+)?=/.test(cookie), 'Missing fixture authentication');
const headers = { cookie, 'content-type': 'application/json' };
const data: PublishedReport = await (await request(`/api/reports/${reportId}/published`, { headers })).json() as PublishedReport;
assert.ok(data.name.includes('合成验收'), 'Refusing to benchmark any non-synthetic report');
const page = data.doc.pages.find(p => p.id === 'sales')!;
const ids = page.visuals.filter(v => v.type !== 'text').map(v=>v.id);
assert.equal(ids.length, 8);
const oneBatch = async () => {
  const start = performance.now();
  const out = await Promise.all(ids.map(async visualId => {
    const body: QueryRequest = { reportId, pageId: page.id, visualId, mode: 'published', extra: [] };
    return { id:visualId, result: await (await request('/api/query', { method: 'POST', headers, body: JSON.stringify(body) })).json() as VisualData };
  }));
  const centsAsYuan = Number(out.find(n=>n.id==='sales_amount')?.result.main.rows[0]?.[0]);
  assert.ok(Math.abs(centsAsYuan - 183830210) < 2, 'Synthetic sales control total mismatch');
  assert.ok(out.every(r=>r.result.main.rows.length > 0), 'A chart did not return synthetic data');
  return performance.now() - start;
};
const firstMs = await oneBatch();
const repeated: number[] = [];
for (let i=0;i<5;i++) repeated.push(await oneBatch());
repeated.sort((a,b)=>a-b);
console.log(JSON.stringify({
  queriesPerBatch:ids.length, repeats:repeated.length,
  firstBatchMs:+firstMs.toFixed(2), repeatedMedianMs:+repeated[2]!.toFixed(2),
  repeatedMaxMs:+repeated.at(-1)!.toFixed(2), isolation:'loopback synthetic fixture',
}));
