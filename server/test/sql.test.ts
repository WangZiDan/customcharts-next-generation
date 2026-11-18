// 查询生成的单元测试：不连数据库，只核对三种方言生成的 SQL 文本和参数。
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { ModelDoc } from '../../shared/types.ts';
import { DIALECTS } from '../src/db/dialect.ts';
import { parseConnString } from '../src/db/connstring.ts';
import { QueryError, buildSql, chooseRoot } from '../src/engine/sql.ts';

const col = (name: string, dataType: 'number' | 'string' | 'datetime' = 'number', dbType = 'int') => ({ name, dbType, dataType, nullable: true });
const model: ModelDoc = {
  tables: [
    { id: 'items', schema: 's', name: 'order_items', kind: 'table', x: 0, y: 0, columns: [col('order_id'), col('product_id'), col('amount', 'number', 'decimal(12,2)'), col('qty')] },
    { id: 'orders', schema: 's', name: 'orders', kind: 'table', x: 0, y: 0, columns: [col('order_id'), col('customer_id'), col('order_date', 'datetime', 'datetime'), col('channel', 'string', 'varchar')] },
    { id: 'customers', schema: 's', name: 'customers', kind: 'table', x: 0, y: 0, columns: [col('customer_id'), col('name', 'string', 'varchar')] },
    { id: 'products', schema: 's', name: 'products', kind: 'table', x: 0, y: 0, columns: [col('product_id'), col('category', 'string', 'varchar')] },
    { id: 'lonely', schema: 's', name: 'lonely', kind: 'table', x: 0, y: 0, columns: [col('x')] },
  ],
  relationships: [
    { id: 'r1', fromTable: 'items', fromColumn: 'order_id', fromCard: 'many', toTable: 'orders', toColumn: 'order_id', toCard: 'one', active: true },
    { id: 'r2', fromTable: 'orders', fromColumn: 'customer_id', fromCard: 'many', toTable: 'customers', toColumn: 'customer_id', toCard: 'one', active: true },
    { id: 'r3', fromTable: 'items', fromColumn: 'product_id', fromCard: 'many', toTable: 'products', toColumn: 'product_id', toCard: 'one', active: true },
  ],
  measures: [],
};
const f = (table: string, column: string) => ({ table, column });

describe('查询生成', () => {
  it('沿多对一的方向直接 LEFT JOIN，三种方言的引号、占位符、行数限制各不相同', () => {
    const q = {
      root: 'items',
      dims: [{ key: 'd', field: f('customers', 'name') }],
      leaves: [{ agg: 'sum' as const, field: f('items', 'amount') }],
      filters: [{ id: 'x', field: f('orders', 'channel'), op: 'in' as const, values: ['a', 'b'] }],
      order: [{ kind: 'measure' as const, expr: { t: 'agg' as const, agg: 'sum' as const, field: f('items', 'amount') }, dir: 'desc' as const }],
      limit: 10,
    };
    const pg = buildSql(model, DIALECTS.postgres, q);
    assert.match(pg.sql, /^SELECT t2\."name" AS "d0", SUM\(t0\."amount"\) AS "m0" FROM "s"\."order_items" t0 LEFT JOIN "s"\."orders" t1 ON t1\."order_id" = t0\."order_id" LEFT JOIN "s"\."customers" t2 ON t2\."customer_id" = t1\."customer_id"/);
    assert.match(pg.sql, /WHERE t1\."channel" IN \(\$1, \$2\) GROUP BY t2\."name" ORDER BY SUM\(t0\."amount"\) DESC NULLS LAST LIMIT 10$/);
    assert.deepEqual(pg.params, ['a', 'b']);

    const ms = buildSql(model, DIALECTS.mssql, q);
    assert.match(ms.sql, /^SELECT TOP \(10\) t2\.\[name\] AS \[d0\], SUM\(t0\.\[amount\]\) AS \[m0\] FROM \[s\]\.\[order_items\] t0/);
    assert.match(ms.sql, /IN \(@p1, @p2\)/);
    assert.match(ms.sql, /ORDER BY CASE WHEN SUM\(t0\.\[amount\]\) IS NULL THEN 1 ELSE 0 END, SUM\(t0\.\[amount\]\) DESC$/);

    const my = buildSql(model, DIALECTS.mysql, q);
    assert.match(my.sql, /^SELECT t2\.`name` AS `d0`, SUM\(t0\.`amount`\) AS `m0` FROM `s`\.`order_items` t0/);
    assert.match(my.sql, /IN \(\?, \?\)/);
    assert.match(my.sql, /LIMIT 10$/);
  });

  it('往「多」的一端走时，那一支先收成 DISTINCT 子查询；带筛选时用内连接', () => {
    const base = { root: 'customers', leaves: [{ agg: 'count' as const, field: f('customers', 'customer_id') }], order: [], limit: 100 };
    const grouped = buildSql(model, DIALECTS.postgres, { ...base, dims: [{ key: 'd', field: f('products', 'category') }], filters: [] });
    assert.match(grouped.sql, /LEFT JOIN \(SELECT DISTINCT t1\."customer_id" AS "k", s0\."c0" AS "c0" FROM "s"\."orders" t1 LEFT JOIN \(SELECT DISTINCT t2\."order_id" AS "k", t3\."category" AS "c0" FROM "s"\."order_items" t2 LEFT JOIN "s"\."products" t3/);
    assert.match(grouped.sql, /GROUP BY s1\."c0"/);

    const filtered = buildSql(model, DIALECTS.postgres, { ...base, dims: [], filters: [{ id: 'x', field: f('products', 'category'), op: 'eq', values: ['鞋'] }] });
    assert.match(filtered.sql, /INNER JOIN \(SELECT DISTINCT t1\."customer_id" AS "k" FROM "s"\."orders" t1 INNER JOIN \(SELECT DISTINCT t2\."order_id" AS "k" FROM "s"\."order_items" t2 LEFT JOIN "s"\."products" t3 ON t3\."product_id" = t2\."product_id" WHERE t3\."category" = \$1\)/);
    assert.deepEqual(filtered.params, ['鞋']);
  });

  it('日期分组和日期范围', () => {
    const q = {
      root: 'orders',
      dims: [{ key: 'd', field: f('orders', 'order_date'), grain: 'month' as const }],
      leaves: [{ agg: 'count' as const, field: f('orders', 'order_id') }],
      filters: [{ id: 'x', field: f('orders', 'order_date'), op: 'between' as const, values: ['2026-01-01', '2026-03-31'] }],
      order: [{ kind: 'dim' as const, index: 0, dir: 'asc' as const }],
      limit: 50,
    };
    const pg = buildSql(model, DIALECTS.postgres, q);
    assert.match(pg.sql, /to_char\(t0\."order_date", 'YYYY-MM'\) AS "d0"/);
    // 截止日当天也要算进去：上界换成「小于后一天」
    assert.match(pg.sql, /t0\."order_date" >= \$1 AND t0\."order_date" < \$2/);
    assert.deepEqual(pg.params, ['2026-01-01', '2026-04-01']);

    const ms = buildSql(model, DIALECTS.mssql, q);
    assert.match(ms.sql, /CONVERT\(char\(7\), t0\.\[order_date\], 120\) AS \[d0\]/);
    assert.match(ms.sql, /COUNT_BIG\(t0\.\[order_id\]\)/);
    assert.deepEqual(ms.params, ['2026-01-01T00:00:00', '2026-04-01T00:00:00']);

    const my = buildSql(model, DIALECTS.mysql, q);
    assert.match(my.sql, /DATE_FORMAT\(t0\.`order_date`, '%Y-%m'\) AS `d0`/);
    assert.match(my.sql, /ORDER BY `d0` IS NULL, `d0` ASC LIMIT 50$/);
  });

  it('各种筛选条件', () => {
    const where = (filter: { op: any; values: any[] }, column = 'channel') => {
      const b = buildSql(model, DIALECTS.postgres, { root: 'orders', dims: [], leaves: [{ agg: 'count', field: f('orders', 'order_id') }], filters: [{ id: 'x', field: f('orders', column), ...filter }], order: [], limit: 1 });
      return { where: b.sql.split(' WHERE ')[1]?.replace(/ LIMIT 1$/, ''), params: b.params };
    };
    assert.deepEqual(where({ op: 'in', values: [null, 'a'] }), { where: '(t0."channel" IN ($1) OR t0."channel" IS NULL)', params: ['a'] });
    assert.deepEqual(where({ op: 'notIn', values: ['a'] }), { where: '(t0."channel" NOT IN ($1) OR t0."channel" IS NULL)', params: ['a'] });
    assert.deepEqual(where({ op: 'contains', values: ['50%_a'] }), { where: `t0."channel" ILIKE $1 ESCAPE '!'`, params: ['%50!%!_a%'] });
    assert.deepEqual(where({ op: 'isNull', values: [] }), { where: 't0."channel" IS NULL', params: [] });
    assert.deepEqual(where({ op: 'in', values: [''] }), { where: 't0."channel" IN ($1)', params: [''] });
    assert.deepEqual(where({ op: 'in', values: ['', null] }), { where: '(t0."channel" IN ($1) OR t0."channel" IS NULL)', params: [''] });
    assert.deepEqual(where({ op: 'notIn', values: ['', null] }), { where: '(t0."channel" NOT IN ($1) AND t0."channel" IS NOT NULL)', params: [''] });
    assert.equal(where({ op: 'eq', values: [''] }).where, undefined);
    assert.equal(where({ op: 'in', values: [''] }, 'customer_id').where, undefined);
    // 没选任何值 = 不筛选
    assert.equal(where({ op: 'in', values: [] }).where, undefined);
    // 数字列做文本匹配时先转成文本
    assert.match(where({ op: 'startsWith', values: ['12'] }, 'customer_id').where!, /CAST\(t0\."customer_id" AS text\) ILIKE/);
  });

  it('没有关联路径：分组字段报错，筛选条件被忽略并记下来', () => {
    assert.throws(
      () => buildSql(model, DIALECTS.postgres, { root: 'items', dims: [{ key: 'd', field: f('lonely', 'x') }], leaves: [{ agg: 'sum', field: f('items', 'amount') }], filters: [], order: [], limit: 1 }),
      (e) => e instanceof QueryError && /之间没有关联/.test(e.message),
    );
    const b = buildSql(model, DIALECTS.postgres, { root: 'items', dims: [], leaves: [{ agg: 'sum', field: f('items', 'amount') }], filters: [{ id: 'x', field: f('lonely', 'x'), op: 'eq', values: [1] }], order: [], limit: 1 });
    assert.equal(b.skipped.length, 1);
    assert.doesNotMatch(b.sql, /WHERE/);
  });

  it('模型里没有的表或字段一律拒绝（标识符只来自模型，并且按方言加引号）', () => {
    assert.throws(() => buildSql(model, DIALECTS.postgres, { root: 'items', dims: [{ key: 'd', field: f('items', 'amount"; DROP TABLE x; --') }], leaves: [], filters: [], order: [], limit: 1 }), QueryError);
    const evil: ModelDoc = { ...model, tables: [{ id: 'e', schema: 'a"b', name: 'c]d`e', kind: 'table', x: 0, y: 0, columns: [col('f"g')] }] };
    const q = { root: 'e', dims: [{ key: 'd', field: f('e', 'f"g') }], leaves: [], filters: [], order: [], limit: 1 };
    assert.match(buildSql(evil, DIALECTS.postgres, q).sql, /"a""b"\."c\]d`e" t0/);
    assert.match(buildSql(evil, DIALECTS.mssql, q).sql, /\[a"b\]\.\[c\]\]d`e\] t0/);
    assert.match(buildSql(evil, DIALECTS.mysql, q).sql, /`a"b`\.`c\]d``e` t0/);
  });

  it('只有分组没有汇总时，挑能到达其余各表的那张表当主表', () => {
    assert.equal(chooseRoot(model, ['customers', 'items']), 'items');
    assert.equal(chooseRoot(model, ['customers', 'orders']), 'orders');
    assert.equal(chooseRoot(model, ['customers']), 'customers');
  });
});

describe('连接串解析', () => {
  it('.NET 写法和 URL 写法', () => {
    const a = parseConnString('postgres', 'Host=db.example;Port=5433;Database=app;Username=reader;Password=p;w=1;SSL Mode=Require');
    assert.deepEqual({ host: a.host, port: a.port, database: a.database, user: a.user, ssl: a.ssl, trust: a.trustServerCertificate }, { host: 'db.example', port: 5433, database: 'app', user: 'reader', ssl: true, trust: true });
    const b = parseConnString('mssql', 'Server=tcp:10.0.0.5,1444;Initial Catalog=erp;User Id=u;Password=x;Encrypt=true;TrustServerCertificate=true');
    assert.deepEqual({ host: b.host, port: b.port, database: b.database, user: b.user, ssl: b.ssl, trust: b.trustServerCertificate }, { host: '10.0.0.5', port: 1444, database: 'erp', user: 'u', ssl: true, trust: true });
    const c = parseConnString('mssql', 'Data Source=.\\SQLEXPRESS;Database=erp;UID=u;PWD=x');
    assert.deepEqual({ host: c.host, instance: c.instance }, { host: 'localhost', instance: 'SQLEXPRESS' });
    const d = parseConnString('mysql', 'mysql://u:p%40ss@127.0.0.1:3307/shop');
    assert.deepEqual({ host: d.host, port: d.port, database: d.database, user: d.user, password: d.password }, { host: '127.0.0.1', port: 3307, database: 'shop', user: 'u', password: 'p@ss' });
  });
});
