// 在「示例销售库」（假数据）上生成一份示例报表，把各种视觉对象都摆出来，方便第一次打开就能看到效果。
// 重复执行会覆盖同名的示例报表，不影响其他报表。
//   node scripts/seed-sample-report.ts            # 默认用 SQL Server 示例库
//   node scripts/seed-sample-report.ts mysql      # 改用 MySQL 示例库
import { randomBytes } from 'node:crypto';
import { newId } from '../server/src/crypto.ts';
import { closeAllDrivers, driverFor, tableKey } from '../server/src/db/drivers.ts';
import { getStore } from '../server/src/store.ts';
import type { Agg, FieldRef, FlowRule, LinkDef, LinkSide, MeasureDef, ModelDoc, ModelTable, Page, Relationship, ReportDoc, Visual, VisualType, WellItem } from '../shared/types.ts';

const kind = process.argv[2] === 'mysql' ? 'mysql' : 'mssql';
const envVar = kind === 'mysql' ? 'CUSTOMCHARTS_TEST_MYSQL' : 'CUSTOMCHARTS_TEST_MSSQL';
const NAME = kind === 'mysql' ? '示例销售看板（MySQL）' : '示例销售看板';

const store = getStore();
const ds = store.listDataSources().find((d) => d.mode === 'env' && d.envVar === envVar);
if (!ds) {
  console.log(`没有找到示例数据源（环境变量 ${envVar}），请先运行 npm run testdb 和 node scripts/seed-datasources.ts`);
  process.exit(1);
}

const TABLE_LABELS: Record<string, string> = {
  regions: '地区',
  categories: '品类',
  customers: '客户',
  products: '商品',
  orders: '订单',
  order_items: '订单明细',
  sales_targets: '销售目标',
};
const COLUMN_LABELS: Record<string, string> = {
  region_name: '地区',
  zone: '大区',
  category_name: '品类',
  customer_name: '客户名称',
  segment: '客户类型',
  created_at: '建档日期',
  product_name: '商品',
  unit_price: '单价',
  is_active: '在售',
  order_no: '订单号',
  order_date: '下单日期',
  status: '订单状态',
  channel: '渠道',
  quantity: '数量',
  discount: '折扣',
  amount: '销售额',
  target_month: '目标月份',
  target_amount: '目标金额',
};
const POSITIONS: Record<string, [number, number]> = {
  order_items: [420, 220],
  orders: [760, 80],
  products: [80, 80],
  categories: [80, 380],
  customers: [760, 360],
  regions: [1100, 420],
  sales_targets: [1100, 140],
};

const uid = (p: string) => `${p}_${randomBytes(4).toString('hex')}`;
const tid = (name: string) => `t_${name}`;
const f = (table: string, column: string): FieldRef => ({ table: tid(table), column });
const dim = (table: string, column: string, extra: Partial<WellItem> = {}): WellItem => ({ id: uid('i'), kind: 'column', field: f(table, column), ...extra });
const val = (table: string, column: string, agg: Agg, extra: Partial<WellItem> = {}): WellItem => ({ id: uid('i'), kind: 'column', field: f(table, column), agg, ...extra });
const ms = (measureId: string, extra: Partial<WellItem> = {}): WellItem => ({ id: uid('i'), kind: 'measure', measureId, ...extra });

const driver = await driverFor(ds);
const all = await driver.listTables();
const picked = all.filter((t) => t.name in TABLE_LABELS);
if (picked.length !== 7) {
  console.log('示例库里的表不全，请重新运行 npm run testdb');
  process.exit(1);
}
const columns = await driver.listColumns(picked);
const fks = await driver.listForeignKeys();
await closeAllDrivers();

const tables: ModelTable[] = picked.map((t) => ({
  id: tid(t.name),
  schema: t.schema,
  name: t.name,
  kind: t.kind,
  label: TABLE_LABELS[t.name],
  estRows: t.estRows,
  x: POSITIONS[t.name]![0],
  y: POSITIONS[t.name]![1],
  columns: (columns[tableKey(t)] ?? []).map((c) => ({ ...c, label: COLUMN_LABELS[c.name] })),
}));
const names = new Set(picked.map((t) => t.name));
const relationships: Relationship[] = fks
  .filter((k) => names.has(k.table) && names.has(k.refTable))
  .map((k) => ({ id: uid('rel'), fromTable: tid(k.table), fromColumn: k.column, fromCard: 'many', toTable: tid(k.refTable), toColumn: k.refColumn, toCard: 'one', active: true }));

const sales = { t: 'agg' as const, agg: 'sum' as const, field: f('order_items', 'amount') };
const orderCount = { t: 'agg' as const, agg: 'countDistinct' as const, field: f('orders', 'order_id') };
const target = { t: 'agg' as const, agg: 'sum' as const, field: f('sales_targets', 'target_amount') };
const measures: MeasureDef[] = [
  { id: 'm_orders', name: '订单数', table: tid('orders'), expr: orderCount },
  { id: 'm_aov', name: '客单价', table: tid('orders'), expr: { t: 'op', op: '/', a: sales, b: orderCount }, format: { decimals: 0, prefix: '¥' } },
  { id: 'm_rate', name: '目标完成率', table: tid('sales_targets'), expr: { t: 'op', op: '/', a: sales, b: target }, format: { percent: true, decimals: 1 } },
];
const model: ModelDoc = { tables, relationships, measures };

let z = 0;
const visual = (type: VisualType, x: number, y: number, w: number, h: number, wells: Record<string, WellItem[]>, more: Partial<Visual> = {}): Visual => ({
  id: uid('v'),
  type,
  x,
  y,
  w,
  h,
  z: ++z,
  wells,
  filters: [],
  format: {},
  ...more,
});
const amount = (extra: Partial<WellItem> = {}) => val('order_items', 'amount', 'sum', extra);

// ---------------------------------------------------------------- 第 1 页：销售总览
const top10 = amount();
const tableAmount = amount();
const overview: Page = {
  id: uid('p'),
  name: '销售总览',
  width: 1280,
  height: 720,
  filters: [],
  visuals: [
    visual('text', 24, 14, 520, 48, {}, { format: { text: { content: '销售总览', fontSize: 24 } } }),
    visual('slicer', 660, 8, 340, 70, { axis: [dim('orders', 'order_date', { grain: 'raw' })] }, { format: { slicer: { style: 'between' }, padding: 8, title: { fontSize: 12, bold: false } } }),
    visual('slicer', 1016, 8, 240, 70, { axis: [dim('orders', 'channel')] }, { format: { slicer: { orientation: 'horizontal', search: false }, padding: 8, title: { fontSize: 12, bold: false } } }),
    visual('card', 24, 88, 296, 104, { values: [amount()] }),
    visual('card', 336, 88, 296, 104, { values: [ms('m_orders')] }),
    visual('card', 648, 88, 296, 104, { values: [val('orders', 'customer_id', 'countDistinct', { label: '下单客户数' })] }),
    visual('card', 960, 88, 296, 104, { values: [ms('m_aov')] }),
    visual('line', 24, 208, 772, 244, { axis: [dim('orders', 'order_date', { grain: 'month', label: '月份' })], values: [amount()], legend: [dim('orders', 'channel')] }, { format: { title: { text: '各渠道每月销售额' }, line: { smooth: true } } }),
    visual('donut', 812, 208, 444, 244, { axis: [dim('categories', 'category_name')], values: [amount()] }, { format: { title: { text: '各品类销售额占比' } } }),
    visual('barClustered', 24, 468, 380, 236, { axis: [dim('products', 'product_name')], values: [top10] }, { topN: { n: 8, itemId: top10.id, dir: 'top' }, format: { title: { text: '销售额最高的 8 个商品' }, labels: { show: true } } }),
    visual('combo', 420, 468, 420, 236, { axis: [dim('orders', 'order_date', { grain: 'quarter', label: '季度' })], values: [amount()], lineValues: [ms('m_orders')] }, { format: { title: { text: '每季度销售额与订单数' } } }),
    visual('table', 856, 468, 400, 236, { columns: [dim('regions', 'region_name'), tableAmount, ms('m_orders'), ms('m_aov')] }, { sort: { itemId: tableAmount.id, dir: 'desc' }, format: { table: { cond: { [tableAmount.id]: { type: 'bar' } } } } }),
  ],
};

// ---------------------------------------------------------------- 第 2 页：地区与目标
const matrixAmount = amount();
const regionPage: Page = {
  id: uid('p'),
  name: '地区与目标',
  width: 1280,
  height: 720,
  filters: [],
  visuals: [
    visual('columnClustered', 24, 16, 616, 330, { axis: [dim('regions', 'region_name')], values: [amount(), val('sales_targets', 'target_amount', 'sum')] }, { format: { title: { text: '各地区销售额与目标' } } }),
    visual('gauge', 656, 16, 288, 330, { values: [amount()], target: [val('sales_targets', 'target_amount', 'sum')] }, { format: { title: { text: '销售额对比目标' } } }),
    visual('card', 960, 16, 296, 157, { values: [ms('m_rate')] }),
    visual('card', 960, 189, 296, 157, { values: [val('sales_targets', 'target_amount', 'sum')] }),
    visual(
      'matrix',
      24,
      362,
      720,
      342,
      { rows: [dim('regions', 'zone'), dim('regions', 'region_name')], columns: [dim('orders', 'channel')], values: [matrixAmount] },
      { format: { table: { cond: { [matrixAmount.id]: { type: 'scale' } } }, title: { show: true, text: '大区 / 地区 × 渠道' } } },
    ),
    visual('treemap', 760, 362, 496, 342, { axis: [dim('categories', 'category_name'), dim('products', 'product_name')], values: [amount()] }, { format: { title: { text: '品类和商品的销售额构成' } } }),
  ],
};

// ---------------------------------------------------------------- 第 3 页：更多图表
const morePage: Page = {
  id: uid('p'),
  name: '更多图表',
  width: 1280,
  height: 720,
  filters: [],
  visuals: [
    visual(
      'scatter',
      24,
      16,
      600,
      336,
      { axis: [dim('products', 'product_name')], x: [val('order_items', 'quantity', 'sum')], y: [amount()], size: [val('products', 'unit_price', 'avg')], legend: [dim('categories', 'category_name')] },
      { format: { title: { text: '商品的销量与销售额（点越大单价越高）' } } },
    ),
    visual('funnel', 640, 16, 296, 336, { axis: [dim('orders', 'status')], values: [ms('m_orders')] }, { format: { title: { text: '各状态订单数' } } }),
    visual('pie', 952, 16, 304, 336, { axis: [dim('customers', 'segment')], values: [amount()] }, { format: { title: { text: '客户类型占比' }, legend: { position: 'bottom' } } }),
    visual('areaStacked', 24, 368, 600, 336, { axis: [dim('orders', 'order_date', { grain: 'month', label: '月份' })], values: [amount()], legend: [dim('categories', 'category_name')] }, { format: { title: { text: '各品类每月销售额（堆积）' } } }),
    visual('bar100', 640, 368, 296, 336, { axis: [dim('regions', 'zone')], values: [amount()], legend: [dim('orders', 'channel')] }, { format: { title: { text: '各大区的渠道构成' } } }),
    visual('slicer', 952, 368, 304, 336, { axis: [dim('categories', 'category_name')] }, { format: { slicer: { selectAll: true } } }),
  ],
};

// ---------------------------------------------------------------- 第 4 页：订单流程（流程卡片 + 连线，和图表放在同一页）
const RED = '#e34948';
const GREEN = '#1baf7a';
interface CardOpts {
  status?: string;
  icon?: string;
  stroke?: string;
  shape?: string;
  rules?: FlowRule[];
  /** 说明里显示销售额 */
  amount?: boolean;
  w?: number;
  h?: number;
}
const flowCard = (x: number, y: number, title: string, o: CardOpts = {}): Visual =>
  visual(
    'flowCard',
    x,
    y,
    o.w ?? 184,
    o.h ?? 104,
    { values: [ms('m_orders')], ...(o.amount ? { sub: [amount()] } : {}) },
    {
      filters: o.status ? [{ id: uid('f'), field: f('orders', 'status'), op: 'in', values: [o.status] }] : [],
      format: {
        flow: {
          shape: o.shape,
          stroke: o.stroke,
          iconPos: 'left',
          icon: o.icon ? { show: true, name: o.icon, color: o.stroke } : undefined,
          title: { text: title },
          sub: o.amount ? { text: '销售额' } : undefined,
          rules: o.rules,
        },
      },
    },
  );
/** 只写字、不绑数据的卡片 */
const noteCard = (x: number, y: number, w: number, h: number, title: string, flow: Record<string, unknown> = {}): Visual =>
  visual('flowCard', x, y, w, h, {}, { format: { flow: { title: { text: title }, ...flow } } });
const link = (from: Visual, fromSide: LinkSide, to: Visual, toSide: LinkSide, more: Partial<LinkDef> = {}): LinkDef => ({
  id: uid('l'),
  from: { id: from.id, side: fromSide },
  to: { id: to.id, side: toSide },
  ...more,
});

const cAll = flowCard(40, 96, '全部订单', { icon: 'shopping-cart', amount: true });
const cUnpaid = flowCard(300, 96, '待付款', {
  status: '待付款',
  icon: 'hourglass',
  // 待付款的订单堆到 400 单以上就标红
  rules: [
    { id: uid('r'), op: 'gte', value: 400, target: 'stroke', color: RED },
    { id: uid('r'), op: 'gte', value: 400, target: 'main', color: RED },
  ],
});
const cPaid = noteCard(560, 96, 150, 104, '付款成功？', { shape: 'diamond' });
const cShipped = flowCard(800, 96, '已发货', { status: '已发货', icon: 'truck', amount: true });
const cDone = flowCard(1056, 96, '已完成', { status: '已完成', icon: 'circle-check', stroke: GREEN, amount: true });
const cCancel = flowCard(543, 264, '已取消', { status: '已取消', icon: 'circle-x' });
const navOverview = noteCard(800, 284, 184, 44, '看销售总览', { shape: 'pill', link: overview.id, title: { text: '看销售总览', fontSize: 13, bold: false } });
const navRegion = noteCard(1056, 284, 184, 44, '看地区与目标', { shape: 'pill', link: regionPage.id, title: { text: '看地区与目标', fontSize: 13, bold: false } });
const flowAmount = amount();
const flowPage: Page = {
  id: uid('p'),
  name: '订单流程',
  width: 1280,
  height: 720,
  filters: [],
  visuals: [
    visual('text', 24, 14, 760, 48, {}, { format: { text: { content: '订单流程', fontSize: 24 } } }),
    cAll,
    cUnpaid,
    cPaid,
    cShipped,
    cDone,
    cCancel,
    navOverview,
    navRegion,
    visual('columnClustered', 24, 396, 760, 304, { axis: [dim('orders', 'order_date', { grain: 'month', label: '月份' })], values: [ms('m_orders')] }, { format: { title: { text: '每月订单数（点右上角的下钻，可以从年看到季、月、日）' } } }),
    visual('table', 800, 396, 456, 304, { columns: [dim('orders', 'status'), ms('m_orders'), flowAmount, ms('m_aov')] }, { sort: { itemId: flowAmount.id, dir: 'desc' }, format: { title: { show: true, text: '各状态的订单' } } }),
  ],
  links: [
    link(cAll, 'right', cUnpaid, 'left'),
    link(cUnpaid, 'right', cPaid, 'left'),
    link(cPaid, 'right', cShipped, 'left', { label: '是' }),
    link(cShipped, 'right', cDone, 'left', { label: '签收' }),
    link(cPaid, 'bottom', cCancel, 'top', { label: '否', dash: true }),
  ],
};

const doc: ReportDoc = { pages: [overview, regionPage, morePage, flowPage], theme: { mode: 'light', palette: 'default' }, filters: [] };

const existing = store.listReports().find((r) => r.name === NAME && r.createdBy === null);
const now = new Date().toISOString();
store.saveReport({
  id: existing?.id ?? newId('r'),
  name: NAME,
  datasourceId: ds.id,
  model,
  doc,
  rev: (existing?.rev ?? 0) + 1,
  updatedAt: now,
  createdBy: null,
  published: { name: NAME, model, doc },
  publishedRev: (existing?.rev ?? 0) + 1,
  publishedAt: now,
  visibility: 'all',
  viewerIds: [],
  allowExport: true,
});
store.close();
console.log(`已生成示例报表「${NAME}」：${doc.pages.length} 页、${doc.pages.reduce((n, p) => n + p.visuals.length, 0)} 个视觉对象（已发布给所有查看者）`);
