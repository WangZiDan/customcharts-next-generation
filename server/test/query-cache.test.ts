import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createQueryCache } from '../src/engine/query-cache.ts';
import type { Driver, QueryResult } from '../src/db/drivers.ts';

const result = (value = 'ok'): QueryResult => ({ columns: ['value'], rows: [[value]] });
function deferred() {
  let resolve!: (value: QueryResult) => void, reject!: (error: Error) => void;
  const promise = new Promise<QueryResult>((yes, no) => { resolve = yes; reject = no; });
  return { promise, resolve, reject };
}
function fakeDriver(load: () => Promise<QueryResult>) {
  let calls = 0;
  const driver: Pick<Driver, 'query'> = { query: async () => { calls++; return load(); } };
  return { driver, calls: () => calls };
}

test('query cache deduplicates pending and retains 45s admission-based TTL', async () => {
  let time = 0;
  const cache = createQueryCache({ now: () => time }), task = deferred();
  const fake = fakeDriver(() => task.promise), load = () => fake.driver.query('select');
  const first = cache.get('source:user:sql', load), second = cache.get('source:user:sql', load);
  assert.equal(first, second);
  task.resolve(result()); await first;
  assert.equal(fake.calls(), 1);
  time = 44_999; await cache.get('source:user:sql', load); assert.equal(fake.calls(), 1);
  time = 45_000; await cache.get('source:user:sql', load); assert.equal(fake.calls(), 2);
});

test('late rejection after clear cannot delete a newer cache entry', async () => {
  const cache = createQueryCache(), old = deferred(), next = deferred();
  let request = 0;
  const fake = fakeDriver(() => request++ === 0 ? old.promise : next.promise);
  const load = () => fake.driver.query('select');
  const first = cache.get('key', load);
  const rejection = assert.rejects(first, /old failure/);
  await Promise.resolve();
  cache.clear();
  const second = cache.get('key', load);
  next.resolve(result('new')); await second;
  old.reject(new Error('old failure')); await rejection;
  assert.equal(await cache.get('key', load), await second);
  assert.equal(fake.calls(), 2);
});

test('late success after clear neither reinserts nor overwrites newer value', async () => {
  const cache = createQueryCache(), old = deferred();
  const first = cache.get('key', () => old.promise);
  cache.clear();
  const newer = await cache.get('key', async () => result('new'));
  old.resolve(result('old')); await first;
  assert.equal(await cache.get('key', async () => { throw new Error('unexpected miss'); }), newer);
});

test('slow pending queries remain deduplicated beyond TTL but are not retained once done', async () => {
  let time = 0;
  const cache = createQueryCache({ now: () => time }), task = deferred();
  const first = cache.get('key', () => task.promise);
  time = 60_000;
  assert.equal(cache.get('key', async () => { throw new Error('duplicate'); }), first);
  task.resolve(result()); await first;
  assert.equal(cache.stats().entries, 0);
});

test('oversized exports share pending work but are not cached after completion', async () => {
  const cache = createQueryCache({ maxEntryCells: 2 }), task = deferred();
  const fake = fakeDriver(() => task.promise), load = () => fake.driver.query('export');
  const first = cache.get('export', load);
  assert.equal(cache.get('export', load), first);
  task.resolve({ columns: ['x'], rows: [[1], [2], [3]] }); await first;
  assert.deepEqual(cache.stats(), { entries: 0, bytes: 0, cells: 0 });
  await cache.get('export', load);
  assert.equal(fake.calls(), 2);
  const textCache = createQueryCache({ maxEntryBytes: 150 });
  await textCache.get('large-text', async () => result('x'.repeat(100)));
  assert.equal(textCache.stats().entries, 0);
});

test('total retained bytes/cells evict settled results without evicting pending work', async () => {
  const cache = createQueryCache({ maxCells: 2, maxBytes: 400, maxEntries: 4 });
  const task = deferred(), pending = cache.get('pending', () => task.promise);
  for (const key of ['a', 'b', 'c']) await cache.get(key, async () => result(key));
  assert.ok(cache.stats().cells <= 2);
  assert.ok(cache.stats().bytes <= 400);
  assert.equal(cache.get('pending', async () => { throw new Error('pending was lost'); }), pending);
  task.resolve(result()); await pending;
  assert.ok(cache.stats().cells <= 2);
  cache.clear(); assert.deepEqual(cache.stats(), { entries: 0, bytes: 0, cells: 0 });
});

test('entry cap never evicts an in-flight deduplication slot; overflow bypasses retention', async () => {
  const cache = createQueryCache({ maxEntries: 1 }), task = deferred();
  const pending = cache.get('pending', () => task.promise);
  await cache.get('overflow', async () => result());
  assert.equal(cache.stats().entries, 1);
  assert.equal(cache.get('pending', async () => { throw new Error('pending lost'); }), pending);
  task.resolve(result()); await pending;
  await cache.get('new', async () => result());
  assert.equal(cache.stats().entries, 1);
});

test('scoped invalidation preserves unrelated and per-user key isolation', async () => {
  const cache = createQueryCache();
  const a = await cache.get('ds:user-a:sql', async () => result('a'));
  const b = await cache.get('ds:user-b:sql', async () => result('b'));
  assert.notEqual(a, b);
  await cache.get('other:user-a:sql', async () => result('other'));
  cache.clear((key) => key.startsWith('ds:'));
  assert.equal(cache.stats().entries, 1);
  assert.equal((await cache.get('other:user-a:sql', async () => { throw new Error('unexpected miss'); })).rows[0]?.[0], 'other');
});
