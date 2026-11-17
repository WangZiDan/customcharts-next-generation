// 用本机的 SQL Server、MySQL 测试库（假数据）实测：读表结构、按连线生成查询、数字是否算对。
// 仅 CUSTOMCHARTS_TEST_DEDICATED=1 + 专用 customcharts_test 库启用；STRICT=1 时缺配置失败。
import assert from 'node:assert/strict';
import { after, before, describe, it } from 'node:test';
import type { DbKind, FilterDef, ModelDoc, Visual } from '../../shared/types.ts';
import type { Driver } from '../src/db/drivers.ts';
import { DIALECTS } from '../src/db/dialect.ts';
import { runSpec } from '../src/engine/run.ts';
import { queryVisual } from '../src/engine/visual.ts';
import { close, ctxOf, num, openTest, sampleModel } from './helpers.ts';

const f = (table: string, column: string) => ({ table, column });
const sum = (table: string, column: string) => ({ t: 'agg' as const, agg: 'sum' as const, field: f(table, column) });
const cnt = (table: string, column: string) => ({ t: 'agg' as const, agg: 'count' as const, field: f(table, column) });

for (const kind of ['mssql', 'mysql'] as DbKind[]) {
  describe(`${kind} 测试库`, () => {
    let driver: Driver | null = null;
    let model: ModelDoc;
    const d = () => DIALECTS[kind];
    const tbl = (name: string) => {
      const t = model.tables.find((x) => x.id === name)!;
      return d().table(t.schema, t.name);
    };
    const scalar = async (sql: string) => num((await driver!.query(sql)).rows[0]![0]);

    before(async () => {
      driver = await openTest(kind);
      if (driver) model = await sampleModel(driver);
    });
    after(async () => {
      await driver?.close();
    });

    it('读到表、视图、字段类型、备注和外键', async (t) => {
      if (!driver) return t.skip('没有测试库');
      assert.equal(model.tables.length, 8);
      assert.equal(model.tables.find((x) => x.id === 'v_order_summary')!.kind, 'view');
      const items = model.tables.find((x) => x.id === 'order_items')!;
      assert.equal(items.columns.find((c) => c.name === 'amount')!.dataType, 'number');
      assert.equal(items.columns.find((c) => c.name === 'amount')!.comment, '成交金额（已扣折扣）');
      const orders = model.tables.find((x) => x.id === 'orders')!;
      assert.equal(orders.columns.find((c) => c.name === 'order_date')!.dataType, 'datetime');
      assert.equal(orders.columns.find((c) => c.name === 'status')!.dataType, 'string');
      const customers = model.tables.find((x) => x.id === 'customers')!;
      assert.equal(customers.columns.find((c) => c.name === 'created_at')!.dataType, 'date');
      const products = model.tables.find((x) => x.id === 'products')!;
      assert.equal(products.columns.find((c) => c.name === 'is_active')!.dataType, 'boolean');
      assert.equal(model.relationships.length, 6);
    });

    it('跨三张表按地区汇总，合计等于明细表总和', async (t) => {
      if (!driver) return t.skip('没有测试库');
      const total = await scalar(`SELECT SUM(amount) FROM ${tbl('order_items')}`);
      const res = await runSpec(ctxOf(driver, model), {
        dims: [{ key: 'r', field: f('regions', 'region_name') }],
        measures: [{ key: 'm', expr: sum('order_items', 'amount') }],
        filters: [],
        order: [{ measure: 0, dir: 'desc' }],
        limit: 100,
      });
      // 8 个地区 + 没有地区的客户（空值）
      assert.equal(res.rows.length, 9);
      assert.ok(res.rows.some((r) => r[0] === null));
      assert.ok(close(res.rows.reduce((s, r) => s + num(r[1]), 0), total));
      // 按金额从大到小，空值之外应当是降序
      const vals = res.rows.map((r) => num(r[1]));
      assert.deepEqual(vals, [...vals].sort((a, b) => b - a));
    });

    it('往「多」的一端走时不会把数字放大', async (t) => {
      if (!driver) return t.skip('没有测试库');
      // 每个品类有多少个客户买过：客户 →(多) 订单 →(多) 明细 →(一) 商品 →(一) 品类
      const res = await runSpec(ctxOf(driver, model), {
        dims: [{ key: 'c', field: f('categories', 'category_name') }],
        measures: [{ key: 'm', expr: cnt('customers', 'customer_id') }],
        filters: [],
        order: [{ dim: 0, dir: 'asc' }],
        limit: 100,
      });
      const expected = await driver.query(
        `SELECT c.category_name, COUNT(DISTINCT o.customer_id)
         FROM ${tbl('order_items')} i
         JOIN ${tbl('orders')} o ON o.order_id = i.order_id
         JOIN ${tbl('products')} p ON p.product_id = i.product_id
         JOIN ${tbl('categories')} c ON c.category_id = p.category_id
         GROUP BY c.category_name`,
      );
      const want = new Map(expected.rows.map((r) => [String(r[0]), num(r[1])]));
      const got = res.rows.filter((r) => r[0] !== null);
      assert.equal(got.length, want.size);
      for (const r of got) assert.equal(num(r[1]), want.get(String(r[0])));
      // 所有品类加起来一定大于客户总数（一个客户会买多个品类），但每个品类都不超过客户总数
      const customers = await scalar(`SELECT COUNT(*) FROM ${tbl('customers')}`);
      for (const r of got) assert.ok(num(r[1]) <= customers);
    });

    it('筛选落在「多」的一端时按「存在」来筛', async (t) => {
      if (!driver) return t.skip('没有测试库');
      // 买过品类 1 的客户数
      const filters: FilterDef[] = [{ id: 'x', field: f('products', 'category_id'), op: 'in', values: [1] }];
      const res = await runSpec(ctxOf(driver, model), { dims: [], measures: [{ key: 'm', expr: cnt('customers', 'customer_id') }], filters, order: [], limit: 1 });
      const want = await scalar(
        `SELECT COUNT(DISTINCT o.customer_id) FROM ${tbl('order_items')} i
         JOIN ${tbl('orders')} o ON o.order_id = i.order_id
         JOIN ${tbl('products')} p ON p.product_id = i.product_id WHERE p.category_id = 1`,
      );
      assert.equal(num(res.rows[0]![0]), want);
    });

    it('两张事实表（销售额、销售目标）按地区合并，并能算完成率', async (t) => {
      if (!driver) return t.skip('没有测试库');
      const res = await runSpec(ctxOf(driver, model), {
        dims: [{ key: 'r', field: f('regions', 'region_name') }],
        measures: [
          { key: 'a', expr: sum('order_items', 'amount') },
          { key: 'b', expr: sum('sales_targets', 'target_amount') },
          { key: 'c', expr: { t: 'op', op: '/', a: sum('order_items', 'amount'), b: sum('sales_targets', 'target_amount') } },
        ],
        filters: [],
        order: [{ dim: 0, dir: 'asc' }],
        limit: 100,
      });
      const targets = await scalar(`SELECT SUM(target_amount) FROM ${tbl('sales_targets')}`);
      const sales = await scalar(`SELECT SUM(amount) FROM ${tbl('order_items')}`);
      assert.ok(close(res.rows.reduce((s, r) => s + num(r[2] ?? 0), 0), targets));
      assert.ok(close(res.rows.reduce((s, r) => s + num(r[1] ?? 0), 0), sales));
      const one = res.rows.find((r) => r[0] !== null && r[1] !== null && r[2] !== null)!;
      assert.ok(close(num(one[3]), num(one[1]) / num(one[2]), 1e-9));
    });

    it('日期按月分组、按日期范围筛选', async (t) => {
      if (!driver) return t.skip('没有测试库');
      const filters: FilterDef[] = [{ id: 'x', field: f('orders', 'order_date'), op: 'between', values: ['2026-01-01', '2026-03-31'] }];
      const res = await runSpec(ctxOf(driver, model), {
        dims: [{ key: 'm', field: f('orders', 'order_date'), grain: 'month' }],
        measures: [{ key: 'n', expr: cnt('orders', 'order_id') }],
        filters,
        order: [{ dim: 0, dir: 'asc' }],
        limit: 100,
      });
      assert.deepEqual(
        res.rows.map((r) => r[0]),
        ['2026-01', '2026-02', '2026-03'],
      );
      // 3 月 31 日当天的订单也要算进去
      const want = await scalar(`SELECT COUNT(*) FROM ${tbl('orders')} WHERE order_date >= '2026-01-01' AND order_date < '2026-04-01'`);
      assert.equal(
        res.rows.reduce((s, r) => s + num(r[1]), 0),
        want,
      );
      const quarter = await runSpec(ctxOf(driver, model), {
        dims: [{ key: 'q', field: f('orders', 'order_date'), grain: 'quarter' }],
        measures: [{ key: 'n', expr: cnt('orders', 'order_id') }],
        filters,
        order: [{ dim: 0, dir: 'asc' }],
        limit: 10,
      });
      assert.deepEqual(
        quarter.rows.map((r) => r[0]),
        ['2026-Q1'],
      );
    });

    it('文本包含、空值、排除等筛选', async (t) => {
      if (!driver) return t.skip('没有测试库');
      const count = async (filters: FilterDef[]) =>
        num((await runSpec(ctxOf(driver!, model), { dims: [], measures: [{ key: 'm', expr: cnt('customers', 'customer_id') }], filters, order: [], limit: 1 })).rows[0]![0]);
      assert.equal(await count([{ id: 'a', field: f('customers', 'region_id'), op: 'isNull', values: [] }]), 6);
      assert.equal(await count([{ id: 'a', field: f('customers', 'region_id'), op: 'in', values: [null, 1] }]), 6 + (await scalar(`SELECT COUNT(*) FROM ${tbl('customers')} WHERE region_id = 1`)));
      // 排除一个地区时，没有地区的客户要保留
      assert.equal(await count([{ id: 'a', field: f('regions', 'region_name'), op: 'notIn', values: ['华东'] }]), await scalar(`SELECT COUNT(*) FROM ${tbl('customers')} WHERE region_id IS NULL OR region_id <> 1`));
      assert.equal(await count([{ id: 'a', field: f('customers', 'customer_name'), op: 'contains', values: ['科技'] }]), await scalar(`SELECT COUNT(*) FROM ${tbl('customers')} WHERE customer_name LIKE '%科技%'`));
      // 通配符要当普通字符
      assert.equal(await count([{ id: 'a', field: f('customers', 'customer_name'), op: 'contains', values: ['%'] }]), 0);
    });

    it('视觉对象：带图例的柱形图取前 5 个分类', async (t) => {
      if (!driver) return t.skip('没有测试库');
      const visual: Visual = {
        id: 'v1',
        type: 'columnClustered',
        x: 0,
        y: 0,
        w: 400,
        h: 300,
        z: 1,
        wells: {
          axis: [{ id: 'a', kind: 'column', field: f('products', 'product_name') }],
          legend: [{ id: 'l', kind: 'column', field: f('orders', 'channel') }],
          values: [{ id: 'v', kind: 'column', field: f('order_items', 'amount'), agg: 'sum' }],
        },
        filters: [],
        topN: { n: 5, itemId: 'v', dir: 'top' },
        format: {},
      };
      const data = await queryVisual(ctxOf(driver, model), visual, []);
      const cats = [...new Set(data.main.rows.map((r) => r[0]))];
      assert.equal(cats.length, 5);
      assert.equal(data.main.fields.length, 3);
      const top = await driver.query(
        kind === 'mssql'
          ? `SELECT TOP (5) p.product_name FROM ${tbl('order_items')} i JOIN ${tbl('products')} p ON p.product_id = i.product_id GROUP BY p.product_name ORDER BY SUM(i.amount) DESC`
          : `SELECT p.product_name FROM ${tbl('order_items')} i JOIN ${tbl('products')} p ON p.product_id = i.product_id GROUP BY p.product_name ORDER BY SUM(i.amount) DESC LIMIT 5`,
      );
      assert.deepEqual(
        cats,
        top.rows.map((r) => r[0]),
      );
    });

    it('视觉对象：矩阵的小计和总计与明细对得上', async (t) => {
      if (!driver) return t.skip('没有测试库');
      const visual: Visual = {
        id: 'v2',
        type: 'matrix',
        x: 0,
        y: 0,
        w: 400,
        h: 300,
        z: 1,
        wells: {
          rows: [
            { id: 'r1', kind: 'column', field: f('regions', 'zone') },
            { id: 'r2', kind: 'column', field: f('regions', 'region_name') },
          ],
          columns: [{ id: 'c1', kind: 'column', field: f('orders', 'channel') }],
          values: [{ id: 'v', kind: 'column', field: f('order_items', 'amount'), agg: 'sum' }],
        },
        filters: [],
        format: {},
      };
      const data = await queryVisual(ctxOf(driver, model), visual, []);
      const sets = data.matrix!.sets;
      assert.equal(sets.length, 6);
      const grand = num(sets.find((s) => s.rowLevel === 0 && s.colLevel === 0)!.rows[0]![0]);
      const detail = sets.find((s) => s.rowLevel === 2 && s.colLevel === 1)!.rows.reduce((s, r) => s + num(r[3]), 0);
      const byZone = sets.find((s) => s.rowLevel === 1 && s.colLevel === 0)!.rows.reduce((s, r) => s + num(r[1]), 0);
      assert.ok(close(grand, detail));
      assert.ok(close(grand, byZone));
      assert.ok(close(grand, await scalar(`SELECT SUM(amount) FROM ${tbl('order_items')}`)));
    });

    it('视觉对象：表格合计行、卡片、切片器', async (t) => {
      if (!driver) return t.skip('没有测试库');
      const base = { x: 0, y: 0, w: 400, h: 300, z: 1, filters: [], format: {} };
      const table = await queryVisual(
        ctxOf(driver, model),
        {
          ...base,
          id: 't',
          type: 'table',
          wells: {
            columns: [
              { id: 'a', kind: 'column', field: f('orders', 'status') },
              { id: 'b', kind: 'column', field: f('order_items', 'quantity'), agg: 'sum' },
              { id: 'c', kind: 'column', field: f('order_items', 'unit_price'), agg: 'avg' },
            ],
          },
        },
        [],
      );
      assert.equal(table.main.rows.length, 4);
      assert.equal(num(table.totals![0]), await scalar(`SELECT SUM(quantity) FROM ${tbl('order_items')}`));
      assert.ok(close(num(table.totals![1]), await scalar(`SELECT AVG(CAST(unit_price AS ${kind === 'mssql' ? 'float' : 'decimal(20,6)'})) FROM ${tbl('order_items')}`), 0.001));

      const card = await queryVisual(
        ctxOf(driver, model),
        { ...base, id: 'c', type: 'card', wells: { values: [{ id: 'a', kind: 'column', field: f('orders', 'order_id'), agg: 'countDistinct' }] } },
        [{ id: 'x', field: f('orders', 'status'), op: 'in', values: ['已取消'] }],
      );
      assert.equal(num(card.main.rows[0]![0]), await scalar(`SELECT COUNT(*) FROM ${tbl('orders')} WHERE status = ${kind === 'mssql' ? "N'已取消'" : "'已取消'"}`));

      const slicer = await queryVisual(ctxOf(driver, model), { ...base, id: 's', type: 'slicer', wells: { axis: [{ id: 'a', kind: 'column', field: f('orders', 'channel') }] } }, []);
      assert.deepEqual(slicer.main.rows.map((r) => r[0]).sort(), ['代理', '线上', '门店'].sort());

      const range = await queryVisual(
        ctxOf(driver, model),
        { ...base, id: 's2', type: 'slicer', wells: { axis: [{ id: 'a', kind: 'column', field: f('customers', 'created_at') }] }, format: { slicer: { style: 'between' } } },
        [],
      );
      assert.match(String(range.main.rows[0]![0]), /^2023-/);
      assert.match(String(range.main.rows[0]![1]), /^2025-/);
    });

    it('没有连线的两张表会给出能看懂的提示', async (t) => {
      if (!driver) return t.skip('没有测试库');
      const lonely: ModelDoc = { ...model, relationships: [] };
      await assert.rejects(
        runSpec(ctxOf(driver, lonely), {
          dims: [{ key: 'r', field: f('regions', 'region_name') }],
          measures: [{ key: 'm', expr: sum('order_items', 'amount') }],
          filters: [],
          order: [],
          limit: 10,
        }),
        /之间没有关联/,
      );
    });

    it('流程卡片：主内容和说明各取一个数，卡片自己的筛选条件生效', async (t) => {
      if (!driver) return t.skip('没有测试库');
      const lit = (v: string) => (kind === 'mssql' ? `N'${v}'` : `'${v}'`);
      const card: Visual = {
        id: 'fc',
        type: 'flowCard',
        x: 0,
        y: 0,
        w: 180,
        h: 90,
        z: 1,
        wells: {
          values: [{ id: 'a', kind: 'column', field: f('orders', 'order_id'), agg: 'countDistinct' }],
          sub: [{ id: 'b', kind: 'column', field: f('order_items', 'amount'), agg: 'sum' }],
        },
        filters: [{ id: 'st', field: f('orders', 'status'), op: 'in', values: ['已发货'] }],
        format: {},
      };
      const res = await queryVisual(ctxOf(driver, model), card, []);
      assert.deepEqual(
        res.main.fields.map((x) => x.well),
        ['values', 'sub'],
      );
      assert.equal(num(res.main.rows[0]![0]), await scalar(`SELECT COUNT(*) FROM ${tbl('orders')} WHERE status = ${lit('已发货')}`));
      const amount = await scalar(`SELECT SUM(i.amount) FROM ${tbl('order_items')} i JOIN ${tbl('orders')} o ON o.order_id = i.order_id WHERE o.status = ${lit('已发货')}`);
      assert.ok(close(num(res.main.rows[0]![1]), amount));
    });

    it('下钻：日期一级一级往下，每一级的合计都等于上一级点中的那一项', async (t) => {
      if (!driver) return t.skip('没有测试库');
      const chart: Visual = {
        id: 'dr',
        type: 'columnClustered',
        x: 0,
        y: 0,
        w: 400,
        h: 300,
        z: 1,
        wells: {
          axis: [{ id: 'd', kind: 'column', field: f('orders', 'order_date'), grain: 'month', label: '月份' }],
          values: [{ id: 'm', kind: 'column', field: f('order_items', 'amount'), agg: 'sum' }],
        },
        filters: [],
        format: {},
      };
      const total = await scalar(`SELECT SUM(amount) FROM ${tbl('order_items')}`);
      const sumOf = (rows: unknown[][]) => rows.reduce((n, r) => n + num(r[1]), 0);

      // 不下钻：按月
      const flat = await queryVisual(ctxOf(driver, model), chart, []);
      assert.match(String(flat.main.rows[0]![0]), /^\d{4}-\d{2}$/);

      // 第 0 级：按年
      const years = await queryVisual(ctxOf(driver, model), chart, [], undefined, { drill: 0 });
      assert.deepEqual(
        years.main.rows.map((r) => String(r[0])),
        ['2025', '2026'],
      );
      assert.equal(years.main.fields[0]!.grain, 'year');
      assert.ok(close(sumOf(years.main.rows), total, 0.05));

      // 点 2025 年进入第 1 级：按季度，只有 2025 年的
      const y2025: FilterDef = { id: 'p0', field: f('orders', 'order_date'), grain: 'year', op: 'in', values: ['2025'] };
      const quarters = await queryVisual(ctxOf(driver, model), chart, [y2025], undefined, { drill: 1 });
      assert.equal(quarters.main.rows.length, 4);
      assert.ok(quarters.main.rows.every((r) => String(r[0]).startsWith('2025')));
      assert.ok(close(sumOf(quarters.main.rows), num(years.main.rows[0]![1]), 0.05));

      // 再点第一个季度进入第 2 级：按月，三个月
      const q1: FilterDef = { id: 'p1', field: f('orders', 'order_date'), grain: 'quarter', op: 'in', values: [quarters.main.rows[0]![0]!] };
      const months = await queryVisual(ctxOf(driver, model), chart, [y2025, q1], undefined, { drill: 2 });
      assert.deepEqual(
        months.main.rows.map((r) => String(r[0])),
        ['2025-01', '2025-02', '2025-03'],
      );
      assert.ok(close(sumOf(months.main.rows), num(quarters.main.rows[0]![1]), 0.05));
    });

    it('下钻：轴上放两个字段时，先看第一个，点进去看第二个', async (t) => {
      if (!driver) return t.skip('没有测试库');
      const chart: Visual = {
        id: 'dr2',
        type: 'barClustered',
        x: 0,
        y: 0,
        w: 400,
        h: 300,
        z: 1,
        wells: {
          axis: [
            { id: 'z', kind: 'column', field: f('regions', 'zone') },
            { id: 'r', kind: 'column', field: f('regions', 'region_name') },
          ],
          values: [{ id: 'm', kind: 'column', field: f('order_items', 'amount'), agg: 'sum' }],
        },
        filters: [],
        format: {},
      };
      const zones = await queryVisual(ctxOf(driver, model), chart, [], undefined, { drill: 0 });
      assert.equal(zones.main.fields.filter((x) => x.role === 'dim').length, 1);
      assert.equal(zones.main.fields[0]!.itemId, 'z');
      const first = zones.main.rows.find((r) => r[0] !== null)!;
      const inside = await queryVisual(ctxOf(driver, model), chart, [{ id: 'p0', field: f('regions', 'zone'), op: 'in', values: [first[0]!] }], undefined, { drill: 1 });
      assert.equal(inside.main.fields[0]!.itemId, 'r');
      assert.ok(inside.main.rows.length >= 1);
      assert.ok(close(inside.main.rows.reduce((n, r) => n + num(r[1]), 0), num(first[1]), 0.05));
    });

    it('导出表格：取到的是全部的行，不受画面上 1000 行的限制', async (t) => {
      if (!driver) return t.skip('没有测试库');
      const table: Visual = {
        id: 'ex',
        type: 'table',
        x: 0,
        y: 0,
        w: 400,
        h: 300,
        z: 1,
        wells: {
          columns: [
            { id: 'a', kind: 'column', field: f('orders', 'order_no') },
            { id: 'b', kind: 'column', field: f('order_items', 'amount'), agg: 'sum' },
          ],
        },
        filters: [],
        format: {},
      };
      const shown = await queryVisual(ctxOf(driver, model), table, []);
      assert.equal(shown.main.rows.length, 1000);
      assert.equal(shown.main.truncated, true);
      const all = await queryVisual(ctxOf(driver, model), table, [], undefined, { exportRows: true });
      assert.equal(all.main.rows.length, await scalar(`SELECT COUNT(*) FROM ${tbl('orders')}`));
      assert.equal(all.main.truncated, false);
    });

    it('只读：写操作会被数据库拒绝', async (t) => {
      if (!driver) return t.skip('没有测试库');
      await assert.rejects(driver.query(`DELETE FROM ${tbl('regions')} WHERE region_id = -1`));
    });
  });
}

describe('postgres 专用合成测试数据源', () => {
  it('能连上、能列出表和字段、能跑一条汇总', async (t) => {
    const driver = await openTest('postgres');
    if (!driver) return t.skip('没有环境变量');
    try {
      const tables = await driver.listTables();
      assert.ok(tables.length > 0);
      const first = tables.find((x) => x.kind === 'table') ?? tables[0]!;
      const cols = await driver.listColumns([first]);
      const list = Object.values(cols)[0] ?? [];
      assert.ok(list.length > 0);
      const model: ModelDoc = {
        tables: [{ id: 't', schema: first.schema, name: first.name, kind: first.kind, columns: list, x: 0, y: 0 }],
        relationships: [],
        measures: [],
      };
      const res = await runSpec(ctxOf(driver, model), {
        dims: [],
        measures: [{ key: 'n', expr: { t: 'agg', agg: 'count', field: { table: 't', column: list[0]!.name } } }],
        filters: [],
        order: [],
        limit: 1,
      });
      assert.equal(typeof res.rows[0]![0], 'number');
      // 会话是只读的
      await assert.rejects(driver.query('CREATE TEMP TABLE cc_probe (a int)'));
    } finally {
      await driver.close();
    }
  });
});
