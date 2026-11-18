// 查询生成：按模型里的连线，把「分组字段 + 汇总 + 筛选」变成一条 SQL。
//
// 思路（和 Power BI 的关系语义一致）：
//   - 每条查询有一张「主表」，汇总的列都在主表上；
//   - 沿关系走到「一」的一端（多对一、一对一）是安全的，直接 LEFT JOIN，主表行数不变；
//   - 走到「多」的一端会把主表的行放大，所以把那一支先收成 DISTINCT 的子查询再接上来，
//     这样主表每一行在每个分组值下只算一次，数字不会虚高。
import type {
  Agg,
  DateGrain,
  FieldRef,
  FilterDef,
  MeasureExpr,
  ModelColumn,
  ModelDoc,
  ModelTable,
} from "../../../shared/types.ts";
import { escapeLike, type Dialect } from "../db/dialect.ts";

/** 可以直接展示给用户的错误 */
export class QueryError extends Error {
  /** 出错的类别，界面按它给出下一步怎么办 */
  code: string;
  constructor(message: string, code = "query") {
    super(message);
    this.code = code;
  }
}

const AGGREGATES = new Set<string>(["sum", "avg", "min", "max", "count", "countDistinct"]);
const OPERATORS = new Map<string, string>([["+", "+"], ["-", "-"], ["*", "*"], ["/", "/"]]);
export const MEASURE_EXPR_LIMITS = { depth: 64, nodes: 1024 } as const;

/** Validate untrusted JSON before any recursive compilation/evaluation. Extra metadata is ignored. */
export function validateMeasureExpr(value: unknown): asserts value is MeasureExpr {
  const pending: { value: unknown; depth: number }[] = [{ value, depth: 1 }];
  let nodes = 0;
  while (pending.length) {
    const { value: node, depth } = pending.pop()!;
    if (++nodes > MEASURE_EXPR_LIMITS.nodes || depth > MEASURE_EXPR_LIMITS.depth)
      throw new QueryError("度量值表达式过于复杂", "invalid_measure");
    if (!node || typeof node !== "object" || Array.isArray(node))
      throw new QueryError("度量值表达式格式不正确", "invalid_measure");
    const e = node as Record<string, unknown>;
    if (e.t === "num") {
      if (typeof e.v !== "number" || !Number.isFinite(e.v))
        throw new QueryError("度量值常量必须是有限数字", "invalid_measure");
    } else if (e.t === "agg") {
      const field = e.field as Record<string, unknown> | null;
      if (typeof e.agg !== "string" || !AGGREGATES.has(e.agg) ||
          !field || typeof field !== "object" || Array.isArray(field) ||
          typeof field.table !== "string" || !field.table.length ||
          typeof field.column !== "string" || !field.column.length)
        throw new QueryError("度量值汇总或字段格式不正确", "invalid_measure");
    } else if (e.t === "op") {
      if (typeof e.op !== "string" || !OPERATORS.has(e.op))
        throw new QueryError("不支持的度量值运算符", "invalid_measure");
      pending.push({ value: e.a, depth: depth + 1 }, { value: e.b, depth: depth + 1 });
    } else {
      throw new QueryError("不支持的度量值表达式类型", "invalid_measure");
    }
  }
}

export interface QDim {
  key: string;
  field: FieldRef;
  grain?: DateGrain | "raw";
}

export interface QLeaf {
  agg: Agg;
  field: FieldRef;
}

export type QOrder =
  | { kind: "dim"; index: number; dir: "asc" | "desc" }
  | { kind: "measure"; expr: MeasureExpr; dir: "asc" | "desc" };

export interface HomeQuery {
  strictFilterIds?: Set<string>;
  /** 主表 */
  root: string;
  dims: QDim[];
  /** 都必须是主表上的列 */
  leaves: QLeaf[];
  filters: FilterDef[];
  order: QOrder[];
  limit: number;
}

export interface BuiltSql {
  sql: string;
  params: unknown[];
  /** 因为和主表没有关联路径而没生效的筛选 */
  skipped: FilterDef[];
}

interface Hop {
  from: string;
  fromCol: string;
  to: string;
  toCol: string;
  kind: "up" | "down";
}

export const tableLabel = (t: ModelTable) => t.label || t.name;

function adjacency(model: ModelDoc): Map<string, Hop[]> {
  const adj = new Map<string, Hop[]>();
  const add = (h: Hop) => {
    const list = adj.get(h.from);
    if (list) list.push(h);
    else adj.set(h.from, [h]);
  };
  for (const r of model.relationships) {
    if (!r.active || r.fromTable === r.toTable) continue;
    add({
      from: r.fromTable,
      fromCol: r.fromColumn,
      to: r.toTable,
      toCol: r.toColumn,
      kind: r.toCard === "one" ? "up" : "down",
    });
    add({
      from: r.toTable,
      fromCol: r.toColumn,
      to: r.fromTable,
      toCol: r.fromColumn,
      kind: r.fromCard === "one" ? "up" : "down",
    });
  }
  return adj;
}

const DOWN_COST = 1000;

/** 从 root 出发到各表的最短路径；优先走不放大行数的方向 */
export function shortestPaths(
  model: ModelDoc,
  root: string,
): { parent: Map<string, Hop>; dist: Map<string, number> } {
  const adj = adjacency(model);
  const dist = new Map<string, number>([[root, 0]]);
  const parent = new Map<string, Hop>();
  const done = new Set<string>();
  for (;;) {
    let u: string | null = null;
    let best = Infinity;
    for (const [id, d] of dist) {
      if (!done.has(id) && d < best) {
        best = d;
        u = id;
      }
    }
    if (u === null) break;
    done.add(u);
    for (const hop of adj.get(u) ?? []) {
      const next = best + (hop.kind === "up" ? 1 : DOWN_COST);
      if (next < (dist.get(hop.to) ?? Infinity)) {
        dist.set(hop.to, next);
        parent.set(hop.to, hop);
      }
    }
  }
  return { parent, dist };
}

/** 只有分组、没有汇总时，挑一张能到达其余各表且代价最小的表当主表 */
export function chooseRoot(model: ModelDoc, tables: string[]): string | null {
  const unique = [...new Set(tables)];
  if (unique.length <= 1) return unique[0] ?? null;
  let best: string | null = null;
  let bestCost = Infinity;
  for (const cand of unique) {
    const { dist } = shortestPaths(model, cand);
    let cost = 0;
    for (const t of unique) cost += dist.get(t) ?? Infinity;
    if (cost < bestCost) {
      bestCost = cost;
      best = cand;
    }
  }
  return best;
}

class Params {
  private values: unknown[] = [];
  add(v: unknown): string {
    this.values.push(v);
    return `\u0000${this.values.length - 1}\u0000`;
  }
  /** 按占位符在 SQL 文本里出现的先后重排参数，三种数据库的占位符写法都适用 */
  finalize(sql: string, dialect: Dialect): { sql: string; params: unknown[] } {
    const out: unknown[] = [];
    const text = sql.replace(/\u0000(\d+)\u0000/g, (_m, i) => {
      out.push(this.values[Number(i)]);
      return dialect.placeholder(out.length);
    });
    return { sql: text, params: out };
  }
}

interface Node {
  id: string;
  table: ModelTable;
  alias: string;
  hop: Hop | null;
  children: Node[];
}

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

function nextDay(d: string): string {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + 1);
  return t.toISOString().slice(0, 10);
}

export function findColumn(
  model: ModelDoc,
  f: FieldRef,
): { table: ModelTable; column: ModelColumn } {
  const table = model.tables.find((t) => t.id === f.table);
  const column = table?.columns.find((c) => c.name === f.column);
  if (!table || !column)
    throw new QueryError(
      `字段「${f.column}」已不在模型里，请从视觉对象中移除它`,
      "missing_field",
    );
  return { table, column };
}

/** 把一个筛选条件变成 SQL 谓词；返回 null 表示这个条件等于「不筛选」 */
function predicate(
  f: FilterDef,
  rawCol: string,
  column: ModelColumn,
  dialect: Dialect,
  params: Params,
): string | null {
  const isDate = column.dataType === "date" || column.dataType === "datetime";
  const grained = isDate && f.grain && f.grain !== "raw";
  const expr = grained ? dialect.grain(rawCol, f.grain as DateGrain) : rawCol;

  // SQL Server 的 datetime 对 `2024-01-13` 这种写法受语言设置影响，换成不受影响的 ISO 写法
  const dateValue = (v: unknown): unknown => {
    if (!isDate || grained || typeof v !== "string") return v;
    if (dialect.kind !== "mssql") return v;
    if (DATE_ONLY.test(v)) return `${v}T00:00:00`;
    return v.replace(" ", "T");
  };
  const p = (v: unknown) => params.add(dateValue(v));
  const vals = f.values ?? [];
  // A textual membership list contains real data values, not a scalar input placeholder.
  const keepEmptyText = column.dataType === "string" && (f.op === "in" || f.op === "notIn");
  const nonNull = vals.filter((v) => v !== null && v !== undefined && (v !== "" || keepEmptyText));
  const hasNull = vals.some((v) => v === null);
  const dateOnly = (v: unknown): v is string =>
    column.dataType === "datetime" &&
    !grained &&
    typeof v === "string" &&
    DATE_ONLY.test(v);

  switch (f.op) {
    case "in": {
      if (!vals.length) return null;
      const parts: string[] = [];
      if (nonNull.length)
        parts.push(`${expr} IN (${nonNull.map(p).join(", ")})`);
      if (hasNull) parts.push(`${expr} IS NULL`);
      return parts.length > 1 ? `(${parts.join(" OR ")})` : (parts[0] ?? null);
    }
    case "notIn": {
      if (!vals.length) return null;
      if (!nonNull.length) return `${expr} IS NOT NULL`;
      const notIn = `${expr} NOT IN (${nonNull.map(p).join(", ")})`;
      return hasNull
        ? `(${notIn} AND ${expr} IS NOT NULL)`
        : `(${notIn} OR ${expr} IS NULL)`;
    }
    case "eq": {
      if (!nonNull.length) return null;
      const v = nonNull[0];
      if (dateOnly(v))
        return `(${expr} >= ${p(v)} AND ${expr} < ${p(nextDay(v))})`;
      return `${expr} = ${p(v)}`;
    }
    case "ne":
      return nonNull.length
        ? `(${expr} <> ${p(nonNull[0])} OR ${expr} IS NULL)`
        : null;
    case "gt": {
      if (!nonNull.length) return null;
      const v = nonNull[0];
      return dateOnly(v) ? `${expr} >= ${p(nextDay(v))}` : `${expr} > ${p(v)}`;
    }
    case "gte":
      return nonNull.length ? `${expr} >= ${p(nonNull[0])}` : null;
    case "lt":
      return nonNull.length ? `${expr} < ${p(nonNull[0])}` : null;
    case "lte": {
      if (!nonNull.length) return null;
      const v = nonNull[0];
      return dateOnly(v) ? `${expr} < ${p(nextDay(v))}` : `${expr} <= ${p(v)}`;
    }
    case "between": {
      const [lo, hi] = vals;
      const parts: string[] = [];
      if (lo !== null && lo !== undefined && lo !== "")
        parts.push(`${expr} >= ${p(lo)}`);
      if (hi !== null && hi !== undefined && hi !== "")
        parts.push(
          dateOnly(hi) ? `${expr} < ${p(nextDay(hi))}` : `${expr} <= ${p(hi)}`,
        );
      return parts.length
        ? parts.length > 1
          ? `(${parts.join(" AND ")})`
          : parts[0]!
        : null;
    }
    case "contains":
    case "notContains":
    case "startsWith": {
      if (!nonNull.length) return null;
      const text = escapeLike(String(nonNull[0]));
      const pattern = f.op === "startsWith" ? `${text}%` : `%${text}%`;
      const colText = column.dataType === "string" ? expr : dialect.text(expr);
      const like = dialect.like(colText, params.add(pattern));
      return f.op === "notContains"
        ? `(NOT (${like}) OR ${expr} IS NULL)`
        : like;
    }
    case "isNull":
      return `${expr} IS NULL`;
    case "notNull":
      return `${expr} IS NOT NULL`;
    default:
      throw new QueryError("不支持的筛选方式");
  }
}

/** 度量值表达式 → SQL（只用于在数据库里排序、取前 N；最终数值在程序里算） */
function exprSql(
  e: MeasureExpr,
  leaf: (agg: Agg, field: FieldRef) => string,
): string {
  if (e.t === "agg") return leaf(e.agg, e.field);
  if (e.t === "num") return Number.isFinite(e.v) ? String(e.v) : "0";
  const a = exprSql(e.a, leaf);
  const b = exprSql(e.b, leaf);
  if (e.op === "/") return `((${a}) * 1.0 / NULLIF((${b}), 0))`;
  const operator = OPERATORS.get(e.op);
  if (!operator) throw new QueryError("不支持的度量值运算符", "invalid_measure");
  return `((${a}) ${operator} (${b}))`;
}

export function buildSql(
  model: ModelDoc,
  dialect: Dialect,
  q: HomeQuery,
): BuiltSql {
  for (const leaf of q.leaves) validateMeasureExpr({ ...leaf, t: "agg" });
  for (const order of q.order)
    if (order.kind === "measure") validateMeasureExpr(order.expr);
  const tables = new Map(model.tables.map((t) => [t.id, t]));
  const rootTable = tables.get(q.root);
  if (!rootTable) throw new QueryError("表已不在模型里");
  if (!q.dims.length && !q.leaves.length)
    throw new QueryError("没有可查询的字段");
  const qi = (s: string) => dialect.quote(s);
  const params = new Params();

  const { parent } = shortestPaths(model, q.root);
  const reachable = (id: string) => id === q.root || parent.has(id);

  for (const d of q.dims) {
    const { table } = findColumn(model, d.field);
    if (!reachable(table.id)) {
      throw new QueryError(
        `「${tableLabel(rootTable)}」和「${tableLabel(table)}」之间没有关联，请先到模型视图把它们连起来`,
        "no_relation",
      );
    }
  }
  for (const l of q.leaves) {
    findColumn(model, l.field);
    if (l.field.table !== q.root)
      throw new QueryError("内部错误：汇总列不在主表上");
  }
  const filters: FilterDef[] = [];
  const skipped: FilterDef[] = [];
  for (const f of q.filters) {
    findColumn(model, f.field);
    if (q.strictFilterIds?.has(f.id) && !reachable(f.field.table))
      throw new QueryError(
        "当前组件无法应用必需的数据权限范围，请联系管理员",
        "permission",
      );
    (reachable(f.field.table) ? filters : skipped).push(f);
  }

  // ---- 连接树：只保留通向用到的表的那些路径
  let aliasSeq = 0;
  const nodes = new Map<string, Node>();
  const ensure = (id: string): Node => {
    const hit = nodes.get(id);
    if (hit) return hit;
    const hop = id === q.root ? null : parent.get(id)!;
    const node: Node = {
      id,
      table: tables.get(id)!,
      alias: "",
      hop,
      children: [],
    };
    nodes.set(id, node);
    if (hop) ensure(hop.from).children.push(node);
    return node;
  };
  const rootNode = ensure(q.root);
  for (const d of q.dims) ensure(d.field.table);
  for (const f of filters) ensure(f.field.table);
  // 别名按先序分配，生成的 SQL 稳定、好读
  const assign = (n: Node) => {
    n.alias = `t${aliasSeq++}`;
    n.children.forEach(assign);
  };
  assign(rootNode);

  const colRef = (alias: string, name: string) => `${alias}.${qi(name)}`;
  const dimExpr = (d: QDim, alias: string): string => {
    const { column } = findColumn(model, d.field);
    const raw = colRef(alias, d.field.column);
    const isDate = column.dataType === "date" || column.dataType === "datetime";
    return isDate && d.grain && d.grain !== "raw"
      ? dialect.grain(raw, d.grain)
      : raw;
  };
  const joinOn = (child: Node, childExpr: string): string => {
    const hop = child.hop!;
    const parentNode = nodes.get(hop.from)!;
    const a = findColumn(model, {
      table: hop.from,
      column: hop.fromCol,
    }).column;
    const b = findColumn(model, { table: hop.to, column: hop.toCol }).column;
    const left = colRef(parentNode.alias, hop.fromCol);
    // 两边类型不一样（比如一边数字一边文本）时按文本比，免得数据库报类型错误
    return a.dataType === b.dataType
      ? `${childExpr} = ${left}`
      : `${dialect.text(childExpr)} = ${dialect.text(left)}`;
  };

  let subSeq = 0;
  interface Scope {
    from: string;
    where: string[];
    /** 分组字段 key → 在这一层 SELECT 里怎么引用 */
    lookup: Map<string, string>;
    tables: Set<string>;
    filtered: boolean;
  }
  const emit = (top: Node): Scope => {
    const own: Node[] = [];
    const downs: Node[] = [];
    const walk = (n: Node) => {
      own.push(n);
      for (const c of n.children) {
        if (c.hop!.kind === "up") walk(c);
        else downs.push(c);
      }
    };
    walk(top);

    let from = `${dialect.table(top.table.schema, top.table.name)} ${top.alias}`;
    for (const n of own.slice(1)) {
      from += ` LEFT JOIN ${dialect.table(n.table.schema, n.table.name)} ${n.alias} ON ${joinOn(n, colRef(n.alias, n.hop!.toCol))}`;
    }
    const ownIds = new Map(own.map((n) => [n.id, n]));
    const scope: Scope = {
      from: "",
      where: [],
      lookup: new Map(),
      tables: new Set(ownIds.keys()),
      filtered: false,
    };
    for (const d of q.dims) {
      const n = ownIds.get(d.field.table);
      if (n) scope.lookup.set(d.key, dimExpr(d, n.alias));
    }
    for (const f of filters) {
      const n = ownIds.get(f.field.table);
      if (!n) continue;
      const { column } = findColumn(model, f.field);
      const pred = predicate(
        f,
        colRef(n.alias, f.field.column),
        column,
        dialect,
        params,
      );
      if (!pred && q.strictFilterIds?.has(f.id))
        throw new QueryError(
          "数据权限范围为空或配置不完整，请联系管理员",
          "permission",
        );
      if (pred) {
        scope.where.push(pred);
        scope.filtered = true;
      }
    }
    for (const d of downs) {
      const sub = emit(d);
      const alias = `s${subSeq++}`;
      const exposed = [...sub.lookup.entries()];
      const items = [
        `${colRef(d.alias, d.hop!.toCol)} AS ${qi("k")}`,
        ...exposed.map(([, sql], i) => `${sql} AS ${qi(`c${i}`)}`),
      ];
      const subSql = `SELECT DISTINCT ${items.join(", ")} FROM ${sub.from}${sub.where.length ? ` WHERE ${sub.where.join(" AND ")}` : ""}`;
      // 子查询里带了筛选时必须用内连接，筛选才会作用到主表
      from += ` ${sub.filtered ? "INNER" : "LEFT"} JOIN (${subSql}) ${alias} ON ${joinOn(d, `${alias}.${qi("k")}`)}`;
      exposed.forEach(([key], i) =>
        scope.lookup.set(key, `${alias}.${qi(`c${i}`)}`),
      );
      sub.tables.forEach((t) => scope.tables.add(t));
      if (sub.filtered) scope.filtered = true;
    }
    scope.from = from;
    return scope;
  };

  const scope = emit(rootNode);
  const dimSql = q.dims.map((d) => scope.lookup.get(d.key)!);
  const leafSqlOf = (agg: Agg, field: FieldRef): string => {
    const { column } = findColumn(model, field);
    return dialect.agg(agg, colRef(rootNode.alias, field.column), column);
  };
  const leafSql = q.leaves.map((l) => leafSqlOf(l.agg, l.field));

  const select = [
    ...dimSql.map((s, i) => `${s} AS ${qi(`d${i}`)}`),
    ...leafSql.map((s, i) => `${s} AS ${qi(`m${i}`)}`),
  ];
  const { top, tail } = dialect.limit(Math.max(1, Math.floor(q.limit)));
  let sql = `SELECT ${top}${select.join(", ")} FROM ${scope.from}`;
  if (scope.where.length) sql += ` WHERE ${scope.where.join(" AND ")}`;
  if (dimSql.length) {
    sql += ` GROUP BY ${dimSql.join(", ")}`;
    const order: string[] = [];
    for (const o of q.order) {
      const expr =
        o.kind === "dim" ? dimSql[o.index] : exprSql(o.expr, leafSqlOf);
      if (!expr) continue;
      // 空值一律排最后，三种数据库表现一致
      order.push(
        dialect.orderBy(
          expr,
          o.dir === "desc" ? "DESC" : "ASC",
          o.kind === "dim" ? `d${o.index}` : undefined,
        ),
      );
    }
    if (order.length) sql += ` ORDER BY ${order.join(", ")}`;
  }
  sql += tail;

  return { ...params.finalize(sql, dialect), skipped };
}
