import type { Agg, DataType, ModelDoc, MeasureExpr } from "./types.ts";

export interface LibraryModel {
  id: string;
  name: string;
  sourceName?: string;
  updatedAt: string;
  revision: number;
  isPublished: boolean;
  tables: {
    id: string;
    name: string;
    description?: string;
    kind: "table" | "view";
    fields: { id: string; name: string; type: DataType }[];
    totalFields: number;
  }[];
  relationships: { id: string; from: string; to: string; active: boolean }[];
  measures: { id: string; name: string; table: string; expression: string }[];
}

const aggregation: Record<Agg, string> = {
  sum: "求和", avg: "平均", count: "计数", countDistinct: "去重计数", min: "最小值", max: "最大值",
};
const limitLabel = (s: string | undefined) => typeof s === "string" ? s.slice(0, 180) : "";

/** Input must already be filtered by the caller's design permissions. Never exposes connection settings or row values. */
export function outlineModel(model: ModelDoc): Pick<LibraryModel, "tables" | "relationships" | "measures"> {
  const tables = model.tables.map(t => ({
    id: t.id,
    name: limitLabel(t.label || t.name),
    description: limitLabel(t.description || t.comment),
    kind: t.kind,
    fields: t.columns.filter(c => !c.hidden).map(c => ({ id: c.name, name: limitLabel(c.label || c.name), type: c.dataType })),
    totalFields: t.columns.filter(c => !c.hidden).length,
  }));
  const byTable = new Map(tables.map(t => [t.id, t]));
  const render = (expr: MeasureExpr, depth = 0): string | null => {
    if (!expr || depth > 16) return null;
    if (expr.t === "num") return Number.isFinite(expr.v) ? String(expr.v) : null;
    if (expr.t === "agg") {
      const table = byTable.get(expr.field?.table);
      const field = table?.fields.find(f => f.id === expr.field?.column);
      if (!table || !field || !Object.hasOwn(aggregation, expr.agg)) return null;
      return `${aggregation[expr.agg]}(${table.name}.${field.name})`;
    }
    if (expr.t !== "op" || !["+", "-", "*", "/"].includes(expr.op)) return null;
    const a = render(expr.a, depth + 1);
    const b = render(expr.b, depth + 1);
    return a && b ? limitLabel(`(${a} ${expr.op} ${b})`) : null;
  };
  return {
    tables,
    relationships: model.relationships.flatMap(r => {
      const from = byTable.get(r.fromTable), to = byTable.get(r.toTable);
      if (!from?.fields.some(f => f.id === r.fromColumn) || !to?.fields.some(f => f.id === r.toColumn)) return [];
      return [{ id: r.id, from: from.name, to: to.name, active: r.active }];
    }),
    measures: model.measures.flatMap(m => {
      const table = byTable.get(m.table);
      const expression = table && render(m.expr);
      return table && expression ? [{ id: m.id, name: limitLabel(m.name), table: table.name, expression }] : [];
    }),
  };
}

export const metricAggregations = [
  ["sum", "求和"], ["avg", "平均"], ["count", "计数"],
  ["countDistinct", "去重计数"], ["min", "最小值"], ["max", "最大值"],
] as const;
export type MetricPart = { table: string; column: string; agg: Agg };
export type MetricInput = { revision: number; name: string; left: MetricPart; operator?: "+" | "-" | "*" | "/"; right?: MetricPart };

export function catalogMeasure(input: unknown, model: ModelDoc, id: string) {
  const b = input as Partial<MetricInput> | null;
  const name = typeof b?.name === "string" ? b.name.normalize("NFKC").trim() : "";
  if (!name || name.length > 80) throw new Error("请输入 1–80 个字符的指标名称");
  if (model.measures.some(m => m.name.normalize("NFKC").trim().toLocaleLowerCase() === name.toLocaleLowerCase()))
    throw new Error("指标名称已存在");
  if (model.measures.length >= 500) throw new Error("该模型的指标数量已达上限");
  const part = (v: MetricPart | undefined): MeasureExpr => {
    const col = v && model.tables.find(t => t.id === v.table)?.columns.find(c => c.name === v.column && !c.hidden);
    if (!col || !v || !Object.hasOwn(aggregation, v.agg))
      throw new Error("请选择有效的数据字段和汇总方式");
    if ((v.agg === "sum" || v.agg === "avg") && col.dataType !== "number")
      throw new Error("求和与平均只能用于数值字段");
    return { t: "agg", agg: v.agg, field: { table: v.table, column: v.column } };
  };
  const left = part(b?.left);
  let expr: MeasureExpr = left;
  if (b?.operator !== undefined || b?.right !== undefined) {
    if (!b?.operator || !["+", "-", "*", "/"].includes(b.operator)) throw new Error("请选择有效的计算方式");
    const right = part(b.right);
    const numeric = (e: MeasureExpr) => e.t === "agg" && (["sum","avg","count","countDistinct"].includes(e.agg) ||
      model.tables.find(t => t.id === e.field.table)?.columns.find(c => c.name === e.field.column)?.dataType === "number");
    if (!numeric(left) || !numeric(right)) throw new Error("计算指标两端必须能生成数值");
    expr = { t: "op", op: b.operator, a: left, b: right };
  }
  return { id, name, table: b!.left!.table, expr };
}
