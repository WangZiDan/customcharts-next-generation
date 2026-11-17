// 生成一套「示例销售」假数据的建表 + 灌数脚本（SQL Server 和 MySQL 各一份）。
// 数据全部由固定种子的随机数生成，和任何真实业务无关。
// 用法：node scripts/gen-sample-sql.ts <输出目录>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { mssqlCommentSql, mysqlCommentSql } from './sample-comments.ts';

const outDir = resolve(process.argv[2] ?? 'data/tmp');
mkdirSync(outDir, { recursive: true });

// ---- 固定种子的随机数
let seed = 20261115;
const rnd = () => {
  seed |= 0;
  seed = (seed + 0x6d2b79f5) | 0;
  let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
};
const int = (lo: number, hi: number) => lo + Math.floor(rnd() * (hi - lo + 1));
const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rnd() * arr.length)]!;
const weighted = <T>(items: readonly (readonly [T, number])[]): T => {
  const total = items.reduce((s, [, w]) => s + w, 0);
  let x = rnd() * total;
  for (const [v, w] of items) {
    x -= w;
    if (x <= 0) return v;
  }
  return items[items.length - 1]![0];
};
const pad = (n: number, len = 2) => String(n).padStart(len, '0');
const fmtDate = (d: Date) => `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())}`;
const fmtDateTime = (d: Date) => `${fmtDate(d)} ${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;

// ---- 维度
const regions = [
  [1, '华东', '东部'],
  [2, '华南', '南部'],
  [3, '华北', '北部'],
  [4, '华中', '中部'],
  [5, '西南', '西部'],
  [6, '西北', '西部'],
  [7, '东北', '北部'],
  [8, '港澳台', '南部'],
] as const;
const regionWeights = [30, 22, 16, 10, 9, 4, 6, 3];

const nameA = ['华', '盛', '恒', '瑞', '嘉', '明', '宏', '兴', '锦', '安', '泰', '德', '和', '永', '新', '东'];
const nameB = ['达', '丰', '源', '信', '诚', '辉', '腾', '邦', '润', '隆', '祥', '禾', '川', '海', '林', '远'];
const nameC = ['贸易', '科技', '实业', '商贸', '电子', '家居', '百货', '物流', '供应链', '零售'];
const segments = [
  ['企业', 5],
  ['经销商', 3],
  ['个人', 2],
] as const;

interface Customer {
  id: number;
  name: string;
  regionId: number | null;
  segment: string;
  createdAt: string;
  weight: number;
}
const customers: Customer[] = [];
const usedNames = new Set<string>();
for (let id = 1; id <= 300; id++) {
  let name = '';
  do {
    name = `${pick(nameA)}${pick(nameB)}${pick(nameC)}有限公司`;
  } while (usedNames.has(name));
  usedNames.add(name);
  const created = new Date(Date.UTC(2023, 0, 1) + int(0, 1090) * 86400000);
  customers.push({
    id,
    name,
    // 留几个没有地区的客户，方便看空值怎么显示
    regionId: id % 50 === 0 ? null : weighted(regions.map((r, i) => [r[0], regionWeights[i]!] as const)),
    segment: weighted(segments),
    createdAt: fmtDate(created),
    weight: 1 / Math.pow(id, 0.6),
  });
}

const categories = [
  [1, '办公用品'],
  [2, '电子设备'],
  [3, '家具'],
  [4, '服装'],
  [5, '食品饮料'],
  [6, '日用百货'],
] as const;
const priceRange: Record<number, [number, number]> = { 1: [5, 200], 2: [300, 6000], 3: [200, 4000], 4: [50, 900], 5: [8, 300], 6: [10, 400] };

interface Product {
  id: number;
  name: string;
  categoryId: number;
  price: number;
  active: boolean;
  weight: number;
}
const products: Product[] = [];
for (let id = 1; id <= 80; id++) {
  const cat = categories[(id - 1) % categories.length]!;
  const [lo, hi] = priceRange[cat[0]]!;
  products.push({
    id,
    name: `${cat[1]}-${String.fromCharCode(65 + ((id - 1) % 26))}${pad(Math.ceil(id / 6))}`,
    categoryId: cat[0],
    price: Math.round((lo + rnd() * (hi - lo)) * 100) / 100,
    active: rnd() < 0.9,
    weight: 0.3 + rnd() * rnd() * 3,
  });
}

// ---- 事实：订单、订单明细
const start = Date.UTC(2025, 0, 1);
const end = Date.UTC(2026, 9, 31);
const days = Math.round((end - start) / 86400000);
const statuses = [
  ['已完成', 70],
  ['已发货', 14],
  ['待付款', 8],
  ['已取消', 8],
] as const;
const channels = [
  ['线上', 55],
  ['门店', 30],
  ['代理', 15],
] as const;

interface Order {
  id: number;
  no: string;
  customerId: number;
  date: string;
  status: string;
  channel: string;
}
interface Item {
  id: number;
  orderId: number;
  productId: number;
  qty: number;
  price: number;
  discount: number;
  amount: number;
}
const orders: Order[] = [];
const items: Item[] = [];
const seqByMonth = new Map<string, number>();
const custPool = customers.map((c) => [c, c.weight] as const);
const prodPool = products.map((p) => [p, p.weight] as const);

const orderDates: Date[] = [];
for (let i = 0; i < 6000; i++) {
  // 越靠后的月份订单越多，并带一点季节波动
  let day = 0;
  for (;;) {
    day = int(0, days);
    const d = new Date(start + day * 86400000);
    const trend = 0.55 + 0.45 * (day / days);
    const season = 1 + 0.25 * Math.sin(((d.getUTCMonth() + 1) / 12) * Math.PI * 2 - 1);
    const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6 ? 0.6 : 1;
    if (rnd() < (trend * season * weekend) / 1.3) break;
  }
  orderDates.push(new Date(start + day * 86400000 + int(8 * 3600, 21 * 3600) * 1000));
}
orderDates.sort((a, b) => a.getTime() - b.getTime());

let itemId = 0;
orderDates.forEach((d, i) => {
  const ym = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}`;
  const seq = (seqByMonth.get(ym) ?? 0) + 1;
  seqByMonth.set(ym, seq);
  const order: Order = {
    id: i + 1,
    no: `SO${ym}${pad(seq, 4)}`,
    customerId: weighted(custPool).id,
    date: fmtDateTime(d),
    status: weighted(statuses),
    channel: weighted(channels),
  };
  orders.push(order);
  const lines = weighted([
    [1, 20],
    [2, 22],
    [3, 20],
    [4, 16],
    [5, 12],
    [6, 10],
  ] as const);
  const seen = new Set<number>();
  for (let k = 0; k < lines; k++) {
    const p = weighted(prodPool);
    if (seen.has(p.id)) continue;
    seen.add(p.id);
    const qty = p.price > 1000 ? int(1, 4) : int(1, 20);
    const price = Math.round(p.price * (0.95 + rnd() * 0.1) * 100) / 100;
    const discount = weighted([
      [0, 60],
      [0.05, 18],
      [0.1, 14],
      [0.2, 8],
    ] as const);
    items.push({ id: ++itemId, orderId: order.id, productId: p.id, qty, price, discount, amount: Math.round(qty * price * (1 - discount) * 100) / 100 });
  }
});

// ---- 第二张事实表：各地区月度销售目标
interface Target {
  id: number;
  regionId: number;
  month: string;
  amount: number;
}
const targets: Target[] = [];
let targetId = 0;
for (let m = 0; m < 22; m++) {
  const d = new Date(Date.UTC(2025, m, 1));
  regions.forEach((r, i) => {
    const base = regionWeights[i]! * 9000 * (0.6 + 0.4 * (m / 22));
    targets.push({ id: ++targetId, regionId: r[0], month: fmtDate(d), amount: Math.round((base * (0.9 + rnd() * 0.25)) / 100) * 100 });
  });
}

// ---- 输出
type Kind = 'mssql' | 'mysql';
const lit = (kind: Kind, v: string | number | boolean | null): string => {
  if (v === null) return 'NULL';
  if (typeof v === 'number') return String(v);
  if (typeof v === 'boolean') return v ? '1' : '0';
  const s = v.replace(/'/g, "''");
  return kind === 'mssql' ? `N'${s}'` : `'${s}'`;
};

function inserts(kind: Kind, table: string, rows: (string | number | boolean | null)[][], sep: string): string {
  const chunks: string[] = [];
  for (let i = 0; i < rows.length; i += 500) {
    const body = rows
      .slice(i, i + 500)
      .map((r) => `(${r.map((v) => lit(kind, v)).join(', ')})`)
      .join(',\n');
    chunks.push(`INSERT INTO ${table} VALUES\n${body};${sep}`);
  }
  return chunks.join('\n');
}

const data = {
  regions: regions.map((r) => [...r]),
  categories: categories.map((c) => [...c]),
  customers: customers.map((c) => [c.id, c.name, c.regionId, c.segment, c.createdAt]),
  products: products.map((p) => [p.id, p.name, p.categoryId, p.price, p.active]),
  orders: orders.map((o) => [o.id, o.no, o.customerId, o.date, o.status, o.channel]),
  order_items: items.map((i) => [i.id, i.orderId, i.productId, i.qty, i.price, i.discount, i.amount]),
  sales_targets: targets.map((t) => [t.id, t.regionId, t.month, t.amount]),
};
const order = ['regions', 'categories', 'customers', 'products', 'orders', 'order_items', 'sales_targets'] as const;

const viewBody = (o: string, c: string, r: string, i: string) => `
SELECT o.order_id, o.order_no, o.order_date, o.status, o.channel, c.customer_name, r.region_name,
       SUM(i.amount) AS total_amount, SUM(i.quantity) AS total_quantity
FROM ${o} o
JOIN ${i} i ON i.order_id = o.order_id
JOIN ${c} c ON c.customer_id = o.customer_id
LEFT JOIN ${r} r ON r.region_id = c.region_id
GROUP BY o.order_id, o.order_no, o.order_date, o.status, o.channel, c.customer_name, r.region_name`;

// SQL Server
const mssql = `SET NOCOUNT ON;
DROP VIEW IF EXISTS dbo.v_order_summary;
DROP TABLE IF EXISTS dbo.sales_targets, dbo.order_items, dbo.orders, dbo.products, dbo.customers, dbo.categories, dbo.regions;
GO
CREATE TABLE dbo.regions (region_id int NOT NULL PRIMARY KEY, region_name nvarchar(20) NOT NULL, zone nvarchar(10) NOT NULL);
CREATE TABLE dbo.categories (category_id int NOT NULL PRIMARY KEY, category_name nvarchar(20) NOT NULL);
CREATE TABLE dbo.customers (customer_id int NOT NULL PRIMARY KEY, customer_name nvarchar(60) NOT NULL,
  region_id int NULL REFERENCES dbo.regions(region_id), segment nvarchar(10) NOT NULL, created_at date NOT NULL);
CREATE TABLE dbo.products (product_id int NOT NULL PRIMARY KEY, product_name nvarchar(60) NOT NULL,
  category_id int NOT NULL REFERENCES dbo.categories(category_id), unit_price decimal(10,2) NOT NULL, is_active bit NOT NULL);
CREATE TABLE dbo.orders (order_id int NOT NULL PRIMARY KEY, order_no varchar(20) NOT NULL,
  customer_id int NOT NULL REFERENCES dbo.customers(customer_id), order_date datetime2(0) NOT NULL,
  status nvarchar(10) NOT NULL, channel nvarchar(10) NOT NULL);
CREATE TABLE dbo.order_items (item_id int NOT NULL PRIMARY KEY, order_id int NOT NULL REFERENCES dbo.orders(order_id),
  product_id int NOT NULL REFERENCES dbo.products(product_id), quantity int NOT NULL, unit_price decimal(10,2) NOT NULL,
  discount decimal(4,2) NOT NULL, amount decimal(12,2) NOT NULL);
CREATE TABLE dbo.sales_targets (target_id int NOT NULL PRIMARY KEY, region_id int NOT NULL REFERENCES dbo.regions(region_id),
  target_month date NOT NULL, target_amount decimal(14,2) NOT NULL);
CREATE INDEX ix_orders_customer ON dbo.orders(customer_id);
CREATE INDEX ix_items_order ON dbo.order_items(order_id);
CREATE INDEX ix_items_product ON dbo.order_items(product_id);
${mssqlCommentSql()}
GO
${order.map((t) => inserts('mssql', `dbo.${t}`, data[t], '\nGO')).join('\n')}
CREATE VIEW dbo.v_order_summary AS${viewBody('dbo.orders', 'dbo.customers', 'dbo.regions', 'dbo.order_items')};
GO
`;

// MySQL
const mysql = `SET NAMES utf8mb4;
SET FOREIGN_KEY_CHECKS = 0;
DROP VIEW IF EXISTS v_order_summary;
DROP TABLE IF EXISTS sales_targets, order_items, orders, products, customers, categories, regions;
SET FOREIGN_KEY_CHECKS = 1;
CREATE TABLE regions (region_id int NOT NULL PRIMARY KEY, region_name varchar(20) NOT NULL, zone varchar(10) NOT NULL) ENGINE=InnoDB;
CREATE TABLE categories (category_id int NOT NULL PRIMARY KEY, category_name varchar(20) NOT NULL) ENGINE=InnoDB;
CREATE TABLE customers (customer_id int NOT NULL PRIMARY KEY, customer_name varchar(60) NOT NULL, region_id int NULL,
  segment varchar(10) NOT NULL COMMENT '客户类型', created_at date NOT NULL,
  CONSTRAINT fk_customers_region FOREIGN KEY (region_id) REFERENCES regions(region_id)) ENGINE=InnoDB;
CREATE TABLE products (product_id int NOT NULL PRIMARY KEY, product_name varchar(60) NOT NULL, category_id int NOT NULL,
  unit_price decimal(10,2) NOT NULL, is_active tinyint(1) NOT NULL,
  CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(category_id)) ENGINE=InnoDB;
CREATE TABLE orders (order_id int NOT NULL PRIMARY KEY, order_no varchar(20) NOT NULL, customer_id int NOT NULL,
  order_date datetime NOT NULL, status varchar(10) NOT NULL, channel varchar(10) NOT NULL COMMENT '销售渠道',
  CONSTRAINT fk_orders_customer FOREIGN KEY (customer_id) REFERENCES customers(customer_id)) ENGINE=InnoDB;
CREATE TABLE order_items (item_id int NOT NULL PRIMARY KEY, order_id int NOT NULL, product_id int NOT NULL, quantity int NOT NULL,
  unit_price decimal(10,2) NOT NULL, discount decimal(4,2) NOT NULL COMMENT '折扣率', amount decimal(12,2) NOT NULL COMMENT '成交金额（已扣折扣）',
  CONSTRAINT fk_items_order FOREIGN KEY (order_id) REFERENCES orders(order_id),
  CONSTRAINT fk_items_product FOREIGN KEY (product_id) REFERENCES products(product_id)) ENGINE=InnoDB;
CREATE TABLE sales_targets (target_id int NOT NULL PRIMARY KEY, region_id int NOT NULL, target_month date NOT NULL,
  target_amount decimal(14,2) NOT NULL,
  CONSTRAINT fk_targets_region FOREIGN KEY (region_id) REFERENCES regions(region_id)) ENGINE=InnoDB;
${mysqlCommentSql()}
${order.map((t) => inserts('mysql', t, data[t], '')).join('\n')}
CREATE VIEW v_order_summary AS${viewBody('orders', 'customers', 'regions', 'order_items')};
`;

writeFileSync(join(outDir, 'sample-mssql.sql'), `﻿${mssql}`, 'utf8');
writeFileSync(join(outDir, 'sample-mysql.sql'), mysql, 'utf8');
console.log(
  `已生成：regions ${regions.length}、categories ${categories.length}、customers ${customers.length}、products ${products.length}、` +
    `orders ${orders.length}、order_items ${items.length}、sales_targets ${targets.length}`,
);
