import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { createConnectionTester } from '../../web/src/connection-test.ts';

function pending() {
  let resolve!: (value: { version: string }) => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<{ version: string }>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function setup() {
  let testing = false;
  let result: { ok: boolean; text: string } | null = null;
  let writes = 0;
  const tester = createConnectionTester(
    value => { testing = value; writes++; },
    value => { result = value; writes++; },
  );
  return { tester, state: () => ({ testing, result }), writes: () => writes };
}

describe('connection test form revision', () => {
  for (const fails of [false, true]) {
    for (const retry of ['none', 'pending', 'complete']) {
      it(`edit ignores old ${fails ? 'rejection' : 'success'} with retry ${retry}`, async () => {
        const { tester, state, writes } = setup();
        const old = pending();
        const oldDone = tester.test(() => old.promise);
        assert.equal(state().testing, true);
        tester.reset();
        assert.deepEqual(state(), { testing: false, result: null });
        const fresh = pending();
        const freshDone = retry === 'none' ? undefined : tester.test(() => fresh.promise);
        if (retry === 'complete') {
          fresh.resolve({ version: 'new SQLite' });
          await freshDone;
        }
        const before = state();
        const count = writes();
        if (fails) old.reject(new Error('old failure'));
        else old.resolve({ version: 'old SQLite' });
        await oldDone;
        assert.deepEqual(state(), before);
        assert.equal(writes(), count, 'stale completion/finally must not write state');
        if (retry === 'pending') {
          assert.equal(state().testing, true, 'old finally must not stop new spinner');
          fresh.resolve({ version: 'new SQLite' });
          await freshDone;
        }
        if (retry !== 'none') assert.deepEqual(state(), {
          testing: false, result: { ok: true, text: '连接成功：new SQLite' },
        });
      });
    }
  }
  it('current failure is visible and retry succeeds without reload', async () => {
    const { tester, state } = setup();
    await tester.test(async () => { throw new Error('missing SQLite file'); });
    assert.deepEqual(state(), { testing: false, result: { ok: false, text: 'missing SQLite file' } });
    const fresh = pending();
    const done = tester.test(() => fresh.promise);
    assert.deepEqual(state(), { testing: true, result: null });
    fresh.resolve({ version: 'SQLite' });
    await done;
    assert.deepEqual(state(), { testing: false, result: { ok: true, text: '连接成功：SQLite' } });
  });
  it('dismiss/unmount ignores pending success and failure without notifying', async () => {
    for (const fails of [false, true]) {
      const { tester, writes } = setup();
      const request = pending();
      const done = tester.test(() => request.promise);
      tester.invalidate();
      const count = writes();
      if (fails) request.reject(new Error('dismissed'));
      else request.resolve({ version: 'dismissed' });
      await done;
      assert.equal(writes(), count);
    }
  });
});
