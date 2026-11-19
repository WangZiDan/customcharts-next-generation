import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { setTimeout as delay } from 'node:timers/promises';
import { test } from 'node:test';
import { fixtureStartup } from '../../scripts/ui-tests/fixture-health.ts';

const secret = 'private-test-marker-not-to-be-logged';

test('owned loopback HTTP: alive 200 does not satisfy readiness 503; bodies and arbitrary causes never enter diagnostics', async () => {
  let ready = false;
  const calls: string[] = [];
  const server = createServer((req, res) => {
    calls.push(req.url!);
    res.writeHead(req.url === '/api/health/live' || ready ? 200 : 503, {'x-private-test':secret});
    res.end(secret);
  });
  const health = fixtureStartup();
  try {
    server.listen(0, '127.0.0.1'); await once(server, 'listening');
    const address = server.address(); assert.ok(address && typeof address !== 'string');
    assert.equal(await health.sample(address.port), 503);
    let message = '';
    for (let i = 0; i < 100; i++) {
      message = health.failure('readiness', true, {message:secret, code:secret}).message;
      if (message.includes('live=200')) break;
      await delay(5);
    }
    assert.match(message, /built-entry=yes; child=not-started; live=200; ready=503; error=other-error/);
    assert.ok(!message.includes(secret));
    ready = true;
    assert.equal(await health.sample(address.port), 200);
    assert.deepEqual(calls, ['/api/health/ready','/api/health/live','/api/health/ready']);
  } finally {
    health.close();
    if (server.listening) {
      const closed = once(server, 'close'); server.close(); server.closeAllConnections(); await closed;
    }
  }
});

test('success needs only ready; a pending liveness check never delays a later success or survives cleanup', async () => {
  const direct: string[] = [];
  const healthy = fixtureStartup(async (_port, endpoint) => {direct.push(endpoint);return 200;});
  try { assert.equal(await healthy.sample(1), 200); assert.deepEqual(direct, ['ready']); }
  finally { healthy.close(); }
  let count = 0, liveness = 0, aborted = false;
  const laggy = fixtureStartup(async (_port, endpoint, signal) => {
    if (endpoint === 'ready') return ++count === 3 ? 200 : 'connection-refused';
    liveness++;
    return new Promise(resolve => signal.addEventListener('abort', () => {aborted = true;resolve('aborted');}, {once:true}));
  });
  try {
    assert.equal(await laggy.sample(1), 0);
    assert.equal(await laggy.sample(1), 0); // exactly one diagnostic in flight
    assert.match(laggy.failure('readiness', true, null).message, /live=pending; ready=connection-refused/);
    assert.equal(await laggy.sample(1), 200);
    assert.equal(liveness, 1);
  } finally { laggy.close(); }
  assert.equal(aborted, true);
});

test('actual request times out at one second; error kinds do not collapse into an HTTP status', async () => {
  const server = createServer((req, res) => {
    if (req.url === '/api/health/live') res.end();
    // Deliberately do not send response headers for /ready.
  });
  const health = fixtureStartup();
  try {
    server.listen(0,'127.0.0.1'); await once(server,'listening');
    const address=server.address();assert.ok(address && typeof address!=='string');
    assert.equal(await health.sample(address.port), 0);
    assert.match(health.failure('readiness',true,new Error(secret)).message, /ready=timeout/);
  } finally {
    health.close();
    if (server.listening) {
      const closed=once(server,'close');server.close();server.closeAllConnections();await closed;
    }
  }
});

test('missing build, local port permission and arbitrary error text expose only fixed startup categories', () => {
  const health = fixtureStartup();
  try {
    const missing = health.failure('build',false,{code:'ENOENT',message:secret}).message;
    assert.match(missing,/stage=build; built-entry=no; child=not-started; live=not-probed; ready=not-probed; error=not-found/);
    assert.match(missing,/Run npm run build first/);assert.ok(!missing.includes(secret));
    for (const [code, kind] of [['EPERM','permission-denied'],['ECONNREFUSED','connection-refused'],['ETIMEDOUT','timeout'],['ENETUNREACH','unreachable'],['ECONNRESET','connection-closed'],[secret,'other-error']]) {
      const message=health.failure('reserve-port',true,{code,message:secret,stack:secret}).message;
      assert.ok(message.includes('error='+kind+'.'));assert.ok(!message.includes(secret));
    }
    assert.match(health.failure('seed',true,{code:'FIXTURE_SEED_EXIT',exitCode:7,command:secret}).message,/error=seed-exit:7\./);
    assert.match(health.failure('seed',true,{code:'FIXTURE_SEED_EXIT',exitCode:secret}).message,/error=seed-exit:unknown\./);
  } finally {health.close();}
});

test('a missing child executable and a child exit stop polling without exposing command, stderr, or paths', async () => {
  const shouldNotProbe = () => { throw new Error('unexpected health request'); };
  const missing = fixtureStartup(shouldNotProbe);
  try {
    const child = spawn(process.execPath+'-nonexistent-owned-fixture',[],{stdio:'ignore'});
    missing.observe(child); await once(child,'error');
    await assert.rejects(() => missing.sample(1), /Fixture process stopped/);
    assert.match(missing.failure('readiness',true,null).message,/child=spawn-error:not-found; live=not-probed; ready=not-probed/);
  } finally {missing.close();}
  const exited = fixtureStartup(shouldNotProbe);
  try {
    const child = spawn(process.execPath,['-e',`process.stderr.write(${JSON.stringify(secret)});process.exit(9)`],{stdio:'ignore'});
    exited.observe(child);
    const done = once(child,'exit'); await once(child,'spawn');
    assert.match(exited.failure('readiness',true,null).message,/child=running/);
    await done; await assert.rejects(() => exited.sample(1),/Fixture process stopped/);
    const message=exited.failure('readiness',true,null).message;
    assert.match(message,/child=exit:9/);assert.ok(!message.includes(secret));assert.ok(!message.includes(process.execPath));
  } finally {exited.close();}
});
