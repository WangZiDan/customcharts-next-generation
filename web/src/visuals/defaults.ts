// 每种视觉对象的默认格式，以及格式面板里有哪些可调项。
// 报表里只保存和默认值不同的部分，所以以后调整默认值不会破坏已有报表。
import type { FlowRule, Visual, VisualType } from '../../../shared/types.ts';
import type { StatusRule } from '../../../shared/status-card.ts';
import { deepMerge } from './format.ts';

export const CARTESIAN: VisualType[] = ['columnClustered', 'columnStacked', 'column100', 'barClustered', 'barStacked', 'bar100', 'line', 'area', 'areaStacked', 'combo'];
export const BAR_LIKE: VisualType[] = ['columnClustered', 'columnStacked', 'column100', 'barClustered', 'barStacked', 'bar100', 'combo'];
export const LINE_LIKE: VisualType[] = ['line', 'area', 'areaStacked', 'combo'];
export const CHARTS: VisualType[] = [...CARTESIAN, 'pie', 'donut', 'scatter', 'bubble', 'funnel', 'treemap', 'gauge', 'heatmap', 'radar', 'waterfall', 'sankey', 'boxplot'];
export const isChart = (t: VisualType) => CHARTS.includes(t);

const BASE = {
  title: { show: true, text: '', fontSize: 14, color: undefined as string | undefined, bold: true, align: 'left' },
  background: { show: true, color: undefined as string | undefined },
  border: { show: true, color: undefined as string | undefined, width: 1, radius: 8 },
  shadow: false,
  padding: 12,
  legend: { show: true, position: 'top', fontSize: 12 },
  catAxis: { show: true, title: false, titleText: '', fontSize: 11, labelColor: undefined as string | undefined, rotate: 'auto', line: true },
  valAxis: { show: true, title: false, titleText: '', fontSize: 11, labelColor: undefined as string | undefined, min: null as number | null, max: null as number | null, grid: true, unit: 'auto', decimals: null as number | null, log: false },
  val2Axis: { enabled: true, show: true, min: null as number | null, max: null as number | null, unit: 'auto' },
  xAxis: { show: true, title: true, titleText: '', min: null as number | null, max: null as number | null, grid: false, unit: 'auto' },
  labels: { show: false, position: 'auto', fontSize: 11, color: undefined as string | undefined, unit: 'auto', decimals: null as number | null, content: 'percent' },
  colors: { byCategory: false, series: {} as Record<string, string> },
  bar: { radius: 4, maxWidth: 36 },
  line: { width: 2, smooth: false, step: false, symbols: 'auto', symbolSize: 7 },
  area: { opacity: 0.16 },
  pie: { inner: 0, outer: 72, rose: false, startAngle: 90, gap: 2, centerTotal: true },
  heatmap: { scale: 'theme', reverse: false, showScale: true, borderWidth: 1 },
  boxplot: { borderWidth: 2, width: 40 },
  sankey: { nodeWidth: 18, nodeGap: 12, opacity: 0.5 },
  waterfall: { barWidth: 0.6 },
  radar: { shape: 'polygon', fillOpacity: 0.12, lineWidth: 2, symbolSize: 5 },
  bubble: { minDiameter: 4, maxDiameter: 80, opacity: 0.7 },
  scatter: { size: 12, opacity: 0.78 },
  funnel: { gap: 3, sort: 'descending', align: 'center' },
  treemap: { gap: 2, labels: true },
  gauge: { min: 0, max: null as number | null, width: 16 },
  card: { fontSize: 36, color: undefined as string | undefined, align: 'left', labelShow: true, labelSize: 12 },
  status: { rules: [] as StatusRule[] },
  ranking: { direction: 'desc', count: 5, fontSize: 18, accent: undefined as string | undefined },
  multiCard: { columns: 0, fontSize: 22 },
  table: {
    fontSize: 12,
    rowHeight: 30,
    zebra: false,
    hLines: true,
    vLines: false,
    wrap: false,
    headerBg: undefined as string | undefined,
    headerColor: undefined as string | undefined,
    headerBold: true,
    totals: true,
    cond: {} as Record<string, { type: 'none' | 'scale' | 'bar'; color?: string }>,
  },
  matrix: { rowSubtotals: true, colSubtotals: true, rowTotal: true, colTotal: true },
  slicer: { style: 'list', single: false, selectAll: false, search: true, orientation: 'vertical' },
  text: { content: '', fontSize: 18, color: undefined as string | undefined, bold: true, align: 'left', valign: 'middle' },
  flow: {
    shape: 'round',
    fill: undefined as string | undefined,
    stroke: undefined as string | undefined,
    strokeWidth: 1.5,
    dash: false,
    radius: 10,
    shadow: false,
    align: 'center',
    valign: 'middle',
    iconPos: 'top',
    icon: { show: false, name: 'circle-check', size: 22, color: undefined as string | undefined },
    title: { show: true, text: '', fontSize: 14, color: undefined as string | undefined, bold: true },
    main: { show: true, text: '', fontSize: 24, color: undefined as string | undefined, bold: true },
    sub: { show: true, text: '', fontSize: 12, color: undefined as string | undefined },
    rules: [] as FlowRule[],
    /** 点击后跳到哪一页（页面的 id），空着就是不跳 */
    link: '',
  },
};

export type VisualFormat = typeof BASE;

const PER_TYPE: Partial<Record<VisualType, Record<string, any>>> = {
  pie: { labels: { show: true, content: 'percent' }, legend: { position: 'right' } },
  donut: { pie: { inner: 58 }, labels: { show: true, content: 'percent' }, legend: { position: 'right' } },
  funnel: { labels: { show: true, content: 'nameValue' }, legend: { show: false } },
  treemap: { labels: { show: true }, legend: { show: false } },
  line: { line: { symbols: 'auto' } },
  areaStacked: { area: { opacity: 0.32 } },
  card: { title: { show: false } },
  statusCard: { title: { show: false } },
  multiCard: { title: { show: false } },
  text: { title: { show: false }, background: { show: false }, border: { show: false } },
  gauge: { legend: { show: false } },
  bubble: { valAxis: { title: true } },
  scatter: { valAxis: { title: true } },
};

export function defaultFormat(type: VisualType): VisualFormat {
  return deepMerge(BASE, PER_TYPE[type]);
}

const DESKTOP_READER_FORMAT = { card: { fontSize: 30 }, table: { fontSize: 13 } };
const DESKTOP_READER_SLICER_FORMAT = { ...DESKTOP_READER_FORMAT, padding: 8 };

export function resolveFormat(visual: Pick<Visual, 'type' | 'format'>, desktopLightReader = false): VisualFormat {
  const defaults = defaultFormat(visual.type);
  if (!desktopLightReader) return deepMerge(defaults, visual.format);

  // Older visual specs stored the background color directly as a string.
  const background = visual.format?.background;
  const authored = typeof background === 'string' ? { ...visual.format, background: { color: background } } : visual.format;
  const readerFormat = visual.type === 'slicer' ? DESKTOP_READER_SLICER_FORMAT : DESKTOP_READER_FORMAT;
  return deepMerge(deepMerge(defaults, readerFormat), authored);
}

// ------------------------------------------------------------ 格式面板
type Opt = readonly [string, string];

export type Ctl =
  | { t: 'toggle' }
  | { t: 'text'; placeholder?: string }
  | { t: 'textarea'; placeholder?: string }
  | { t: 'number'; min?: number; max?: number; step?: number; suffix?: string; placeholder?: string }
  | { t: 'color' }
  | { t: 'select'; options: readonly Opt[] }
  | { t: 'seg'; options: readonly Opt[] }
  | { t: 'seriesColors' }
  | { t: 'condFormat' }
  | { t: 'icon' }
  | { t: 'flowRules' }
  | { t: 'statusRules' }
  | { t: 'pageLink' };

export interface FField {
  path: string;
  label: string;
  ctl: Ctl;
  when?: (f: VisualFormat, v: Visual) => boolean;
}

export interface FSection {
  id: string;
  label: string;
  /** 这个开关显示在小节标题右边 */
  toggle?: string;
  types?: VisualType[];
  when?: (v: Visual) => boolean;
  fields: FField[];
}

const UNITS: readonly Opt[] = [
  ['auto', '自动'],
  ['none', '无'],
  ['k', '千'],
  ['wan', '万'],
  ['m', '百万'],
  ['yi', '亿'],
];
const ALIGN: readonly Opt[] = [
  ['left', '左'],
  ['center', '中'],
  ['right', '右'],
];
const size = (label = '字号', min = 8, max = 72): FField['ctl'] => ({ t: 'number', min, max, suffix: 'px' });
const num = (o: Partial<Extract<Ctl, { t: 'number' }>> = {}): Ctl => ({ t: 'number', ...o });
const auto = (o: Partial<Extract<Ctl, { t: 'number' }>> = {}): Ctl => ({ t: 'number', placeholder: '自动', ...o });
void size;

const VALIGN: readonly Opt[] = [
  ['top', '上'],
  ['middle', '中'],
  ['bottom', '下'],
];

/** 流程卡片有自己的一套小节，不和图表共用 */
const FLOW_SECTIONS: FSection[] = [
  {
    id: 'flowShape',
    label: '形状与颜色',
    fields: [
      {
        path: 'flow.shape',
        label: '形状',
        ctl: {
          t: 'select',
          options: [
            ['round', '圆角矩形'],
            ['rect', '直角矩形'],
            ['pill', '胶囊'],
            ['diamond', '菱形'],
            ['ellipse', '椭圆'],
            ['parallelogram', '平行四边形'],
          ],
        },
      },
      { path: 'flow.fill', label: '底色', ctl: { t: 'color' } },
      { path: 'flow.stroke', label: '边框颜色', ctl: { t: 'color' } },
      { path: 'flow.strokeWidth', label: '边框粗细', ctl: num({ min: 0, max: 8, step: 0.5, suffix: 'px' }) },
      { path: 'flow.dash', label: '虚线边框', ctl: { t: 'toggle' } },
      { path: 'flow.radius', label: '圆角', ctl: num({ min: 0, max: 40, suffix: 'px' }), when: (f) => f.flow.shape === 'round' },
      { path: 'flow.shadow', label: '阴影', ctl: { t: 'toggle' } },
      { path: 'flow.align', label: '水平对齐', ctl: { t: 'seg', options: ALIGN } },
      { path: 'flow.valign', label: '垂直对齐', ctl: { t: 'seg', options: VALIGN } },
    ],
  },
  {
    id: 'flowIcon',
    label: '图标',
    toggle: 'flow.icon.show',
    fields: [
      { path: 'flow.icon.name', label: '', ctl: { t: 'icon' } },
      { path: 'flow.icon.size', label: '大小', ctl: num({ min: 10, max: 96, suffix: 'px' }) },
      { path: 'flow.icon.color', label: '颜色', ctl: { t: 'color' } },
      {
        path: 'flow.iconPos',
        label: '位置',
        ctl: {
          t: 'seg',
          options: [
            ['top', '文字上方'],
            ['left', '文字左侧'],
          ],
        },
      },
    ],
  },
  {
    id: 'flowTitle',
    label: '标题',
    toggle: 'flow.title.show',
    fields: [
      { path: 'flow.title.text', label: '文字', ctl: { t: 'textarea', placeholder: '也可以在画布上双击卡片直接输入' } },
      { path: 'flow.title.fontSize', label: '字号', ctl: num({ min: 8, max: 72, suffix: 'px' }) },
      { path: 'flow.title.color', label: '颜色', ctl: { t: 'color' } },
      { path: 'flow.title.bold', label: '加粗', ctl: { t: 'toggle' } },
    ],
  },
  {
    id: 'flowMain',
    label: '主内容',
    toggle: 'flow.main.show',
    fields: [
      { path: 'flow.main.text', label: '文字', ctl: { t: 'text', placeholder: '手写的内容' }, when: (_f, v) => !v.wells.values?.length },
      { path: 'flow.main.fontSize', label: '字号', ctl: num({ min: 8, max: 120, suffix: 'px' }) },
      { path: 'flow.main.color', label: '颜色', ctl: { t: 'color' } },
      { path: 'flow.main.bold', label: '加粗', ctl: { t: 'toggle' } },
    ],
  },
  {
    id: 'flowSub',
    label: '说明',
    toggle: 'flow.sub.show',
    fields: [
      { path: 'flow.sub.text', label: '文字', ctl: { t: 'text', placeholder: '绑了字段时，这里的字放在数字前面' } },
      { path: 'flow.sub.fontSize', label: '字号', ctl: num({ min: 8, max: 48, suffix: 'px' }) },
      { path: 'flow.sub.color', label: '颜色', ctl: { t: 'color' } },
    ],
  },
  { id: 'flowRules', label: '按数值变色', fields: [{ path: 'flow.rules', label: '', ctl: { t: 'flowRules' } }] },
  { id: 'flowLink', label: '点击跳转', fields: [{ path: 'flow.link', label: '跳到', ctl: { t: 'pageLink' } }] },
];

export const FORMAT_SECTIONS: FSection[] = [
  {
    id: 'text',
    label: '文本',
    types: ['text'],
    fields: [
      { path: 'text.content', label: '内容', ctl: { t: 'textarea', placeholder: '在这里输入文字' } },
      { path: 'text.fontSize', label: '字号', ctl: num({ min: 8, max: 120, suffix: 'px' }) },
      { path: 'text.color', label: '颜色', ctl: { t: 'color' } },
      { path: 'text.bold', label: '加粗', ctl: { t: 'toggle' } },
      { path: 'text.align', label: '水平对齐', ctl: { t: 'seg', options: ALIGN } },
      { path: 'text.valign', label: '垂直对齐', ctl: { t: 'seg', options: [['top', '上'], ['middle', '中'], ['bottom', '下']] } },
    ],
  },
  {
    id: 'title',
    label: '标题',
    toggle: 'title.show',
    when: (v) => v.type !== 'text',
    fields: [
      { path: 'title.text', label: '文字', ctl: { t: 'text', placeholder: '自动（按字段生成）' } },
      { path: 'title.fontSize', label: '字号', ctl: num({ min: 8, max: 48, suffix: 'px' }) },
      { path: 'title.color', label: '颜色', ctl: { t: 'color' } },
      { path: 'title.bold', label: '加粗', ctl: { t: 'toggle' } },
      { path: 'title.align', label: '对齐', ctl: { t: 'seg', options: ALIGN } },
    ],
  },
  {
    id: 'legend',
    label: '图例',
    toggle: 'legend.show',
    types: [...CARTESIAN, 'pie', 'donut', 'scatter', 'bubble', 'funnel'],
    fields: [
      { path: 'legend.position', label: '位置', ctl: { t: 'seg', options: [['top', '上'], ['bottom', '下'], ['left', '左'], ['right', '右']] } },
      { path: 'legend.fontSize', label: '字号', ctl: num({ min: 8, max: 24, suffix: 'px' }) },
    ],
  },
  {
    id: 'catAxis',
    label: '类别轴',
    toggle: 'catAxis.show',
    types: CARTESIAN,
    fields: [
      { path: 'catAxis.fontSize', label: '标签字号', ctl: num({ min: 8, max: 24, suffix: 'px' }) },
      { path: 'catAxis.labelColor', label: '标签颜色', ctl: { t: 'color' } },
      { path: 'catAxis.rotate', label: '标签方向', ctl: { t: 'select', options: [['auto', '自动'], ['0', '水平'], ['30', '倾斜 30°'], ['45', '倾斜 45°'], ['90', '竖排']] } },
      { path: 'catAxis.line', label: '轴线', ctl: { t: 'toggle' } },
      { path: 'catAxis.title', label: '显示轴标题', ctl: { t: 'toggle' } },
      { path: 'catAxis.titleText', label: '轴标题', ctl: { t: 'text', placeholder: '自动' }, when: (f) => f.catAxis.title },
    ],
  },
  {
    id: 'xAxis',
    label: 'X 轴',
    toggle: 'xAxis.show',
    types: ['scatter', 'bubble'],
    fields: [
      { path: 'xAxis.min', label: '最小值', ctl: auto() },
      { path: 'xAxis.max', label: '最大值', ctl: auto() },
      { path: 'xAxis.unit', label: '显示单位', ctl: { t: 'select', options: UNITS } },
      { path: 'xAxis.grid', label: '网格线', ctl: { t: 'toggle' } },
      { path: 'xAxis.title', label: '显示轴标题', ctl: { t: 'toggle' } },
      { path: 'xAxis.titleText', label: '轴标题', ctl: { t: 'text', placeholder: '自动' }, when: (f) => f.xAxis.title },
    ],
  },
  {
    id: 'valAxis',
    label: '数值轴',
    toggle: 'valAxis.show',
    types: [...CARTESIAN, 'scatter', 'bubble'],
    fields: [
      { path: 'valAxis.min', label: '最小值', ctl: auto() },
      { path: 'valAxis.max', label: '最大值', ctl: auto() },
      { path: 'valAxis.unit', label: '显示单位', ctl: { t: 'select', options: UNITS } },
      { path: 'valAxis.decimals', label: '小数位', ctl: auto({ min: 0, max: 6 }) },
      { path: 'valAxis.fontSize', label: '标签字号', ctl: num({ min: 8, max: 24, suffix: 'px' }) },
      { path: 'valAxis.labelColor', label: '标签颜色', ctl: { t: 'color' } },
      { path: 'valAxis.grid', label: '网格线', ctl: { t: 'toggle' } },
      { path: 'valAxis.log', label: '对数刻度', ctl: { t: 'toggle' } },
      { path: 'valAxis.title', label: '显示轴标题', ctl: { t: 'toggle' } },
      { path: 'valAxis.titleText', label: '轴标题', ctl: { t: 'text', placeholder: '自动' }, when: (f) => f.valAxis.title },
    ],
  },
  {
    id: 'val2Axis',
    label: '折线的数值轴',
    types: ['combo'],
    fields: [
      { path: 'val2Axis.enabled', label: '折线单独用右侧的轴', ctl: { t: 'toggle' } },
      { path: 'val2Axis.show', label: '显示右侧的轴', ctl: { t: 'toggle' }, when: (f) => f.val2Axis.enabled },
      { path: 'val2Axis.min', label: '最小值', ctl: auto(), when: (f) => f.val2Axis.enabled },
      { path: 'val2Axis.max', label: '最大值', ctl: auto(), when: (f) => f.val2Axis.enabled },
      { path: 'val2Axis.unit', label: '显示单位', ctl: { t: 'select', options: UNITS }, when: (f) => f.val2Axis.enabled },
    ],
  },
  {
    id: 'labels',
    label: '数据标签',
    toggle: 'labels.show',
    types: [...CARTESIAN, 'pie', 'donut', 'scatter', 'bubble', 'funnel', 'treemap', 'heatmap'],
    fields: [
      {
        path: 'labels.content',
        label: '内容',
        ctl: { t: 'select', options: [['percent', '百分比'], ['value', '数值'], ['name', '名称'], ['namePercent', '名称 + 百分比'], ['nameValue', '名称 + 数值']] },
        when: (_f, v) => ['pie', 'donut', 'funnel'].includes(v.type),
      },
      {
        path: 'labels.position',
        label: '位置',
        ctl: { t: 'select', options: [['auto', '自动'], ['outside', '外侧'], ['inside', '内侧']] },
        when: (_f, v) => !['treemap', 'scatter', 'bubble', 'heatmap'].includes(v.type),
      },
      { path: 'labels.fontSize', label: '字号', ctl: num({ min: 8, max: 32, suffix: 'px' }) },
      { path: 'labels.color', label: '颜色', ctl: { t: 'color' } },
      { path: 'labels.unit', label: '显示单位', ctl: { t: 'select', options: UNITS }, when: (_f, v) => !['scatter','bubble'].includes(v.type) },
      { path: 'labels.decimals', label: '小数位', ctl: auto({ min: 0, max: 6 }), when: (_f, v) => !['scatter','bubble'].includes(v.type) },
    ],
  },
  {
    id: 'colors',
    label: '数据颜色',
    types: CHARTS.filter((t) => t !== 'gauge' && t !== 'heatmap'),
    fields: [
      { path: 'colors.byCategory', label: '每个类别一种颜色', ctl: { t: 'toggle' }, when: (_f, v) => BAR_LIKE.includes(v.type) && !(v.wells.legend?.length) },
      { path: 'colors.series', label: '', ctl: { t: 'seriesColors' } },
    ],
  },
  {
    id: 'bar',
    label: '柱形',
    types: BAR_LIKE,
    fields: [
      { path: 'bar.radius', label: '圆角', ctl: num({ min: 0, max: 20, suffix: 'px' }) },
      { path: 'bar.maxWidth', label: '最大宽度', ctl: num({ min: 4, max: 200, suffix: 'px' }) },
    ],
  },
  {
    id: 'line',
    label: '线条',
    types: LINE_LIKE,
    fields: [
      { path: 'line.width', label: '线宽', ctl: num({ min: 1, max: 10, step: 0.5, suffix: 'px' }) },
      { path: 'line.smooth', label: '平滑曲线', ctl: { t: 'toggle' } },
      { path: 'line.step', label: '阶梯线', ctl: { t: 'toggle' } },
      { path: 'line.symbols', label: '数据点', ctl: { t: 'seg', options: [['auto', '自动'], ['show', '显示'], ['hide', '隐藏']] } },
      { path: 'line.symbolSize', label: '数据点大小', ctl: num({ min: 2, max: 24, suffix: 'px' }) },
      { path: 'area.opacity', label: '面积透明度', ctl: num({ min: 0, max: 1, step: 0.02 }), when: (_f, v) => v.type === 'area' || v.type === 'areaStacked' },
    ],
  },
  {
    id: 'pie',
    label: '扇区',
    types: ['pie', 'donut'],
    fields: [
      { path: 'pie.inner', label: '内径', ctl: num({ min: 0, max: 90, suffix: '%' }) },
      { path: 'pie.outer', label: '外径', ctl: num({ min: 20, max: 100, suffix: '%' }) },
      { path: 'pie.gap', label: '扇区间隙', ctl: num({ min: 0, max: 8, suffix: 'px' }) },
      { path: 'pie.startAngle', label: '起始角度', ctl: num({ min: 0, max: 360, suffix: '°' }) },
      { path: 'pie.rose', label: '玫瑰图（半径表示大小）', ctl: { t: 'toggle' } },
      { path: 'pie.centerTotal', label: '中心显示合计', ctl: { t: 'toggle' }, when: (f) => f.pie.inner >= 35 },
    ],
  },
  {
    id: 'heatmap',
    label: '热力图',
    types: ['heatmap'],
    fields: [
      { path: 'heatmap.scale', label: '色阶', ctl: { t: 'select', options: [['theme', '主题渐变'], ['blue', '蓝色渐变'], ['diverging', '蓝红发散']] } },
      { path: 'heatmap.reverse', label: '反转色阶', ctl: { t: 'toggle' } },
      { path: 'heatmap.showScale', label: '显示色标', ctl: { t: 'toggle' } },
      { path: 'heatmap.borderWidth', label: '单元格间隔', ctl: num({ min: 0, max: 4 }) },
    ],
  },
  {
    id: 'scatter',
    label: '数据点',
    types: ['scatter'],
    fields: [
      { path: 'scatter.size', label: '大小', ctl: num({ min: 2, max: 60, suffix: 'px' }) },
      { path: 'scatter.opacity', label: '不透明度', ctl: num({ min: 0.1, max: 1, step: 0.05 }) },
    ],
  },
  {
    id: 'bubble', label: '气泡面积', types: ['bubble'], fields: [
      { path: 'bubble.minDiameter', label: '最小可见直径', ctl: num({ min: 2, max: 24, suffix: 'px' }) },
      { path: 'bubble.maxDiameter', label: '最大直径', ctl: num({ min: 24, max: 120, suffix: 'px' }) },
      { path: 'bubble.opacity', label: '不透明度', ctl: num({ min: .1, max: 1, step: .05 }) },
    ],
  },
  {
    id: 'funnel',
    label: '漏斗',
    types: ['funnel'],
    fields: [
      { path: 'funnel.sort', label: '排列', ctl: { t: 'seg', options: [['descending', '从大到小'], ['ascending', '从小到大'], ['none', '按数据顺序']] } },
      { path: 'funnel.align', label: '对齐', ctl: { t: 'seg', options: ALIGN } },
      { path: 'funnel.gap', label: '层间隙', ctl: num({ min: 0, max: 20, suffix: 'px' }) },
    ],
  },
  {
    id: 'treemap',
    label: '色块',
    types: ['treemap'],
    fields: [{ path: 'treemap.gap', label: '间隙', ctl: num({ min: 0, max: 10, suffix: 'px' }) }],
  },
  {
    id: 'statusRules', label: '状态规则', types: ['statusCard'],
    fields: [{ path: 'status.rules', label: '', ctl: { t: 'statusRules' } }],
  },
  {
    id: 'ranking', label: '排名', types: ['rankingCard'], fields: [
      { path: 'ranking.direction', label: '方向', ctl: { t: 'select', options: [['desc', 'TOP · 从高到低'], ['asc', 'BOTTOM · 从低到高']] } },
      { path: 'ranking.count', label: '最多显示', ctl: num({ min: 1, max: 20, step: 1 }) },
      { path: 'ranking.fontSize', label: '数值字号', ctl: num({ min: 12, max: 32 }) },
      { path: 'ranking.accent', label: '强调色', ctl: { t: 'color' } },
    ],
  },
  {
    id: 'boxplot', label: '箱线', types: ['boxplot'], fields: [
      {path:'boxplot.borderWidth',label:'描边宽度',ctl:num({min:1,max:5})},
      {path:'boxplot.width',label:'最大箱宽',ctl:num({min:10,max:80})},
    ],
  },
  {
    id: 'sankey', label: '桑基', types: ['sankey'], fields: [
      {path:'sankey.nodeWidth',label:'节点宽度',ctl:num({min:8,max:40})},
      {path:'sankey.nodeGap',label:'节点间距',ctl:num({min:4,max:30})},
      {path:'sankey.opacity',label:'流向透明度',ctl:num({min:0.1,max:0.9,step:0.1})},
    ],
  },
  {
    id: 'waterfall', label: '瀑布', types: ['waterfall'], fields: [
      { path: 'waterfall.barWidth', label: '柱宽比例', ctl: num({ min: 0.2, max: 0.9, step: 0.1 }) },
    ],
  },
  {
    id: 'radar', label: '雷达', types: ['radar'], fields: [
      { path: 'radar.shape', label: '网格形状', ctl: { t: 'select', options: [['polygon', '多边形'], ['circle', '圆形']] } },
      { path: 'radar.fillOpacity', label: '填充透明度', ctl: num({ min: 0, max: 0.6, step: 0.05 }) },
      { path: 'radar.lineWidth', label: '线宽', ctl: num({ min: 1, max: 6 }) },
      { path: 'radar.symbolSize', label: '点大小', ctl: num({ min: 2, max: 12 }) },
    ],
  },
  {
    id: 'gauge',
    label: '仪表',
    types: ['gauge'],
    fields: [
      { path: 'gauge.min', label: '最小值', ctl: num() },
      { path: 'gauge.max', label: '最大值', ctl: auto({ placeholder: '自动（有目标值时用目标值）' }) },
      { path: 'gauge.width', label: '弧线粗细', ctl: num({ min: 4, max: 40, suffix: 'px' }) },
      { path: 'card.color', label: '数值颜色', ctl: { t: 'color' } },
    ],
  },
  {
    id: 'card',
    label: '数值',
    types: ['card', 'multiCard', 'trendKpi', 'progressCard', 'statusCard'],
    fields: [
      { path: 'card.fontSize', label: '数值字号', ctl: num({ min: 12, max: 160, suffix: 'px' }), when: (_f, v) => ['card', 'trendKpi', 'progressCard', 'statusCard'].includes(v.type) },
      { path: 'multiCard.fontSize', label: '数值字号', ctl: num({ min: 12, max: 80, suffix: 'px' }), when: (_f, v) => v.type === 'multiCard' },
      { path: 'multiCard.columns', label: '每行几个', ctl: auto({ min: 1, max: 12 }), when: (_f, v) => v.type === 'multiCard' },
      { path: 'card.color', label: '数值颜色', ctl: { t: 'color' } },
      { path: 'card.align', label: '对齐', ctl: { t: 'seg', options: ALIGN } },
      { path: 'card.labelShow', label: '显示名称', ctl: { t: 'toggle' } },
      { path: 'card.labelSize', label: '名称字号', ctl: num({ min: 8, max: 32, suffix: 'px' }), when: (f) => f.card.labelShow },
    ],
  },
  {
    id: 'table',
    label: '表格样式',
    types: ['table', 'matrix', 'parentChildTable'],
    fields: [
      { path: 'table.fontSize', label: '字号', ctl: num({ min: 9, max: 24, suffix: 'px' }) },
      { path: 'table.rowHeight', label: '行高', ctl: num({ min: 18, max: 80, suffix: 'px' }) },
      { path: 'table.zebra', label: '隔行底色', ctl: { t: 'toggle' } },
      { path: 'table.hLines', label: '横向分隔线', ctl: { t: 'toggle' } },
      { path: 'table.vLines', label: '纵向分隔线', ctl: { t: 'toggle' } },
      { path: 'table.wrap', label: '文字换行', ctl: { t: 'toggle' } },
      { path: 'table.headerBg', label: '表头底色', ctl: { t: 'color' } },
      { path: 'table.headerColor', label: '表头文字色', ctl: { t: 'color' } },
      { path: 'table.headerBold', label: '表头加粗', ctl: { t: 'toggle' } },
      { path: 'table.totals', label: '合计行', ctl: { t: 'toggle' }, when: (_f, v) => v.type === 'table' },
    ],
  },
  {
    id: 'matrix',
    label: '小计与总计',
    types: ['matrix'],
    fields: [
      { path: 'matrix.rowSubtotals', label: '行小计', ctl: { t: 'toggle' } },
      { path: 'matrix.colSubtotals', label: '列小计', ctl: { t: 'toggle' }, when: (_f, v) => (v.wells.columns?.length ?? 0) > 1 },
      { path: 'matrix.rowTotal', label: '总计行', ctl: { t: 'toggle' } },
      { path: 'matrix.colTotal', label: '总计列', ctl: { t: 'toggle' }, when: (_f, v) => (v.wells.columns?.length ?? 0) > 0 },
    ],
  },
  {
    id: 'cond',
    label: '条件格式',
    types: ['table', 'matrix'],
    fields: [{ path: 'table.cond', label: '', ctl: { t: 'condFormat' } }],
  },
  {
    id: 'slicer',
    label: '切片器',
    types: ['slicer'],
    fields: [
      { path: 'slicer.style', label: '样式', ctl: { t: 'select', options: [['list', '列表'], ['dropdown', '下拉'], ['between', '介于（范围）']] } },
      { path: 'slicer.orientation', label: '排列', ctl: { t: 'seg', options: [['vertical', '纵向'], ['horizontal', '横向磁贴']] }, when: (f) => f.slicer.style === 'list' },
      { path: 'slicer.single', label: '只能单选', ctl: { t: 'toggle' }, when: (f) => f.slicer.style !== 'between' },
      { path: 'slicer.selectAll', label: '显示「全选」', ctl: { t: 'toggle' }, when: (f) => f.slicer.style !== 'between' && !f.slicer.single },
      { path: 'slicer.search', label: '搜索框', ctl: { t: 'toggle' }, when: (f) => f.slicer.style !== 'between' },
      { path: 'table.fontSize', label: '字号', ctl: num({ min: 9, max: 24, suffix: 'px' }) },
    ],
  },
  {
    id: 'frame',
    label: '背景与边框',
    fields: [
      { path: 'background.show', label: '背景', ctl: { t: 'toggle' } },
      { path: 'background.color', label: '背景色', ctl: { t: 'color' }, when: (f) => f.background.show },
      { path: 'border.show', label: '边框', ctl: { t: 'toggle' } },
      { path: 'border.color', label: '边框颜色', ctl: { t: 'color' }, when: (f) => f.border.show },
      { path: 'border.width', label: '边框粗细', ctl: num({ min: 1, max: 8, suffix: 'px' }), when: (f) => f.border.show },
      { path: 'border.radius', label: '圆角', ctl: num({ min: 0, max: 40, suffix: 'px' }) },
      { path: 'shadow', label: '阴影', ctl: { t: 'toggle' } },
      { path: 'padding', label: '内边距', ctl: num({ min: 0, max: 40, suffix: 'px' }) },
    ],
  },
];

export function sectionsFor(visual: Visual): FSection[] {
  if (visual.type === 'flowCard') return FLOW_SECTIONS;
  return FORMAT_SECTIONS.filter((s) => (!s.types || s.types.includes(visual.type)) && (!s.when || s.when(visual)));
}
