// 三种数据库在写法上的差别都收在这里，查询生成器只和 Dialect 打交道。
import type {
  Agg,
  DataType,
  DateGrain,
  DbKind,
} from "../../../shared/types.ts";

export interface ColMeta {
  dataType: DataType;
  dbType: string;
}

export interface Dialect {
  kind: DbKind;
  defaultPort: number;
  quote(ident: string): string;
  table(schema: string, name: string): string;
  /** 第 n 个参数（从 1 开始）的占位符 */
  placeholder(n: number): string;
  /** 限制行数：top 紧跟在 SELECT 后面，tail 放在语句末尾 */
  limit(n: number): { top: string; tail: string };
  /** 把日期列截到年/季/月/日，结果是可按字典序排序的文本 */
  grain(col: string, grain: DateGrain): string;
  agg(agg: Agg, col: string, meta: ColMeta): string;
  /** 转成文本，用于「包含」这类匹配 */
  text(col: string): string;
  /** 不区分大小写的 LIKE，转义符固定为 ! */
  like(colText: string, placeholder: string): string;
  /** ORDER BY 的一项，空值一律排最后。alias 是这个表达式在 SELECT 里的别名（分组字段才有） */
  orderBy(expr: string, dir: "ASC" | "DESC", alias?: string): string;
}

const standardAgg = (agg: Agg, col: string): string => {
  switch (agg) {
    case "sum":
      return `SUM(${col})`;
    case "avg":
      return `AVG(${col})`;
    case "min":
      return `MIN(${col})`;
    case "max":
      return `MAX(${col})`;
    case "count":
      return `COUNT(${col})`;
    case "countDistinct":
      return `COUNT(DISTINCT ${col})`;
  }
};

export const postgres: Dialect = {
  kind: "postgres",
  defaultPort: 5432,
  quote: (s) => `"${s.replace(/"/g, '""')}"`,
  table(schema, name) {
    return schema
      ? `${this.quote(schema)}.${this.quote(name)}`
      : this.quote(name);
  },
  placeholder: (n) => `$${n}`,
  limit: (n) => ({ top: "", tail: ` LIMIT ${n}` }),
  grain(col, grain) {
    const fmt = {
      year: "YYYY",
      quarter: 'YYYY"-Q"Q',
      month: "YYYY-MM",
      day: "YYYY-MM-DD",
    }[grain];
    return `to_char(${col}, '${fmt}')`;
  },
  agg: (agg, col) => standardAgg(agg, col),
  text: (col) => `CAST(${col} AS text)`,
  like: (col, ph) => `${col} ILIKE ${ph} ESCAPE '!'`,
  orderBy: (expr, dir) => `${expr} ${dir} NULLS LAST`,
};

const MSSQL_INT_TYPES = new Set(["int", "smallint", "tinyint", "bigint"]);

export const mssql: Dialect = {
  kind: "mssql",
  defaultPort: 1433,
  quote: (s) => `[${s.replace(/]/g, "]]")}]`,
  table(schema, name) {
    return schema
      ? `${this.quote(schema)}.${this.quote(name)}`
      : this.quote(name);
  },
  placeholder: (n) => `@p${n}`,
  limit: (n) => ({ top: `TOP (${n}) `, tail: "" }),
  grain(col, grain) {
    switch (grain) {
      case "year":
        return `CONVERT(char(4), ${col}, 120)`;
      case "month":
        return `CONVERT(char(7), ${col}, 120)`;
      case "day":
        return `CONVERT(char(10), ${col}, 120)`;
      case "quarter":
        return `CASE WHEN ${col} IS NULL THEN NULL ELSE CONCAT(DATEPART(year, ${col}), '-Q', DATEPART(quarter, ${col})) END`;
    }
  },
  agg(agg, col, meta) {
    const base = meta.dbType.toLowerCase().replace(/\(.*$/, "").trim();
    switch (agg) {
      case "sum":
        // 整数列求和容易溢出 int，统一提到 bigint
        return MSSQL_INT_TYPES.has(base)
          ? `SUM(CAST(${col} AS bigint))`
          : `SUM(${col})`;
      case "avg":
        // 整数列的 AVG 会被截成整数
        return `AVG(CAST(${col} AS float))`;
      case "count":
        return `COUNT_BIG(${col})`;
      case "countDistinct":
        return `COUNT_BIG(DISTINCT ${col})`;
      default:
        return standardAgg(agg, col);
    }
  },
  text: (col) => `CAST(${col} AS nvarchar(4000))`,
  like: (col, ph) => `${col} LIKE ${ph} ESCAPE '!'`,
  orderBy: (expr, dir) =>
    `CASE WHEN ${expr} IS NULL THEN 1 ELSE 0 END, ${expr} ${dir}`,
};

export const mysql: Dialect = {
  kind: "mysql",
  defaultPort: 3306,
  quote: (s) => `\`${s.replace(/`/g, "``")}\``,
  table(schema, name) {
    return schema
      ? `${this.quote(schema)}.${this.quote(name)}`
      : this.quote(name);
  },
  placeholder: () => "?",
  limit: (n) => ({ top: "", tail: ` LIMIT ${n}` }),
  grain(col, grain) {
    switch (grain) {
      case "year":
        return `DATE_FORMAT(${col}, '%Y')`;
      case "month":
        return `DATE_FORMAT(${col}, '%Y-%m')`;
      case "day":
        return `DATE_FORMAT(${col}, '%Y-%m-%d')`;
      case "quarter":
        return `CONCAT(YEAR(${col}), '-Q', QUARTER(${col}))`;
    }
  },
  agg: (agg, col) => standardAgg(agg, col),
  text: (col) => `CAST(${col} AS CHAR)`,
  like: (col, ph) => `${col} LIKE ${ph} ESCAPE '!'`,
  // 开着 ONLY_FULL_GROUP_BY 时，分组表达式不能再套一层写进 ORDER BY，改用 SELECT 里的别名
  orderBy(expr, dir, alias) {
    const e = alias ? this.quote(alias) : expr;
    return `${e} IS NULL, ${e} ${dir}`;
  },
};

export const sqlite: Dialect = {
  ...postgres,
  kind: "sqlite",
  defaultPort: 0,
  like: (col, ph) => `${col} LIKE ${ph} ESCAPE '!'`,
  placeholder: () => "?",
  grain(col, grain) {
    if (grain === "quarter")
      return `strftime('%Y',${col}) || '-Q' || CAST((CAST(strftime('%m',${col}) AS INTEGER)+2)/3 AS INTEGER)`;
    return `strftime('${{ year: "%Y", month: "%Y-%m", day: "%Y-%m-%d" }[grain]}',${col})`;
  },
};
export const DIALECTS: Record<DbKind, Dialect> = {
  postgres,
  mssql,
  mysql,
  sqlite,
};

/** LIKE 里的通配符转义（转义符 !） */
export function escapeLike(text: string): string {
  return text.replace(/[!%_\[]/g, (c) => `!${c}`);
}
