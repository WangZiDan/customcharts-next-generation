import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { openDriver, type Driver } from '../src/db/drivers.ts';
import { parseConnString } from '../src/db/connstring.ts';
import { config } from '../src/config.ts';
import { externalSqlitePath } from '../src/db/sqlite-external.ts';
import { DIALECTS } from '../src/db/dialect.ts';
import { runSpec } from '../src/engine/run.ts';
import type { ModelDoc } from '../../shared/types.ts';

// Generated fixture only. No customer's SQLite file or configured external database is accessed.
describe('external SQLite: dedicated read-only files', () => {
  let root: string;
  let driver: Driver;
  const previous = process.env.CC_EXTERNAL_SQLITE_DIR;
  before(async () => {
    root = mkdtempSync(join(tmpdir(), 'cc-sqlite-fixture-'));
    process.env.CC_EXTERNAL_SQLITE_DIR = root;
    const db = new DatabaseSync(join(root, 'fixture.sqlite'));
    db.exec(`CREATE TABLE customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL);
      CREATE TABLE orders(id INTEGER PRIMARY KEY, customer_id INTEGER REFERENCES customers(id), amount NUMERIC, ordered_at DATETIME);
      CREATE TABLE parents(a INTEGER,b INTEGER,PRIMARY KEY(a,b));
      CREATE TABLE children(a INTEGER,b INTEGER,FOREIGN KEY(a,b) REFERENCES parents(a,b));
      INSERT INTO customers VALUES(1,'样本甲'),(2,'样本乙');
      INSERT INTO orders VALUES(1,1,10.5,'2026-01-02'),(2,1,20.5,'2026-01-03'),(3,2,5,'2026-02-01');
      CREATE VIEW sales AS SELECT * FROM orders;`);
    db.close();
    driver = await openDriver(parseConnString('sqlite', 'fixture.sqlite'));
  });
  after(async () => {
    await driver?.close();
    if (previous === undefined) delete process.env.CC_EXTERNAL_SQLITE_DIR; else process.env.CC_EXTERNAL_SQLITE_DIR = previous;
    if (root) rmSync(root, { recursive: true, force: true });
  });
  it('lists main tables, views, column affinity and single-column relationships', async () => {
    const tables = await driver.listTables();
    assert.equal(tables.find(t => t.name === 'sales')?.kind, 'view');
    const columns = await driver.listColumns([{schema:'main',name:'orders'}]);
    assert.equal(columns['main.orders']!.find(c => c.name === 'amount')!.dataType, 'number');
    assert.equal(columns['main.orders']!.find(c => c.name === 'id')!.nullable, false);
    assert.deepEqual(await driver.listForeignKeys(), [{ schema:'main',table:'orders',column:'customer_id',refSchema:'main',refTable:'customers',refColumn:'id' }]);
    assert.match(await driver.serverVersion(), /^3\./);
  });
  it('runs parameterized selects and preserves integers beyond JS precision', async () => {
    assert.deepEqual((await driver.query('SELECT name FROM customers WHERE id=?', [1])).rows, [['样本甲']]);
    assert.deepEqual((await driver.query('SELECT 9007199254740993 AS n')).rows, [['9007199254740993']]);
  });
  it('uses the existing SQL engine for grouping, joins, filters and aggregates', async () => {
    const names = [{schema:'main',name:'orders'}, {schema:'main',name:'customers'}];
    const columns = await driver.listColumns(names);
    const model: ModelDoc = {
      tables: names.map(t => ({...t,id:t.name,kind:'table',x:0,y:0,columns:columns[`main.${t.name}`]!})),
      relationships: [{id:'r',fromTable:'orders',fromColumn:'customer_id',fromCard:'many',toTable:'customers',toColumn:'id',toCard:'one',active:true}], measures:[],
    };
    const result = await runSpec({dsId:'sqlite-fixture',driver,model,dialect:DIALECTS.sqlite,sql:[],warnings:new Set()}, {
      dims:[{key:'name',field:{table:'customers',column:'name'}}],
      measures:[{key:'total',expr:{t:'agg',agg:'sum',field:{table:'orders',column:'amount'}}}],
      filters:[],order:[{dim:0,dir:'asc'}],limit:100,
    });
    assert.deepEqual(result.rows, [['样本乙',5],['样本甲',31]]);
    assert.equal(result.truncated,false);
  });
  it('denies writes, attachment and mutating pragmas on the synthetic fixture', async () => {
    for (const sql of ['DELETE FROM orders', 'PRAGMA query_only=OFF', "ATTACH DATABASE ':memory:' AS extra"]) await assert.rejects(driver.query(sql));
    assert.equal((await driver.query('SELECT count(*) AS n FROM orders')).rows[0]![0],3);
  });
  it('denies path traversal, absolute paths, internal names and symlinks', () => {
    for (const name of ['../fixture.sqlite', '/tmp/fixture.sqlite', 'C:\\fixture.sqlite', 'app.db', 'file:fixture.sqlite', 'a/../fixture.sqlite']) assert.throws(() => externalSqlitePath(name));
    symlinkSync(join(root,'fixture.sqlite'),join(root,'link.sqlite'));
    assert.throws(() => externalSqlitePath('link.sqlite'), /符号链接/);
  });
  it('queues ordinary multi-visual bursts across drivers instead of rejecting the fifth query', async () => {
    const second = await openDriver(parseConnString('sqlite', 'fixture.sqlite'));
    try {
      const results = await Promise.all(Array.from({length: 24}, (_, i) =>
        (i % 2 ? driver : second).query('SELECT ? AS visual, sum(amount) AS total FROM orders', [i])));
      results.forEach((result, i) => assert.deepEqual(result.rows, [[i, 36]]));
    } finally { await second.close(); }
    assert.deepEqual((await driver.query('SELECT 3 AS n')).rows, [[3]]);
  });
  it('bounds total pending operations and recovers after a burst', async () => {
    const results = await Promise.allSettled(Array.from({length: 80}, () => driver.query('SELECT 1 AS n')));
    assert.equal(results.filter(r => r.status === 'fulfilled').length, 68);
    const rejected = results.filter(r => r.status === 'rejected');
    assert.equal(rejected.length, 12);
    for (const result of rejected) if (result.status === 'rejected') assert.match(result.reason.message, /队列已满/);
    assert.deepEqual((await driver.query('SELECT 2 AS n')).rows, [[2]]);
  });
  it('close settles queued and active requests without cancelling another driver', async () => {
    const closing = await openDriver(parseConnString('sqlite', 'fixture.sqlite'));
    const pending = Promise.allSettled(Array.from({length: 12}, () => closing.query('SELECT 1 AS n')));
    const surviving = driver.query('SELECT 7 AS n');
    await closing.close();
    const results = await pending;
    assert.equal(results.length, 12);
    for (const result of results) {
      assert.equal(result.status, 'rejected');
      if (result.status === 'rejected') assert.match(result.reason.message, /关闭|取消/);
    }
    assert.deepEqual((await surviving).rows, [[7]]);
    await closing.close(); // idempotent
  });
  it('expires queued waits and holds active budgets until cancelled workers exit', async () => {
    const timed = await openDriver(parseConnString('sqlite', 'fixture.sqlite'));
    const previousTimeout = config.queryTimeoutMs;
    try {
      config.queryTimeoutMs = 200;
      const busy = Array.from({length: 4}, () => timed.query(
        'WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x+1 FROM n WHERE x<2000000) SELECT sum(x) FROM n'));
      config.queryTimeoutMs = 50;
      const waiting = timed.query('SELECT 9 AS n');
      const settled = await Promise.allSettled([...busy, waiting]);
      assert.equal(settled[4]!.status, 'rejected');
      const queued = settled[4]!;
      if (queued.status === 'rejected') assert.match(queued.reason.message, /等待队列 timeout/);
      for (const result of settled.slice(0, 4)) {
        assert.equal(result.status, 'rejected');
        if (result.status === 'rejected') assert.match(result.reason.message, /timeout/);
      }
    } finally {
      config.queryTimeoutMs = previousTimeout;
      await timed.close();
    }
    assert.deepEqual((await driver.query('SELECT 8 AS n')).rows, [[8]]);
  });
  it('keeps filesystem error details private', () => {
    assert.throws(() => externalSqlitePath('missing.sqlite'), error => error instanceof Error && !error.message.includes(root) && error.message.includes('不可用'));
  });
  it('rejects use after close', async () => {
    const fresh = await openDriver(parseConnString('sqlite', 'fixture.sqlite'));
    await fresh.close();
    await assert.rejects(fresh.query('SELECT 1'), /关闭/);
  });
});
