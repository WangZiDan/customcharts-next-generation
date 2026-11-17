import type { Driver } from "../db/drivers.ts";
import { DIALECTS, escapeLike } from "../db/dialect.ts";
import type { OrderKind, TextileOrder } from "../../../shared/orders.ts";
import { textileId } from "../../../shared/textile.ts";
import { TextileError } from "./model.ts";

const HEADERS = [
  "id",
  "order_no",
  "sales_order_no",
  "sample_order_no",
  "customer_id",
  "customer_name_text",
  "delivery_date",
  "plan_delivery_date",
  "order_id",
  "deleted_in_source",
];
const LINES = [
  "id",
  "order_id",
  "sample_order_id",
  "order_line_no",
  "line_no",
  "color_number_id",
  "color_no_text",
  "color_name",
  "material_name_sample",
  "material_no_sample",
  "raw_fabric_no",
  "material_id",
  "qty_order",
  "unit_order",
  "sample_qty",
  "qty_request",
  "unit",
  "delivery_date",
  "deleted_in_source",
];
const str = (v: unknown) => (v == null ? "" : String(v));
const nullable = (v: unknown) => (v == null || v === "" ? null : String(v));
const day = (v: unknown) =>
  /^\d{4}-\d{2}-\d{2}/.test(str(v)) ? str(v).slice(0, 10) : null;
async function columns(
  driver: Driver,
  name: string,
  requested: string[],
  required: string[],
) {
  const t = { schema: "orders", name };
  if (
    !(await driver.listTables()).some(
      (x) => x.schema === t.schema && x.name === t.name,
    )
  )
    throw new TextileError(
      `该数据源没有 orders.${name}，请选择包含订单数据的数据源`,
    );
  const meta = (await driver.listColumns([t]))[`orders.${name}`] ?? [];
  const names = new Set(meta.map((c) => c.name));
  if (required.some((k) => !names.has(k)))
    throw new TextileError(`orders.${name} 缺少必要关联字段`);
  return {
    selected: requested.filter((k) => names.has(k)),
    active: meta.some(
      (c) => c.name === "deleted_in_source" && c.dataType === "boolean",
    ),
  };
}
async function rows(
  driver: Driver,
  name: string,
  requested: string[],
  required: string[],
  options: {
    key?: string;
    parent?: { field: string; key: string };
    query?: string;
    after?: string;
    limit: number;
  },
) {
  const { selected, active } = await columns(driver, name, requested, required);
  const d = DIALECTS[driver.kind],
    params: unknown[] = [],
    clauses: string[] = [];
  const bind = (v: unknown) => {
    params.push(v);
    return d.placeholder(params.length);
  };
  if (active) clauses.push(`${d.quote("deleted_in_source")}=${bind(false)}`);
  if (options.key) clauses.push(`${d.quote("id")}=${bind(options.key)}`);
  if (options.parent)
    clauses.push(
      `${d.quote(options.parent.field)}=${bind(options.parent.key)}`,
    );
  if (options.after) clauses.push(`${d.quote("id")}>${bind(options.after)}`);
  if (options.query) {
    const searches = selected.filter((k) =>
      [
        "order_no",
        "sales_order_no",
        "sample_order_no",
        "customer_name_text",
      ].includes(k),
    );
    if (searches.length)
      clauses.push(
        `(${searches.map((k) => d.like(d.text(d.quote(k)), bind(`%${escapeLike(options.query!)}%`))).join(" OR ")})`,
      );
  }
  const { top, tail } = d.limit(options.limit);
  const result = await driver.query(
    `SELECT ${top}${selected.map((k) => d.quote(k)).join(",")} FROM ${d.table("orders", name)}${clauses.length ? ` WHERE ${clauses.join(" AND ")}` : ""} ORDER BY ${d.quote("id")}${tail}`,
    params,
  );
  return result.rows.map((row) =>
    Object.fromEntries(selected.map((k, i) => [k, row[i]])),
  );
}
async function customer(driver: Driver, id: unknown) {
  if (id == null) return "";
  const t = { schema: "dim", name: "customer" };
  if (
    !(await driver.listTables()).some(
      (x) => x.schema === t.schema && x.name === t.name,
    )
  )
    return "";
  const names = new Set(
    ((await driver.listColumns([t]))["dim.customer"] ?? []).map((c) => c.name),
  );
  const col = ["customer_name", "customer_full_name"].find((k) => names.has(k));
  if (!names.has("id") || !col) return "";
  const d = DIALECTS[driver.kind],
    { top, tail } = d.limit(1);
  const result = await driver.query(
    `SELECT ${top}${d.quote(col)} FROM ${d.table(t.schema, t.name)} WHERE ${d.quote("id")}=${d.placeholder(1)}${tail}`,
    [id],
  );
  return str(result.rows[0]?.[0]);
}
const table = (kind: OrderKind) =>
  kind === "sample" ? "sample_order" : "sales_order";
export async function sourceOrderList(
  driver: Driver,
  kind: "sample" | "production",
  query = "",
  after = "",
) {
  const found = await rows(driver, table(kind), HEADERS, ["id"], {
    query,
    after,
    limit: 31,
  });
  return {
    items: found.slice(0, 30).map((r) => ({
      key: str(r.id),
      orderNo: str(r.sample_order_no ?? r.order_no ?? r.sales_order_no),
      customer: str(r.customer_name_text),
      dueDate: day(r.delivery_date ?? r.plan_delivery_date),
    })),
    next: found.length > 30 ? str(found[29]!.id) : null,
  };
}
export async function sourceOrder(
  driver: Driver,
  datasourceId: string,
  kind: "sample" | "production",
  key: string,
): Promise<TextileOrder> {
  const [header] = await rows(driver, table(kind), HEADERS, ["id"], {
    key,
    limit: 1,
  });
  if (!header) throw new TextileError("来源订单不存在或已标记删除", 404);
  const parent = kind === "sample" ? "sample_order_id" : "order_id";
  const details = await rows(
    driver,
    `${table(kind)}_line`,
    LINES,
    ["id", parent],
    { parent: { field: parent, key }, limit: 1001 },
  );
  if (!details.length) throw new TextileError("来源订单没有可用明细");
  if (details.length > 1000)
    throw new TextileError(
      "订单超过1000条明细，请先拆分任务；没有导入截断数据",
    );
  return {
    id: textileId("order"),
    revision: 0,
    kind,
    orderNo: str(
      header.sample_order_no ?? header.order_no ?? header.sales_order_no,
    ),
    customer:
      str(header.customer_name_text) ||
      (await customer(driver, header.customer_id)),
    dueDate: day(header.delivery_date ?? header.plan_delivery_date),
    source: { datasourceId, kind, key },
    relatedOrderId: null,
    relatedSourceKey: kind === "sample" ? nullable(header.order_id) : null,
    demo: false,
    updatedAt: new Date().toISOString(),
    lines: details.map((r) => {
      const rawQty =
        kind === "sample" ? (r.sample_qty ?? r.qty_request) : r.qty_order;
      const n = rawQty == null || rawQty === "" ? null : Number(rawQty);
      return {
        id: textileId("line"),
        sourceKey: str(r.id),
        colorNumberId: nullable(r.color_number_id),
        lineNo: str(r.order_line_no ?? r.line_no),
        colorNo: str(r.color_no_text),
        colorName: str(r.color_name),
        material: str(
          r.material_name_sample ?? r.material_no_sample ?? r.raw_fabric_no,
        ),
        quantity: n !== null && Number.isFinite(n) && n >= 0 ? n : null,
        unit: str(r.unit_order ?? r.unit),
        dueDate: day(r.delivery_date),
      };
    }),
  };
}
