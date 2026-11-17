import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createQueryBudget, QueryBusyError } from '../src/engine/query-budget.ts';

test('query admission caps one source without blocking another', async () => {
  const budget = createQueryBudget({ total: 2, perSource: 1, maxPending: 1 });
  const order: string[] = [];
  let finish!: () => void;
  const gate = new Promise<void>(r => { finish = r; });
  const a = budget.execute('a', async () => { order.push('a1'); await gate; });
  const queued = budget.execute('a', async () => { order.push('a2'); });
  await assert.rejects(budget.execute('a', async () => {}), QueryBusyError);
  await budget.execute('b', async () => { order.push('b1'); });
  assert.deepEqual(order, ['a1', 'b1']);
  finish();
  await Promise.all([a, queued]);
  assert.deepEqual(order, ['a1', 'b1', 'a2']);
});

test('a timed-out queued query never touches the driver', async () => {
  const budget = createQueryBudget({ total: 1, waitMs: 8 });
  let finish!: () => void;
  const busy = budget.execute('a', () => new Promise<void>(r => { finish = r; }));
  let called = false;
  await assert.rejects(budget.execute('a', async () => { called = true; }), QueryBusyError);
  finish();
  await busy;
  assert.equal(called, false);
});
