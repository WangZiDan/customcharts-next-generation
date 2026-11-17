/** Deterministic, visibly synthetic BI data. Creates a NEW external SQLite file only. */
import { closeSync, existsSync, lstatSync, openSync, realpathSync, unlinkSync } from 'node:fs';
import { basename, dirname, extname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

export interface ManufacturingFixtureSummary {
  file: string;
  synthetic: true;
  seed: number;
  tables: Record<string, number>;
  expected: { salesCents: number; salesQuantity: number; procurementCents: number; productionPlanned: number; productionCompleted: number; defects: number };
}
const SEED = 20261116;
const day = (offset: number) => new Date(Date.UTC(2026, 0, 1 + offset)).toISOString().slice(0, 10);

export function seedManufacturingDb(file: string): ManufacturingFixtureSummary {
  if (!isAbsolute(file) || !['.sqlite', '.sqlite3', '.db'].includes(extname(file).toLowerCase()))
    throw new Error('Provide an absolute NEW .sqlite/.sqlite3/.db path in a dedicated fixture directory.');
  const parent = realpathSync(dirname(file));
  if (!lstatSync(parent).isDirectory()) throw new Error('Fixture parent directory must already exist.');
  const target = join(parent, basename(file));
  if (/^(app|access|textile)\.db$/i.test(basename(target))) throw new Error('Platform database filenames are forbidden.');
  // Atomic exclusive reservation: neither an existing file nor a symlink can be overwritten.
  const fd = openSync(target, 'wx', 0o600);
  closeSync(fd);
  let db: DatabaseSync | undefined;
  let seed = SEED;
  const rnd = () => { seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0; return seed / 4294967296; };
  const integer = (low: number, high: number) => low + Math.floor(rnd() * (high - low + 1));
  const expected = { salesCents: 0, salesQuantity: 0, procurementCents: 0, productionPlanned: 0, productionCompleted: 0, defects: 0 };
  try {
    db = new DatabaseSync(target);
    db.exec(`PRAGMA foreign_keys=ON; PRAGMA journal_mode=DELETE; BEGIN IMMEDIATE;
      CREATE TABLE fixture_metadata(key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE fixture_scenarios(id INTEGER PRIMARY KEY, scenario TEXT NOT NULL, target_table TEXT NOT NULL, target_id INTEGER, description TEXT NOT NULL);
      CREATE TABLE departments(id INTEGER PRIMARY KEY, name TEXT NOT NULL UNIQUE);
      CREATE TABLE calendar(day_id DATE PRIMARY KEY, date_year INTEGER NOT NULL, date_quarter INTEGER NOT NULL, date_month INTEGER NOT NULL, month_label TEXT NOT NULL, week_number INTEGER NOT NULL);
      CREATE TABLE customers(id INTEGER PRIMARY KEY, name TEXT NOT NULL, region TEXT, segment TEXT NOT NULL, department_id INTEGER REFERENCES departments(id));
      CREATE TABLE products(id INTEGER PRIMARY KEY, sku TEXT NOT NULL UNIQUE, name TEXT NOT NULL, category TEXT NOT NULL, unit_price_cents INTEGER NOT NULL CHECK(unit_price_cents>=0), unit_cost_cents INTEGER NOT NULL CHECK(unit_cost_cents>=0));
      CREATE TABLE sales_orders(id INTEGER PRIMARY KEY, order_date DATE NOT NULL REFERENCES calendar(day_id), customer_id INTEGER REFERENCES customers(id), department_id INTEGER REFERENCES departments(id), status TEXT NOT NULL, total_cents INTEGER NOT NULL CHECK(total_cents>=0));
      CREATE TABLE sales_order_items(id INTEGER PRIMARY KEY, order_id INTEGER NOT NULL REFERENCES sales_orders(id), product_id INTEGER NOT NULL REFERENCES products(id), quantity INTEGER NOT NULL CHECK(quantity>=0), unit_price_cents INTEGER NOT NULL, discount_cents INTEGER NOT NULL, net_cents INTEGER NOT NULL);
      CREATE TABLE production_orders(id INTEGER PRIMARY KEY, order_date DATE NOT NULL REFERENCES calendar(day_id), department_id INTEGER NOT NULL REFERENCES departments(id), product_id INTEGER NOT NULL REFERENCES products(id), planned_quantity INTEGER NOT NULL CHECK(planned_quantity>=0), completed_quantity INTEGER NOT NULL CHECK(completed_quantity>=0), defect_quantity INTEGER NOT NULL CHECK(defect_quantity>=0), status TEXT NOT NULL);
      CREATE TABLE production_lots(id INTEGER PRIMARY KEY, production_order_id INTEGER NOT NULL REFERENCES production_orders(id), lot_date DATE NOT NULL REFERENCES calendar(day_id), quantity INTEGER NOT NULL CHECK(quantity>=0), defect_quantity INTEGER NOT NULL CHECK(defect_quantity>=0));
      CREATE TABLE inventory(id INTEGER PRIMARY KEY, snapshot_date DATE NOT NULL REFERENCES calendar(day_id), product_id INTEGER NOT NULL REFERENCES products(id), department_id INTEGER NOT NULL REFERENCES departments(id), on_hand INTEGER NOT NULL CHECK(on_hand>=0), reorder_point INTEGER NOT NULL CHECK(reorder_point>=0));
      CREATE TABLE procurement_orders(id INTEGER PRIMARY KEY, order_date DATE NOT NULL REFERENCES calendar(day_id), department_id INTEGER NOT NULL REFERENCES departments(id), supplier TEXT NOT NULL, status TEXT NOT NULL, total_cents INTEGER NOT NULL CHECK(total_cents>=0));
      CREATE TABLE procurement_items(id INTEGER PRIMARY KEY, procurement_order_id INTEGER NOT NULL REFERENCES procurement_orders(id), product_id INTEGER NOT NULL REFERENCES products(id), quantity INTEGER NOT NULL CHECK(quantity>=0), unit_cost_cents INTEGER NOT NULL CHECK(unit_cost_cents>=0), total_cents INTEGER NOT NULL CHECK(total_cents>=0));
      CREATE TABLE finance_entries(id INTEGER PRIMARY KEY, entry_date DATE NOT NULL REFERENCES calendar(day_id), department_id INTEGER REFERENCES departments(id), sales_order_id INTEGER REFERENCES sales_orders(id), entry_type TEXT NOT NULL, amount_cents INTEGER NOT NULL, settled INTEGER NOT NULL CHECK(settled IN(0,1)));
      CREATE INDEX ix_sales_date ON sales_orders(order_date); CREATE INDEX ix_sales_customer ON sales_orders(customer_id); CREATE INDEX ix_sales_department ON sales_orders(department_id);
      CREATE INDEX ix_sales_items_order ON sales_order_items(order_id); CREATE INDEX ix_sales_items_product ON sales_order_items(product_id);
      CREATE INDEX ix_production_date ON production_orders(order_date); CREATE INDEX ix_production_department ON production_orders(department_id); CREATE INDEX ix_production_product ON production_orders(product_id);
      CREATE INDEX ix_lots_order ON production_lots(production_order_id); CREATE INDEX ix_inventory_snapshot ON inventory(snapshot_date, product_id); CREATE INDEX ix_inventory_department ON inventory(department_id);
      CREATE INDEX ix_procurement_date ON procurement_orders(order_date); CREATE INDEX ix_procurement_items_order ON procurement_items(procurement_order_id); CREATE INDEX ix_finance_date ON finance_entries(entry_date); CREATE INDEX ix_finance_sales ON finance_entries(sales_order_id);
      CREATE VIEW sales_daily AS SELECT order_date, COUNT(*) AS order_count, SUM(total_cents) AS total_cents FROM sales_orders GROUP BY order_date;
      CREATE VIEW production_daily AS SELECT order_date, SUM(planned_quantity) AS planned_quantity, SUM(completed_quantity) AS completed_quantity, SUM(defect_quantity) AS defect_quantity FROM production_orders GROUP BY order_date;`);
    const meta = db.prepare('INSERT INTO fixture_metadata VALUES(?,?)');
    for (const [key,value] of Object.entries({ synthetic: 'true', label: '完全合成制造业 BI 验证数据，非真实业务数据', seed: String(SEED), schema_version: '1', money_unit: 'integer cents / 分', date_range: '2026-01-01 through 2026-12-31', semantics: 'sales_orders.total_cents equals line net; inventory is a snapshot, do not sum across dates; finance includes negative refunds' })) meta.run(key,value);
    const calendar = db.prepare('INSERT INTO calendar VALUES(?,?,?,?,?,?)');
    for (let i=0;i<365;i++) { const date=day(i), month=Number(date.slice(5,7)); calendar.run(date,2026,Math.ceil(month/3),month,date.slice(0,7),Math.floor(i/7)+1); }
    const dep = db.prepare('INSERT INTO departments VALUES(?,?)');
    ['华东销售（合成）','华南销售（合成）','华北销售（合成）','制造一部（合成）','制造二部（合成）','采购中心（合成）'].forEach((name,i)=>dep.run(i+1,name));
    const customer = db.prepare('INSERT INTO customers VALUES(?,?,?,?,?)');
    for (let id=1;id<=120;id++) customer.run(id,`合成客户 ${String(id).padStart(3,'0')}`,id%17===0?null:['华东','华南','华北','西南','海外'][id%5],['企业','经销','零售'][id%3],id%19===0?null:id%3+1);
    const product = db.prepare('INSERT INTO products VALUES(?,?,?,?,?,?)');
    const prices = new Map<number,number>(), costs = new Map<number,number>();
    for (let id=1;id<=40;id++) { const price=integer(1200,88000), cost=Math.round(price*(.35+rnd()*.25)); prices.set(id,price); costs.set(id,cost); product.run(id,`SYN-${String(id).padStart(4,'0')}`,`合成${['精梳面料','功能纱线','活性染料','复合助剂'][id%4]} ${id}`,['面料','纱线','染料','助剂'][id%4],price,cost); }
    const order = db.prepare('INSERT INTO sales_orders VALUES(?,?,?,?,?,?)'), item=db.prepare('INSERT INTO sales_order_items VALUES(?,?,?,?,?,?,?)'), finance=db.prepare('INSERT INTO finance_entries VALUES(?,?,?,?,?,?,?)');
    let itemId=0, financeId=0;
    for(let id=1;id<=3000;id++) {
      const date=day(integer(0,318)), customerId=id%61===0?null:integer(1,120), department=id%73===0?null:integer(1,3), status=id%41===0?'已取消':id%7===0?'待交付':'已完成';
      const rows:{product:number;qty:number;price:number;discount:number;net:number}[]=[];
      for(let n=0,count=integer(1,5);n<count;n++) { const pid=integer(1,40), price=prices.get(pid)!, qty=status==='已取消'?0:id===777?5000:integer(1,90), gross=qty*price, discount=Math.floor(gross*(integer(0,12)/100)); rows.push({product:pid,qty,price,discount,net:gross-discount}); }
      const total=rows.reduce((n,row)=>n+row.net,0);
      order.run(id,date,customerId,department,status,total);
      for(const row of rows) { item.run(++itemId,id,row.product,row.qty,row.price,row.discount,row.net); expected.salesQuantity+=row.qty; }
      expected.salesCents+=total;
      finance.run(++financeId,date,department,id,'销售应收',total,status==='已完成'?1:0);
      if(id%37===0 && total>0) finance.run(++financeId,date,department,id,'销售退款',-Math.floor(total*.08),1);
    }
    const production=db.prepare('INSERT INTO production_orders VALUES(?,?,?,?,?,?,?,?)'), lot=db.prepare('INSERT INTO production_lots VALUES(?,?,?,?,?)');
    let lotId=0;
    for(let id=1;id<=1200;id++) {
      const date=day(integer(0,318)), planned=id%101===0?0:integer(100,1800), completed=Math.floor(planned*(.78+rnd()*.22)), defects=id===444?Math.floor(completed*.35):Math.floor(completed*rnd()*.035), department=id%2+4;
      production.run(id,date,department,integer(1,40),planned,completed,defects,planned===0?'待排产':completed<planned?'生产中':'已完成');
      const first=Math.floor(completed*.6), firstDefect=Math.min(first,Math.floor(defects*.6));
      lot.run(++lotId,id,date,first,firstDefect); lot.run(++lotId,id,date,completed-first,defects-firstDefect);
      expected.productionPlanned+=planned; expected.productionCompleted+=completed; expected.defects+=defects;
    }
    const inventory=db.prepare('INSERT INTO inventory VALUES(?,?,?,?,?,?)');
    let inventoryId=0;
    for(let month=1;month<=11;month++) for(let pid=1;pid<=40;pid++) for(const department of [4,5]) inventory.run(++inventoryId,`2026-${String(month).padStart(2,'0')}-01`,pid,department,pid%13===0?0:integer(20,1900),150);
    const procurement=db.prepare('INSERT INTO procurement_orders VALUES(?,?,?,?,?,?)'), purchaseItem=db.prepare('INSERT INTO procurement_items VALUES(?,?,?,?,?,?)');
    let purchaseItemId=0;
    for(let id=1;id<=500;id++) {
      const date=day(integer(0,318)), rows=Array.from({length:integer(1,4)},()=>{const pid=integer(1,40);return {pid,qty:integer(10,400),cost:costs.get(pid)!};}), total=rows.reduce((n,r)=>n+r.qty*r.cost,0);
      procurement.run(id,date,6,`合成供应商 ${id%18+1}`,id%11===0?'待收货':'已入库',total);
      for(const r of rows) purchaseItem.run(++purchaseItemId,id,r.pid,r.qty,r.cost,r.qty*r.cost);
      finance.run(++financeId,date,6,null,'采购支出',-total,id%11===0?0:1); expected.procurementCents+=total;
    }
    const scenario=db.prepare('INSERT INTO fixture_scenarios VALUES(?,?,?,?,?)');
    scenario.run(1,'missing dimension','sales_orders',61,'客户为空：验证NULL/未分配分组及关联语义');
    scenario.run(2,'extreme sale','sales_orders',777,'人为放大的合成订单，验证异常候选与轴尺度');
    scenario.run(3,'quality exception','production_orders',444,'人为35%缺陷率，验证质量异常与钻取');
    scenario.run(4,'zero denominator','production_orders',101,'计划与完成均零，验证除零和空值显示');
    scenario.run(5,'inventory shortage','products',13,'多期库存为零，必须按快照日期分析');
    scenario.run(6,'signed finance','finance_entries',null,'退款和采购使用负数；应收不等同现金流');
    scenario.run(7,'zero cancelled order','sales_orders',41,'取消订单总额和行数量为零，默认查询包含所有状态');
    const names=['fixture_metadata','fixture_scenarios','departments','calendar','customers','products','sales_orders','sales_order_items','production_orders','production_lots','inventory','procurement_orders','procurement_items','finance_entries'];
    const tables=Object.fromEntries(names.map(name=>[name,Number(db!.prepare(`SELECT COUNT(*) AS n FROM "${name}"`).get()!.n)]));
    if(db.prepare('PRAGMA foreign_key_check').all().length) throw new Error('Generated foreign keys failed validation.');
    if(db.prepare('SELECT COUNT(*) AS n FROM sales_orders o WHERE o.total_cents != (SELECT SUM(net_cents) FROM sales_order_items WHERE order_id=o.id)').get()!.n!==0) throw new Error('Generated order totals failed reconciliation.');
    db.exec('COMMIT');
    if(db.prepare('PRAGMA quick_check').get()!.quick_check!=='ok') throw new Error('Generated database integrity check failed.');
    db.close(); db=undefined;
    return {file:target,synthetic:true,seed:SEED,tables,expected};
  } catch(error) {
    try { db?.close(); } catch { /* Only our new file is cleaned up. */ }
    for(const suffix of ['', '-journal', '-wal', '-shm']) if(existsSync(target+suffix)) unlinkSync(target+suffix);
    throw error;
  }
}

if(process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  if(process.argv.length!==3) { console.error('Usage: node scripts/seed-manufacturing-db.ts /absolute/new-manufacturing.sqlite'); process.exitCode=2; }
  else console.log(JSON.stringify(seedManufacturingDb(process.argv[2]!),null,2));
}
