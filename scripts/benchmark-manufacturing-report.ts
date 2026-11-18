/** Owns a disposable synthetic installation. No endpoint/data arguments are accepted. */
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir, cpus, totalmem, release } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { createServer } from 'node:net';
import { DatabaseSync } from 'node:sqlite';
import { setTimeout as delay } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
import type { PublishedReport, QueryRequest, VisualData } from '../shared/types.ts';
import { distribution, summarize, type Outcome } from './benchmark-manufacturing-stats.ts';

assert.equal(process.argv.length, 2, 'No arguments: benchmark creates its own loopback synthetic fixture; arbitrary ports/data are forbidden.');
const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const fixture = mkdtempSync(join(tmpdir(), 'customcharts-benchmark-'));
const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith('CC_') && !k.startsWith('CUSTOMCHARTS_') && !['NODE_OPTIONS', 'NODE_ENV'].includes(k)));
const reservation = createServer();
let child: ReturnType<typeof spawn> | undefined;
let exited: Promise<unknown> | undefined;
const timeoutMs = 25_000;
const rounds = 100;
try {
  const seed = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', 'scripts/seed-manufacturing-review.ts', fixture], { cwd: root, env, encoding: 'utf8', timeout: 120_000 });
  assert.equal(seed.status, 0, 'Synthetic seeding/self-check failed');
  assert.equal(readFileSync(join(fixture, '.fixture-owner'), 'utf8'), 'CustomCharts synthetic manufacturing acceptance fixture v1\n');
  const oracle = new DatabaseSync(join(fixture, 'external', 'manufacturing-v2.sqlite'), { readOnly: true });
  const controls = {
    salesYuan: Number(oracle.prepare('SELECT SUM(net_cents) / 100.0 AS total FROM sales_order_items').get()!.total),
    orders: Number(oracle.prepare('SELECT COUNT(*) AS total FROM sales_orders').get()!.total),
    units: Number(oracle.prepare('SELECT SUM(quantity) AS total FROM sales_order_items').get()!.total),
  };
  oracle.close();
  await new Promise<void>((res, rej) => { reservation.once('error', rej); reservation.listen(0, '127.0.0.1', res); });
  const address = reservation.address();
  assert.ok(address && typeof address !== 'string');
  const port = address.port;
  await new Promise<void>((res, rej) => reservation.close(e => e ? rej(e) : res()));
  child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/src/index.ts'], {
    cwd: root, env: { ...env, CC_DATA_DIR: join(fixture, 'data'), CC_EXTERNAL_SQLITE_DIR: join(fixture, 'external'), CC_HOST: '127.0.0.1', CC_PORT: String(port), CC_LOG_LEVEL: 'silent' }, stdio: ['ignore', 'pipe', 'pipe'],
  });
  let started = false;
  let serverOutput = '';
  child.stdout!.on('data', b => { serverOutput += String(b); started = serverOutput.includes(`http://localhost:${port}`); });
  child.stderr!.on('data', () => {});
  exited = new Promise(res => { child!.once('exit', res); child!.once('error', res); });
  for (let i = 0; i < 200 && !started; i++) {
    assert.equal(child.exitCode, null, 'Owned server exited before listening');
    await delay(50);
  }
  assert.ok(started && child.exitCode === null, 'Owned server did not confirm listening; no requests sent');
  const base = `http://127.0.0.1:${port}`;
  const request = (path: string, init?: RequestInit) => fetch(base + path, { ...init, redirect: 'error', signal: AbortSignal.timeout(timeoutMs) });
  const login = await request('/api/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ username: 'manufacturing_viewer', password: JSON.parse(readFileSync(join(fixture,'fixture-credentials.json'),'utf8')).manufacturing_viewer }) });
  assert.equal(login.status, 200);
  const cookie = login.headers.get('set-cookie')?.split(';')[0];
  assert.ok(cookie);
  await login.arrayBuffer();
  const headers = { cookie, 'content-type': 'application/json' };
  const reportId = 'r_manufacturing_review';
  const publication = await request(`/api/reports/${reportId}/published`, { headers });
  assert.equal(publication.status, 200);
  const data = await publication.json() as PublishedReport;
  assert.equal(data.name, '制造企业经营分析 · 合成验收');
  const page = data.doc.pages.find(p => p.id === 'sales')!;
  const ids = page.visuals.filter(v => v.type !== 'text').map(v => v.id);
  assert.equal(ids.length, 8);
  const oneLoad = async () => {
    const start = performance.now();
    const requests = await Promise.all(ids.map(async visualId => {
      const begin = performance.now();
      let status: number | undefined;
      try {
        const body: QueryRequest = { reportId, pageId: page.id, visualId, mode: 'published', extra: [] };
        const res = await request('/api/query', { method: 'POST', headers, body: JSON.stringify(body) });
        status = res.status;
        if (status !== 200) {
          const text = await res.text();
          let code = '';
          try { code = String((JSON.parse(text) as { code?: string }).code ?? ''); } catch { /* Keep the HTTP status even for a non-JSON response. */ }
          return { visualId, ms: performance.now() - begin, kind: code === 'timeout' ? 'timeout' : 'status', status, detail: code || `HTTP ${status}` } as const;
        }
        const result = await res.json() as VisualData;
        // Validate each 200 independently, even when another visual in this load fails.
        assert.ok(result.main.rows.length > 0, `${visualId}: empty result`);
        assert.equal(result.main.rows.some(row => row.length === 0), false);
        if (visualId === 'sales_amount') assert.ok(Math.abs(Number(result.main.rows[0]?.[0]) - controls.salesYuan) < .01, 'sales control total');
        if (visualId === 'sales_orders') assert.equal(Number(result.main.rows[0]?.[0]), controls.orders, 'orders control total');
        if (visualId === 'sales_units') assert.equal(Number(result.main.rows[0]?.[0]), controls.units, 'units control total');
        return { visualId, ms: performance.now() - begin, kind: 'ok', status } as const;
      } catch (error) {
        const e = error as Error;
        const kind: Outcome['kind'] = e.name === 'TimeoutError' ? 'timeout' : status === 200 ? 'validation' : 'other';
        return { visualId, ms: performance.now() - begin, kind, status, detail: e.message };
      }
    }));
    return { ms: performance.now() - start, ok: requests.every(r => r.kind === 'ok'), requests };
  };
  const first = await oneLoad();
  const scenarios = [];
  for (const concurrency of [1, 2, 4, 16]) {
    const start = performance.now();
    const loads: Awaited<ReturnType<typeof oneLoad>>[] = [];
    for (let r = 0; r < rounds; r++) loads.push(...await Promise.all(Array.from({ length: concurrency }, oneLoad)));
    const elapsedMs = performance.now() - start;
    scenarios.push({ concurrency, rounds, loads: loads.length, successfulLoads: loads.filter(l => l.ok).length,
      loadsPerSecond: loads.length * 1000 / elapsedMs, successfulLoadsPerSecond: loads.filter(l => l.ok).length * 1000 / elapsedMs,
      loadLatencyMs: distribution(loads.map(l => l.ms)), successfulLoadLatencyMs: distribution(loads.filter(l => l.ok).map(l => l.ms)),
      requests: summarize(loads.flatMap(l => l.requests), elapsedMs), rawLoads: loads });
  }
  const output = { measuredAt: new Date().toISOString(), environment: { node: process.version, platform: process.platform, arch: process.arch, kernel: release(), cpu: cpus()[0]?.model, logicalCpus: cpus().length, totalMemoryBytes: totalmem(), commit: spawnSync('git', ['rev-parse', 'HEAD'], { cwd: root, encoding: 'utf8' }).stdout.trim() },
    controls, parameters: { rounds, concurrency: [1, 2, 4, 16], queriesPerLoad: ids.length, timeoutMs, seed: 'manufacturing v2, default fixture', workload: 'published sales page, all departments, shared viewer session, eight concurrent queries per load', scheduling: 'closed waves; wait for every load before next wave; no retries', latency: 'client fetch through body decode and validation; nearest-rank percentiles', isolation: 'owned temporary SQLite and child Fastify process on 127.0.0.1; inherited CC_/CUSTOMCHARTS_/NODE_OPTIONS removed' },
    firstLoad: { label: 'first query batch in fresh server process, after seed self-check in separate process and login/publication; OS cache not controlled', ...first }, scenarios };
  console.log(JSON.stringify(output, null, 2));
  if ([...first.requests, ...scenarios.flatMap(s => s.rawLoads.flatMap(l => l.requests))].some(r => r.kind === 'validation' || r.kind === 'other')) process.exitCode = 1;
} finally {
  if (child) { child.kill('SIGTERM'); const force = setTimeout(() => child!.kill('SIGKILL'), 5000); await exited; clearTimeout(force); }
  if (reservation.listening) await new Promise<void>(res => reservation.close(() => res()));
  rmSync(fixture, { recursive: true, force: true });
}
