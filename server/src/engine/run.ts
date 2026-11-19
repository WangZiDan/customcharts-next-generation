// 执行一次「分组 + 度量值」查询。度量值可能跨多张表：每张主表各查一次，再按分组值合并。
import type {
  Agg,
  Cell,
  FieldRef,
  FilterDef,
  MeasureExpr,
  ModelDoc,
} from "../../../shared/types.ts";
import type { Dialect } from "../db/dialect.ts";
import type { Driver, QueryResult } from "../db/drivers.ts";
import { createQueryCache } from "./query-cache.ts";
import {
  buildSql,
  chooseRoot,
  findColumn,
  QueryError,
  validateMeasureExpr,
  type QDim,
  type QLeaf,
  type QOrder,
} from "./sql.ts";

export interface RunMeasure {
  key: string;
  expr: MeasureExpr;
}

export type RunOrder =
  | { dim: number; dir: "asc" | "desc" }
  | { measure: number; dir: "asc" | "desc" };

export interface RunSpec {
  dims: QDim[];
  measures: RunMeasure[];
  filters: FilterDef[];
  order: RunOrder[];
  limit: number;
}

export interface RunCtx {
  mandatoryFilters?: FilterDef[];
  /** Observation only: the SQL builder already decided which optional filters were skipped. */
  observeSkipped?: (filters: readonly FilterDef[]) => void;
  dsId: string;
  model: ModelDoc;
  driver: Driver;
  dialect: Dialect;
  /** 记录生成的 SQL，给编辑者看 */
  sql: string[];
  warnings: Set<string>;
}

export interface RunResult {
  /** 每行：先是各分组值，再是各度量值 */
  rows: Cell[][];
  truncated: boolean;
}

/** 多主表合并时每张表最多取多少组 */
const MERGE_CAP = 50_000;

// ---- 短时缓存：联动时同一条 SQL 会被反复要，缓存一小会儿让交互更跟手，也减轻数据库压力
const cache = createQueryCache();

function cachedQuery(
  ctx: RunCtx,
  sql: string,
  params: unknown[],
): Promise<QueryResult> {
  const key = `${ctx.dsId}\u0001${sql}\u0001${JSON.stringify(params)}`;
  return cache.get(key, () => ctx.driver.query(sql, params));
}

export function clearQueryCache(dsId?: string): void {
  cache.clear(dsId ? (key) => key.startsWith(`${dsId}\u0001`) || key.startsWith(`${dsId}:`) : undefined);
}

const leafKey = (l: QLeaf) => `${l.agg}|${l.field.table}|${l.field.column}`;

function collectLeaves(e: MeasureExpr, out: Map<string, QLeaf>): void {
  if (e.t === "agg") out.set(leafKey(e), { agg: e.agg, field: e.field });
  else if (e.t === "op") {
    collectLeaves(e.a, out);
    collectLeaves(e.b, out);
  }
}

const toNum = (v: Cell | undefined): number | null => {
  if (v === null || v === undefined) return null;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
};

function evalExpr(
  e: MeasureExpr,
  get: (agg: Agg, field: FieldRef) => Cell | undefined,
  top = true,
): Cell {
  if (e.t === "num") return e.v;
  if (e.t === "agg") {
    const v = get(e.agg, e.field) ?? null;
    // 最小值/最大值可能是日期或文本，单独出现时原样返回
    if (
      top &&
      (e.agg === "min" || e.agg === "max") &&
      typeof v === "string" &&
      toNum(v) === null
    )
      return v;
    return toNum(v);
  }
  const a = toNum(evalExpr(e.a, get, false));
  const b = toNum(evalExpr(e.b, get, false));
  if (a === null || b === null) return null;
  switch (e.op) {
    case "+":
      return a + b;
    case "-":
      return a - b;
    case "*":
      return a * b;
    case "/":
      return b === 0 ? null : a / b;
  }
}

export function compareCells(a: Cell, b: Cell): number {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === "number" && typeof b === "number") return a - b;
  const sa = String(a);
  const sb = String(b);
  return sa < sb ? -1 : sa > sb ? 1 : 0;
}

export function sortRows(
  rows: Cell[][],
  order: RunOrder[],
  dimCount: number,
): void {
  if (!order.length) return;
  rows.sort((x, y) => {
    for (const o of order) {
      const i = "dim" in o ? o.dim : dimCount + o.measure;
      const xa = x[i] ?? null;
      const ya = y[i] ?? null;
      if (xa === null && ya === null) continue;
      if (xa === null) return 1;
      if (ya === null) return -1;
      const c = compareCells(xa, ya);
      if (c) return o.dir === "desc" ? -c : c;
    }
    return 0;
  });
}

export async function runSpec(ctx: RunCtx, spec: RunSpec): Promise<RunResult> {
  for (const measure of spec.measures) validateMeasureExpr(measure.expr);
  const { model, dialect } = ctx;
  for (const d of spec.dims) findColumn(model, d.field);

  const leaves = new Map<string, QLeaf>();
  for (const m of spec.measures) collectLeaves(m.expr, leaves);
  const homes = new Map<string, QLeaf[]>();
  for (const l of leaves.values()) {
    findColumn(model, l.field);
    const list = homes.get(l.field.table);
    if (list) list.push(l);
    else homes.set(l.field.table, [l]);
  }
  const nd = spec.dims.length;
  const limit = Math.max(1, spec.limit);

  const exec = async (
    root: string,
    homeLeaves: QLeaf[],
    order: QOrder[],
    lim: number,
  ) => {
    const built = buildSql(model, dialect, {
      root,
      dims: spec.dims,
      leaves: homeLeaves,
      filters: [...spec.filters, ...(ctx.mandatoryFilters ?? [])],
      strictFilterIds: new Set((ctx.mandatoryFilters ?? []).map((f) => f.id)),
      order,
      limit: lim,
    });
    if (built.skipped.some(f => f.id.startsWith("nav_button_")))
      throw new QueryError("当前图表无法应用按钮筛选，请移除该条件或检查目标字段关系", "filter");
    ctx.sql.push(built.sql);
    if (built.skipped.length) {
      ctx.warnings.add("有筛选条件所在的表和这张图用到的表没有关联，已忽略");
      ctx.observeSkipped?.(built.skipped);
    }
    const res = await cachedQuery(ctx, built.sql, built.params);
    return res.rows;
  };

  // ---- 没有汇总：只列出分组值
  if (!homes.size) {
    if (!nd)
      return {
        rows: [spec.measures.map((m) => evalExpr(m.expr, () => null))],
        truncated: false,
      };
    const root = chooseRoot(
      model,
      spec.dims.map((d) => d.field.table),
    );
    if (!root) throw new QueryError("没有可查询的字段");
    const order: QOrder[] = spec.order.flatMap((o) =>
      "dim" in o ? [{ kind: "dim" as const, index: o.dim, dir: o.dir }] : [],
    );
    const raw = await exec(root, [], order, limit + 1);
    const rows = raw
      .slice(0, limit)
      .map((r) => [
        ...r.slice(0, nd),
        ...spec.measures.map((m) => evalExpr(m.expr, () => null)),
      ]);
    return { rows, truncated: raw.length > limit };
  }

  // ---- 只有一张主表：排序和行数限制直接交给数据库
  if (homes.size === 1) {
    const [root, homeLeaves] = [...homes.entries()][0]!;
    const order: QOrder[] = spec.order.map((o) =>
      "dim" in o
        ? { kind: "dim", index: o.dim, dir: o.dir }
        : { kind: "measure", expr: spec.measures[o.measure]!.expr, dir: o.dir },
    );
    const raw = await exec(root, homeLeaves, order, limit + 1);
    const index = new Map(homeLeaves.map((l, i) => [leafKey(l), nd + i]));
    const rows = raw
      .slice(0, limit)
      .map((r) => [
        ...r.slice(0, nd),
        ...spec.measures.map((m) =>
          evalExpr(
            m.expr,
            (agg, field) => r[index.get(leafKey({ agg, field }))!],
          ),
        ),
      ]);
    return { rows, truncated: raw.length > limit };
  }

  // ---- 多张主表：各查一次，按分组值合并，在程序里算表达式、排序
  const parts = await Promise.all(
    [...homes.entries()].map(async ([root, homeLeaves]) => ({
      homeLeaves,
      rows: await exec(root, homeLeaves, [], MERGE_CAP + 1),
    })),
  );
  let truncated = false;
  const merged = new Map<string, { dims: Cell[]; leaf: Map<string, Cell> }>();
  for (const part of parts) {
    if (part.rows.length > MERGE_CAP) truncated = true;
    for (const r of part.rows.slice(0, MERGE_CAP)) {
      const dims = r.slice(0, nd);
      const key = JSON.stringify(dims);
      let entry = merged.get(key);
      if (!entry) merged.set(key, (entry = { dims, leaf: new Map() }));
      part.homeLeaves.forEach((l, i) =>
        entry!.leaf.set(leafKey(l), r[nd + i] ?? null),
      );
    }
  }
  const rows = [...merged.values()].map((e) => [
    ...e.dims,
    ...spec.measures.map((m) =>
      evalExpr(m.expr, (agg, field) => e.leaf.get(leafKey({ agg, field }))),
    ),
  ]);
  sortRows(rows, spec.order, nd);
  if (truncated) ctx.warnings.add("分组太多，只取了一部分，结果可能不完整");
  return {
    rows: rows.slice(0, limit),
    truncated: truncated || rows.length > limit,
  };
}
