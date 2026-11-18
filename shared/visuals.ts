// 每种视觉对象有哪些字段井。前端画面板、后端生成查询都按这份定义。
import type {
  Agg,
  DataType,
  DateGrain,
  ModelColumn,
  ModelDoc,
  Visual,
  VisualType,
  WellItem,
} from "./types.ts";

export function parentChildRelationship(model: ModelDoc, visual: Visual) {
  const r = model.relationships.find(
    (r) => r.id === visual.parentChild?.relationshipId,
  );
  if (!r?.active || r.fromTable === r.toTable) return undefined;
  const forward = r.fromCard === "one" && r.toCard === "many";
  const reverse = r.toCard === "one" && r.fromCard === "many";
  if (!forward && !reverse) return undefined;
  const parent = {
    table: forward ? r.fromTable : r.toTable,
    column: forward ? r.fromColumn : r.toColumn,
  };
  const child = {
    table: forward ? r.toTable : r.fromTable,
    column: forward ? r.toColumn : r.fromColumn,
  };
  if (![parent, child].every((f) =>
    model.tables.find((t) => t.id === f.table)?.columns.some((c) => c.name === f.column),
  )) return undefined;
  return { parent, child };
}

export interface WellDef {
  key: string;
  label: string;
  /** dim：只当分组；measure：只当数值；any：两者都行（表格） */
  accepts: "dim" | "measure" | "any";
  max?: number;
}

const axis = (label: string): WellDef => ({
  key: "axis",
  label,
  accepts: "dim",
  max: 3,
});
const legend: WellDef = {
  key: "legend",
  label: "图例",
  accepts: "dim",
  max: 1,
};
const values = (label = "值", max?: number): WellDef => ({
  key: "values",
  label,
  accepts: "measure",
  max,
});

const cartesianV = [axis("X 轴"), values("Y 轴"), legend];
const cartesianH = [axis("Y 轴"), values("X 轴"), legend];

export const VISUAL_WELLS: Record<VisualType, WellDef[]> = {
  columnClustered: cartesianV,
  columnStacked: cartesianV,
  column100: cartesianV,
  barClustered: cartesianH,
  barStacked: cartesianH,
  bar100: cartesianH,
  line: cartesianV,
  area: cartesianV,
  areaStacked: cartesianV,
  combo: [
    axis("X 轴"),
    values("柱形 Y 轴"),
    { key: "lineValues", label: "折线 Y 轴", accepts: "measure" },
  ],
  pie: [
    { key: "axis", label: "图例", accepts: "dim", max: 1 },
    values("值", 1),
  ],
  donut: [
    { key: "axis", label: "图例", accepts: "dim", max: 1 },
    values("值", 1),
  ],
  funnel: [
    { key: "axis", label: "类别", accepts: "dim", max: 1 },
    values("值", 1),
  ],
  treemap: [
    { key: "axis", label: "类别", accepts: "dim", max: 2 },
    values("值", 1),
  ],
  statusCard: [values("状态指标", 1)],
  progressCard: [values("实际值（数值）", 1), { key: "target", label: "目标值（数值）", accepts: "measure", max: 1 }],
  trendKpi: [{ key: "axis", label: "时间（日期字段）", accepts: "dim", max: 1 }, values("指标", 1)],
  heatmap: [
    { key: "x", label: "X 轴（类别）", accepts: "dim", max: 1 },
    { key: "y", label: "Y 轴（类别）", accepts: "dim", max: 1 },
    values("颜色数值", 1),
  ],
  boxplot: [{key:"axis",label:"分组（可选，同表）",accepts:"dim",max:1},{key:"samples",label:"原始数值字段（不汇总）",accepts:"dim",max:1}],
  sankey: [{key:"x",label:"来源类别",accepts:"dim",max:1},{key:"y",label:"目标类别",accepts:"dim",max:1},values("正数权重",1)],
  waterfall: [{ key: "axis", label: "有序类别（升序，最多100类）", accepts: "dim", max: 1 }, values("变化值（正负数值）", 1)],
  radar: [{ key: "axis", label: "比较类别（可选，最多12类）", accepts: "dim", max: 1 }, values("数值指标（3–8项）", 8)],
  bubble: [
    { key: "axis", label: "明细（可选）", accepts: "dim", max: 1 },
    { key: "x", label: "X 轴数值", accepts: "measure", max: 1 },
    { key: "y", label: "Y 轴数值", accepts: "measure", max: 1 },
    { key: "size", label: "气泡面积数值（必须大于零）", accepts: "measure", max: 1 },
    legend,
  ],
  scatter: [
    { key: "axis", label: "明细", accepts: "dim", max: 1 },
    { key: "x", label: "X 轴", accepts: "measure", max: 1 },
    { key: "y", label: "Y 轴", accepts: "measure", max: 1 },
    { key: "size", label: "大小", accepts: "measure", max: 1 },
    legend,
  ],
  gauge: [
    values("值", 1),
    { key: "target", label: "目标值", accepts: "measure", max: 1 },
  ],
  rankingCard: [{ key: "axis", label: "排名类别", accepts: "dim", max: 1 }, values("排名值（直接字段聚合）", 1)],
  card: [values("字段", 1)],
  multiCard: [values("字段")],
  parentChildTable: [
    { key: "columns", label: "父列", accepts: "any" },
    { key: "children", label: "子列", accepts: "any" },
  ],
  table: [{ key: "columns", label: "列", accepts: "any" }],
  matrix: [
    { key: "rows", label: "行", accepts: "dim", max: 4 },
    { key: "columns", label: "列", accepts: "dim", max: 2 },
    values("值"),
  ],
  slicer: [{ key: "axis", label: "字段", accepts: "dim", max: 1 }],
  actionButton: [],
  text: [],
  flowCard: [
    { key: "values", label: "主内容", accepts: "measure", max: 1 },
    { key: "sub", label: "说明", accepts: "measure", max: 1 },
  ],
  colorCards: [{ key: "fields", label: "卡片字段（原始值）", accepts: "dim" }],
};

export const VISUAL_LABELS: Record<VisualType, string> = {
  columnClustered: "簇状柱形图",
  columnStacked: "堆积柱形图",
  column100: "百分比堆积柱形图",
  barClustered: "簇状条形图",
  barStacked: "堆积条形图",
  bar100: "百分比堆积条形图",
  line: "折线图",
  area: "面积图",
  areaStacked: "堆积面积图",
  combo: "柱线组合图",
  pie: "饼图",
  donut: "环形图",
  trendKpi: "趋势指标卡",
  rankingCard: "排名卡",
  progressCard: "目标进度卡",
  statusCard: "状态卡",
  heatmap: "热力图",
  scatter: "散点图",
  bubble: "气泡图",
  boxplot: "箱线图",
  sankey: "两阶段桑基图",
  waterfall: "瀑布图",
  radar: "雷达图",
  funnel: "漏斗图",
  treemap: "树状图",
  gauge: "仪表",
  card: "卡片",
  multiCard: "多行卡",
  table: "表格",
  parentChildTable: "父子展开表",
  matrix: "矩阵",
  slicer: "切片器",
  actionButton: "交互按钮",
  text: "文本框",
  flowCard: "流程卡片",
  colorCards: "自定义颜色卡片",
};

export const AGG_LABELS: Record<Agg | "none", string> = {
  sum: "求和",
  avg: "平均值",
  min: "最小值",
  max: "最大值",
  count: "计数",
  countDistinct: "非重复计数",
  none: "不汇总",
};

export const GRAIN_LABELS: Record<string, string> = {
  year: "年",
  quarter: "季度",
  month: "月",
  day: "日",
  raw: "原始值",
};

/** 某种数据类型的列可以用哪些汇总方式 */
export function aggsFor(dataType: DataType): Agg[] {
  if (dataType === "number")
    return ["sum", "avg", "min", "max", "count", "countDistinct"];
  if (dataType === "date" || dataType === "datetime")
    return ["min", "max", "count", "countDistinct"];
  return ["count", "countDistinct"];
}

export function defaultAgg(
  col: Pick<ModelColumn, "dataType" | "defaultAgg">,
): Agg {
  if (col.defaultAgg && col.defaultAgg !== "none") return col.defaultAgg;
  return col.dataType === "number" ? "sum" : "count";
}

/** 这一项在当前字段井里是当分组用（维度）还是当数值用 */
export function isDimItem(item: WellItem, well: WellDef): boolean {
  if (item.kind === "measure") return false;
  if (well.accepts === "dim") return true;
  if (well.accepts === "measure") return false;
  return !item.agg || item.agg === "none";
}

export function isDateType(t: DataType): boolean {
  return t === "date" || t === "datetime";
}

// ------------------------------------------------------------ 下钻
/** 哪些图可以下钻：有类别轴的那些 */
export const DRILL_TYPES: VisualType[] = [
  "columnClustered",
  "columnStacked",
  "column100",
  "barClustered",
  "barStacked",
  "bar100",
  "line",
  "area",
  "areaStacked",
  "combo",
];
const DATE_LEVELS: DateGrain[] = ["year", "quarter", "month", "day"];

export function isDateItem(model: ModelDoc, item: WellItem): boolean {
  if (item.kind !== "column" || !item.field) return false;
  const col = model.tables
    .find((t) => t.id === item.field!.table)
    ?.columns.find((c) => c.name === item.field!.column);
  return !!col && isDateType(col.dataType);
}

/**
 * 一个图的下钻层级。轴上放了多个字段时，这些字段从上到下就是层级；
 * 轴上只有一个日期字段时，层级是年 → 季度 → 月 → 日。其他情况没有层级，返回空数组。
 */
export function drillLevels(
  model: ModelDoc,
  visual: Pick<Visual, "type" | "wells">,
): WellItem[] {
  if (!DRILL_TYPES.includes(visual.type)) return [];
  const axis = visual.wells?.axis ?? [];
  if (axis.length >= 2) return axis;
  const only = axis[0];
  if (only && isDateItem(model, only))
    return DATE_LEVELS.map((g) => ({ ...only, grain: g, label: undefined }));
  return [];
}

/** 下钻到第 level 级时，这个图实际按哪个字段分组 */
export function applyDrill<T extends Pick<Visual, "type" | "wells">>(
  model: ModelDoc,
  visual: T,
  level: number | undefined | null,
): T {
  if (level === undefined || level === null || !Number.isFinite(level))
    return visual;
  const levels = drillLevels(model, visual);
  const item =
    levels[Math.max(0, Math.min(levels.length - 1, Math.floor(level)))];
  return item
    ? { ...visual, wells: { ...visual.wells, axis: [item] } }
    : visual;
}
