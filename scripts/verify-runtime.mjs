import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createServer } from 'node:net';
import { spawn } from 'node:child_process';
import { setTimeout as delay } from 'node:timers/promises';

// The backend runs Node's native TypeScript; there is deliberately no fictitious JS build.
// Start the actual entry point and serve the actual frontend build using disposable storage.
const data = mkdtempSync(join(tmpdir(), 'customcharts-ci-runtime-'));
const reservation = createServer();
let child;
let exited;
try {
  await new Promise((resolve, reject) => {
    reservation.once('error', reject);
    reservation.listen(0, '127.0.0.1', resolve);
  });
  const port = reservation.address().port;
  await new Promise((resolve, reject) => reservation.close(error => error ? reject(error) : resolve()));
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('CC_')));
  child = spawn(process.execPath, ['--disable-warning=ExperimentalWarning', 'server/src/index.ts'], {
    env: { ...env, CC_HOST: '127.0.0.1', CC_PORT: String(port), CC_DATA_DIR: data, CC_LOG_LEVEL: 'silent' },
    stdio: 'ignore',
  });
  exited = new Promise(resolve => {
    child.once('exit', resolve);
    child.once('error', () => resolve(1));
  });
  const base = `http://127.0.0.1:${port}`;
  let ready = false;
  for (let attempt = 0; attempt < 100; attempt++) {
    if (child.exitCode !== null) throw new Error('Backend exited before readiness');
    try {
      const response = await fetch(`${base}/api/health/ready`, { signal: AbortSignal.timeout(1000) });
      if (response.ok && (await response.json()).status === 'ready') { ready = true; break; }
    } catch { /* Wait only for this owned local process. */ }
    await delay(100);
  }
  assert.ok(ready, 'Backend readiness timed out');
  assert.deepEqual(await (await fetch(`${base}/api/health/live`)).json(), { status: 'alive' });
  const page = await fetch(base);
  assert.equal(page.status, 200);
  assert.match(page.headers.get('content-type'), /text\/html/);
  const html = await page.text();
  const assets = [...html.matchAll(/(?:src|href)="(\/assets\/[^" ]+)"/g)].map(match => match[1]);
  assert.ok(assets.some(asset => asset.endsWith('.js')), 'Built JavaScript entry must be served');
  for (const asset of assets) assert.equal((await fetch(`${base}${asset}`)).status, 200, asset);
  assert.equal((await fetch(`${base}/api/ci-missing-route`)).status, 404);
  console.log('PASS: native TypeScript backend, SQLite readiness, built HTML/assets, API 404. Not browser UI or external DB certification.');
} finally {
  if (child) {
    child.kill('SIGTERM');
    const force = setTimeout(() => child.kill('SIGKILL'), 5000);
    await exited;
    clearTimeout(force);
  }
  if (reservation.listening) await new Promise(resolve => reservation.close(resolve));
  rmSync(data, { recursive: true, force: true });
}
