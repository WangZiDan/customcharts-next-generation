import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { seedManufacturingDb } from '../../scripts/seed-manufacturing-db.ts';
import { parseConnString } from '../src/db/connstring.ts';
import { openDriver } from '../src/db/drivers.ts';
import { runSpec } from '../src/engine/run.ts';
import { DIALECTS } from '../src/db/dialect.ts';

test('manufacturing fixture is deterministic, reconciled and explicitly synthetic', () => {
  const dir=mkdtempSync(join(tmpdir(),'cc-mfg-test-'));
  try {
    const a=seedManufacturingDb(join(dir,'first.sqlite'));
    const b=seedManufacturingDb(join(dir,'second.sqlite'));
    assert.deepEqual(a.tables,b.tables);
    assert.deepEqual(a.expected,b.expected);
    assert.deepEqual(readFileSync(a.file),readFileSync(b.file));
    const db=new DatabaseSync(a.file,{readOnly:true});
    try {
      assert.equal(db.prepare("SELECT value FROM fixture_metadata WHERE key='synthetic'").get()!.value,'true');
      assert.equal(db.prepare('PRAGMA quick_check').get()!.quick_check,'ok');
      assert.deepEqual(db.prepare('PRAGMA foreign_key_check').all(),[]);
      assert.equal(db.prepare('SELECT SUM(net_cents) AS n FROM sales_order_items').get()!.n,a.expected.salesCents);
      assert.equal(db.prepare('SELECT SUM(total_cents) AS n FROM sales_orders').get()!.n,a.expected.salesCents);
      assert.equal(db.prepare('SELECT SUM(quantity) AS n FROM sales_order_items').get()!.n,a.expected.salesQuantity);
      assert.equal(db.prepare('SELECT SUM(total_cents) AS n FROM procurement_items').get()!.n,a.expected.procurementCents);
      assert.equal(db.prepare('SELECT SUM(quantity) AS n FROM production_lots').get()!.n,a.expected.productionCompleted);
      assert.equal(db.prepare('SELECT SUM(defect_quantity) AS n FROM production_lots').get()!.n,a.expected.defects);
      assert.equal(db.prepare('SELECT SUM(total_cents) AS n FROM sales_daily').get()!.n,a.expected.salesCents);
      assert.ok(Number(db.prepare('SELECT COUNT(*) AS n FROM sales_orders WHERE customer_id IS NULL').get()!.n)>0);
      assert.ok(Number(db.prepare('SELECT COUNT(*) AS n FROM finance_entries WHERE amount_cents<0').get()!.n)>0);
      assert.equal(db.prepare('SELECT planned_quantity FROM production_orders WHERE id=101').get()!.planned_quantity,0);
      assert.equal(a.tables.sales_orders,3000);
      assert.equal(a.tables.sales_order_items,9035);
      assert.equal(a.expected.salesCents,18383020957);
    } finally { db.close(); }
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('fixture creation never overwrites existing data and rejects platform names', () => {
  const dir=mkdtempSync(join(tmpdir(),'cc-mfg-safe-'));
  try {
    const path=join(dir,'existing.sqlite'); writeFileSync(path,'leave this file untouched');
    assert.throws(()=>seedManufacturingDb(path));
    assert.equal(readFileSync(path,'utf8'),'leave this file untouched');
    for(const name of ['app.db','access.db','textile.db']) assert.throws(()=>seedManufacturingDb(join(dir,name)),/Platform/);
    assert.throws(()=>seedManufacturingDb('relative.sqlite'),/absolute/);
    assert.throws(()=>seedManufacturingDb(join(dir,'wrong.txt')),/NEW/);
  } finally { rmSync(dir,{recursive:true,force:true}); }
});

test('real external SQLite adapter consumes generated tables, views and keys', async () => {
  const dir=mkdtempSync(join(tmpdir(),'cc-mfg-adapter-'));
  const previous=process.env.CC_EXTERNAL_SQLITE_DIR;
  try {
    const fixture=seedManufacturingDb(join(dir,'manufacturing.sqlite'));
    process.env.CC_EXTERNAL_SQLITE_DIR=dir;
    const driver=await openDriver(parseConnString('sqlite','manufacturing.sqlite'));
    try {
      const tables=await driver.listTables();
      assert.equal(tables.filter(t=>t.kind==='view').length,2);
      assert.ok(tables.some(t=>t.name==='sales_orders'));
      const columns=await driver.listColumns([{schema:'main',name:'sales_orders'}]);
      assert.equal(columns['main.sales_orders']!.find(c=>c.name==='order_date')!.dataType,'date');
      const monthly=await runSpec({dsId:'manufacturing-fixture-months',driver,dialect:DIALECTS.sqlite,sql:[],warnings:new Set(),model:{tables:[{id:'sales_orders',schema:'main',name:'sales_orders',kind:'table',x:0,y:0,columns:columns['main.sales_orders']!}],relationships:[],measures:[]}}, {
        dims:[{key:'month',field:{table:'sales_orders',column:'order_date'},grain:'month'}],
        measures:[{key:'sales',expr:{t:'agg',agg:'sum',field:{table:'sales_orders',column:'total_cents'}}}],
        filters:[],order:[{dim:0,dir:'asc'}],limit:20,
      });
      assert.equal(monthly.rows.length,11);
      assert.equal(monthly.rows[0]![0],'2026-01');
      assert.equal(monthly.rows.reduce((total,row)=>total+Number(row[1]),0),fixture.expected.salesCents);
      assert.ok((await driver.listForeignKeys()).some(f=>f.table==='sales_order_items'&&f.refTable==='sales_orders'));
      const rows=(await driver.query('SELECT SUM(net_cents) AS total FROM sales_order_items')).rows;
      assert.equal(rows[0]![0],fixture.expected.salesCents);
      assert.equal((await driver.query('SELECT COUNT(*) AS n FROM sales_daily')).rows[0]![0],319);
    } finally { await driver.close(); }
  } finally {
    if(previous===undefined) delete process.env.CC_EXTERNAL_SQLITE_DIR; else process.env.CC_EXTERNAL_SQLITE_DIR=previous;
    rmSync(dir,{recursive:true,force:true});
  }
});
