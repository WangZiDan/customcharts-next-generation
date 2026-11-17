import assert from 'node:assert/strict';
import { it } from 'node:test';
import { mysqlReadonlyQuery, type MysqlReadConnection } from '../src/db/mysql-readonly.ts';

it('MySQL awaits both protective settings on the same connection before SELECT', async () => {
  const calls: Parameters<MysqlReadConnection['query']>[0][] = [];
  const conn: MysqlReadConnection = {async query(options) { calls.push(options); return [[],[]]; }};
  await mysqlReadonlyQuery(conn, 'SELECT ?', [7], 4321);
  assert.deepEqual(calls.map(c => c.sql), ['SET SESSION TRANSACTION READ ONLY', 'SET SESSION max_execution_time = 4321', 'SELECT ?']);
  assert.ok(calls.every(c => c.timeout === 4321));
  assert.deepEqual(calls[2]!.values,[7]);
});
it('MySQL never queries business data after initialization rejection', async () => {
  for (const failure of [1,2]) {
    let count = 0;
    const conn: MysqlReadConnection = {async query() { if (++count === failure) throw new Error('setting rejected'); return [[],[]]; }};
    await assert.rejects(mysqlReadonlyQuery(conn,'SELECT 1',[],1000), /setting rejected/);
    assert.equal(count,failure);
  }
});
it('MySQL timeout is finite, bounded and safely formatted', async () => {
  const timeouts: number[] = [];
  const conn: MysqlReadConnection = {async query(options) { timeouts.push(options.timeout); return [[],[]]; }};
  await mysqlReadonlyQuery(conn,'SELECT 1',[],NaN);
  await mysqlReadonlyQuery(conn,'SELECT 1',[],Infinity);
  assert.ok(timeouts.every(n => n === 60_000));
});
