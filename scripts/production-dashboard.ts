import type { MeasureDef, NumberFormat, Page, ReportDoc, Visual, WellItem } from '../shared/types.ts';

export const productionDashboard = {
  id: 'r_production_design_review',
  menu: { name: '生产运营总览 · 样式样板', startPageId: 'overview', order: 0 },
};

export const productionGapMeasure: MeasureDef = {
  id: 'production_plan_gap',
  name: '距计划差额',
  table: 'production_orders',
  expr: {
    t: 'op', op: '-',
    a: { t: 'agg', agg: 'sum', field: { table: 'production_orders', column: 'planned_quantity' } },
    b: { t: 'agg', agg: 'sum', field: { table: 'production_orders', column: 'completed_quantity' } },
  },
  format: { unit: 'none', decimals: 0 },
};

const pageWidth = 1320;
const margin = 20;
const gutter = 12;
const contentWidth = pageWidth - margin * 2;
const canvas = '#f3f4f4';
const surface = '#ffffff';
const border = '#dce0df';
const ink = '#222a30';
const muted = '#505b63';
const actual = '#2a78d6';
const plan = '#eb6834';
const qualityColor = '#256abf';
const gapInk = '#85451e';
const precise = { unit: 'none', decimals: 0 } satisfies NumberFormat;
const compact = { unit: 'wan', decimals: 1, suffix: '件' } satisfies NumberFormat;
const categoryAxis = { fontSize: 14, labelColor: muted, rotate: 0, line: false };
const valueAxis = { fontSize: 13, labelColor: muted };

function field(table: string, column: string, label: string, agg: WellItem['agg'] = 'none', format?: NumberFormat): WellItem {
  return { id: `${table}_${column}`, kind: 'column', field: { table, column }, agg, label, format };
}

const month = field('calendar', 'month_label', '生产月份');
const department = field('departments', 'name', '制造部');
const completed = field('production_orders', 'completed_quantity', '实际产量', 'sum', precise);
const planned = field('production_orders', 'planned_quantity', '计划产量', 'sum', precise);
const defects = field('production_orders', 'defect_quantity', '不良数量', 'sum', precise);
const completion: WellItem = { id: 'completion', kind: 'measure', measureId: 'completion', label: '计划达成率' };
const defectRate: WellItem = { id: 'defect_rate', kind: 'measure', measureId: 'defect_rate', label: '不良率' };
const gap: WellItem = { id: 'plan_gap', kind: 'measure', measureId: productionGapMeasure.id, label: productionGapMeasure.name };
const gapExplanation = '距计划差额 = 计划产量 − 实际产量。正数表示未达计划，负数表示超额。';

function panel(id: string, type: Visual['type'], title: string, x: number, y: number, w: number, h: number, wells: Visual['wells'] = {}): Visual {
  return {
    id, type, x, y, w, h, z: 1, wells, filters: [],
    format: {
      title: { show: !!title, text: title, color: ink, fontSize: 17 },
      background: { color: surface },
      border: { color: border, radius: 8 },
      padding: 12,
    },
  };
}

function text(id: string, content: string, x: number, w: number, fontSize: number, color: string): Visual {
  return {
    ...panel(id, 'text', '', x, 12, w, 42),
    format: {
      title: { show: false }, background: { show: false }, border: { show: false }, padding: 0,
      text: { content, color, fontSize, bold: fontSize > 16, valign: 'middle' },
    },
  };
}

function departmentSlicer(id: string): Visual {
  const slicer = panel(id, 'slicer', '制造部筛选', 1068, 6, 232, 65, { axis: [department] });
  slicer.filters = [{ id: 'manufacturing_departments', field: { table: 'departments', column: 'id' }, op: 'in', values: [4, 5] }];
  return {
    ...slicer,
    format: {
      ...slicer.format,
      title: { ...slicer.format.title, color: muted, fontSize: 14 },
      padding: 3, border: { show: false }, background: { show: false },
      table: { fontSize: 15 },
      slicer: { style: 'dropdown', selectAll: true, search: false },
    },
  };
}

function masthead(id: string, title: string): Visual[] {
  return [
    text(`${id}_title`, title, margin, 180, 22, ink),
    text(`${id}_context`, '合成数据 · 2026.01.01–11.15（11 月未结束）', 202, 580, 15, muted),
    departmentSlicer(`${id}_department`),
  ];
}

function metrics(): Visual[] {
  const items = [
    { id: 'actual', item: { ...completed, format: compact }, width: 252 },
    { id: 'gap', item: { ...gap, format: compact }, width: 252 },
    { id: 'plan', item: { ...planned, format: compact }, width: 252 },
    { id: 'completion', item: completion, width: 238 },
    { id: 'quality', item: defectRate, width: 238 },
  ];
  let x = margin;
  return items.map(({ id, item, width }) => {
    const card = panel(`production_${id}`, 'card', item.label!, x, 74, width, 84, { values: [item] });
    x += width + gutter;
    const isGap = id === 'gap';
    if (isGap) card.description = gapExplanation;
    return {
      ...card,
      format: {
        ...card.format,
        title: { ...card.format.title, color: isGap ? gapInk : muted, fontSize: 14 },
        background: { color: isGap ? '#fcf5ec' : surface },
        border: { ...card.format.border, color: isGap ? '#e5d4bf' : border },
        card: { fontSize: id === 'actual' || isGap ? 30 : 27, labelShow: false, color: isGap ? gapInk : ink },
      },
    };
  });
}

function summaryTable(id: string, title: string, group: WellItem, y: number, height: number): Visual {
  const table = panel(id, 'table', title, margin, y, contentWidth, height, { columns: [group, completed, planned, gap, completion, defects, defectRate] });
  return {
    ...table,
    description: gapExplanation,
    sort: { itemId: group.id, dir: 'asc' },
    format: {
      ...table.format,
      table: { headerBg: '#eef0ef', headerColor: ink, rowHeight: 34, fontSize: 15, totals: false },
    },
  };
}

function gapChart(id: string, title: string, axis: WellItem, direction: 'horizontal' | 'vertical', x: number, y: number, w: number, h: number): Visual {
  const chart = panel(id, direction === 'horizontal' ? 'barClustered' : 'columnClustered', title, x, y, w, h, { axis: [axis], values: [gap] });
  return {
    ...chart,
    description: gapExplanation,
    sort: direction === 'vertical' ? { itemId: axis.id, dir: 'asc' } : undefined,
    format: {
      ...chart.format,
      colors: { series: { [gap.label!]: plan } },
      catAxis: categoryAxis,
      valAxis: { ...valueAxis, unit: 'wan', decimals: 1 },
      bar: { maxWidth: direction === 'horizontal' ? 20 : 24, radius: 3 },
    },
  };
}

export function productionDashboardDoc(): ReportDoc {
  const trend = panel('production_target_trend', 'combo', '每月实际产量与计划', margin, 170, 788, 408, { axis: [month], values: [completed], lineValues: [planned] });
  trend.sort = { itemId: month.id, dir: 'asc' };
  trend.format = {
    ...trend.format,
    colors: { series: { 实际产量: actual, 计划产量: plan } },
    legend: { show: true, position: 'top', fontSize: 14 },
    valAxis: { ...valueAxis, min: 0, unit: 'wan', decimals: 0 },
    val2Axis: { enabled: false },
    catAxis: categoryAxis,
    bar: { maxWidth: 29, radius: 4 },
    line: { width: 2, symbols: 'show', symbolSize: 8 },
  };
  trend.description = '蓝柱为实际产量，橙线为计划产量。两者共用纵轴，单位为万件。';

  const quality = panel('production_quality_trend', 'line', '每月不良率', 820, 170, 480, 204, { axis: [month], values: [defectRate] });
  quality.format = {
    ...quality.format,
    colors: { series: { 不良率: qualityColor } },
    legend: { show: false },
    valAxis: { ...valueAxis, min: 0, decimals: 1 },
    catAxis: categoryAxis,
    line: { width: 2, symbols: 'show', symbolSize: 8 },
  };
  quality.description = '不良率 = 不良数量 ÷ 实际产量，按月加权汇总。';

  const overview: Page = {
    id: 'overview', name: '生产总览', width: pageWidth, height: 770, background: canvas, filters: [],
    visuals: [
      ...masthead('overview', '生产运营总览'),
      ...metrics(),
      trend,
      quality,
      gapChart('production_department_gap', '各制造部距计划差额', department, 'horizontal', 820, 386, 480, 192),
      summaryTable('production_by_department', '制造部生产与质量', department, 590, 160),
    ],
  };
  const monthly: Page = {
    id: 'monthly', name: '月度明细', width: pageWidth, height: 762, background: canvas, filters: [],
    visuals: [
      ...masthead('monthly', '月度生产明细'),
      gapChart('production_month_gap', '每月距计划差额', month, 'vertical', margin, 74, contentWidth, 188),
      summaryTable('production_monthly_table', '月度产量与质量', month, 274, 468),
    ],
  };
  return { theme: { mode: 'light', palette: 'default' }, filters: [], pages: [overview, monthly] };
}
