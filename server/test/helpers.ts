import type {
  DbKind,
  ModelDoc,
  ModelTable,
  Relationship,
} from "../../shared/types.ts";
import { parseConnString } from "../src/db/connstring.ts";
import { DIALECTS } from "../src/db/dialect.ts";
import { openDriver, tableKey, type Driver } from "../src/db/drivers.ts";
import type { RunCtx } from "../src/engine/run.ts";

export const SAMPLE_TABLES = [
  "regions",
  "categories",
  "customers",
  "products",
  "orders",
  "order_items",
  "sales_targets",
  "v_order_summary",
];

export const TEST_ENV: Partial<Record<DbKind, string>> = {
  postgres: "CUSTOMCHARTS_TEST_POSTGRES",
  mssql: "CUSTOMCHARTS_TEST_MSSQL",
  mysql: "CUSTOMCHARTS_TEST_MYSQL",
};

export async function openTest(kind: DbKind): Promise<Driver | null> {
  const name = TEST_ENV[kind];
  if (!name) return null;
  // Explicit process-only opt-in: never discover machine/user or legacy business credentials.
  if (process.env.CUSTOMCHARTS_TEST_DEDICATED !== "1") {
    if (process.env.CUSTOMCHARTS_TEST_STRICT === "1")
      throw new Error("Dedicated test databases must be explicitly enabled");
    return null;
  }
  const raw = process.env[name];
  if (!raw) {
    if (process.env.CUSTOMCHARTS_TEST_STRICT === "1") throw new Error(`Missing ${name}`);
    return null;
  }
  const cfg = parseConnString(kind, raw);
  if (cfg.database !== "customcharts_test") throw new Error("Tests require the dedicated customcharts_test database");
  return openDriver(cfg);
}

/** 读表结构，按外键自动连线（外键一端是多，被引用一端是一），得到一个可直接查询的模型 */
export async function sampleModel(driver: Driver): Promise<ModelDoc> {
  const all = await driver.listTables();
  const picked = all.filter((t) => SAMPLE_TABLES.includes(t.name));
  const cols = await driver.listColumns(picked);
  const tables: ModelTable[] = picked.map((t, i) => ({
    id: t.name,
    schema: t.schema,
    name: t.name,
    kind: t.kind,
    columns: (cols[tableKey(t)] ?? []).map((c) => ({ ...c })),
    x: i * 40,
    y: i * 40,
  }));
  const ids = new Set(tables.map((t) => t.id));
  const relationships: Relationship[] = (await driver.listForeignKeys())
    .filter((fk) => ids.has(fk.table) && ids.has(fk.refTable))
    .map((fk, i) => ({
      id: `rel${i}`,
      fromTable: fk.table,
      fromColumn: fk.column,
      fromCard: "many",
      toTable: fk.refTable,
      toColumn: fk.refColumn,
      toCard: "one",
      active: true,
    }));
  return { tables, relationships, measures: [] };
}

export function ctxOf(driver: Driver, model: ModelDoc): RunCtx {
  return {
    dsId: `test-${driver.kind}`,
    model,
    driver,
    dialect: DIALECTS[driver.kind],
    sql: [],
    warnings: new Set(),
  };
}

export const num = (v: unknown): number => Number(v);
export const close = (a: number, b: number, eps = 0.01) =>
  Math.abs(a - b) <= eps;
