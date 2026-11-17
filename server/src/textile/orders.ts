import type { DatabaseSync } from "node:sqlite";
import { textileId } from "../../../shared/textile.ts";
import type { FlowLink, TextileOrder } from "../../../shared/orders.ts";
import { TextileError } from "./model.ts";

const text = (v: unknown, max = 200): string => {
  if (typeof v !== "string" || v.length > max)
    throw new TextileError("订单文字格式不对或内容过长");
  return v.trim();
};
const identifier = (v: unknown) => {
  const s = text(v, 100);
  if (!/^[\w-]+$/.test(s)) throw new TextileError("订单标识格式不对");
  return s;
};
const nullable = (v: unknown) => (v == null || v === "" ? null : text(v, 500));
const date = (v: unknown) => {
  const s = nullable(v);
  if (s && (!/^\d{4}-\d{2}-\d{2}$/.test(s) || !Number.isFinite(Date.parse(s))))
    throw new TextileError("交期格式须为 YYYY-MM-DD");
  return s;
};
export function readOrder(value: any): TextileOrder {
  if (
    !value ||
    !["sample", "production", "unlinked"].includes(value.kind) ||
    !Array.isArray(value.lines) ||
    !value.lines.length ||
    value.lines.length > 1000
  )
    throw new TextileError("订单至少需要一条明细，最多1000条");
  const lines = value.lines.map((l: any) => {
    if (
      !l ||
      (l.quantity !== null &&
        (typeof l.quantity !== "number" ||
          !Number.isFinite(l.quantity) ||
          l.quantity < 0))
    )
      throw new TextileError("数量须为空或非负数");
    return {
      id: identifier(l.id),
      sourceKey: nullable(l.sourceKey),
      colorNumberId: nullable(l.colorNumberId),
      lineNo: text(l.lineNo),
      colorNo: text(l.colorNo),
      colorName: text(l.colorName),
      material: text(l.material, 500),
      quantity: l.quantity,
      unit: text(l.unit, 50),
      dueDate: date(l.dueDate),
      sourceMissing: l.sourceMissing === true,
    };
  });
  if (new Set(lines.map((l: any) => l.id)).size !== lines.length)
    throw new TextileError("明细标识重复");
  if (!Number.isInteger(value.revision) || value.revision < 0)
    throw new TextileError("订单版本号不对");
  const source = value.source;
  if (source && !["sample", "production"].includes(source.kind))
    throw new TextileError("来源订单类型不对");
  return {
    id: identifier(value.id),
    revision: value.revision,
    kind: value.kind,
    orderNo: text(value.orderNo),
    customer: text(value.customer),
    dueDate: date(value.dueDate),
    source: source
      ? {
          datasourceId: identifier(source.datasourceId),
          kind: source.kind,
          key: text(source.key, 500),
        }
      : null,
    relatedOrderId: value.relatedOrderId
      ? identifier(value.relatedOrderId)
      : null,
    relatedSourceKey: nullable(value.relatedSourceKey),
    demo: value.demo === true,
    updatedAt: new Date().toISOString(),
    lines,
  };
}

export class OrderRepository {
  private db: DatabaseSync;
  constructor(db: DatabaseSync) {
    this.db = db;
    db.exec(`CREATE TABLE IF NOT EXISTS textile_orders(id TEXT PRIMARY KEY,revision INTEGER NOT NULL,doc_json TEXT NOT NULL,source_ds TEXT,source_kind TEXT,source_key TEXT,UNIQUE(source_ds,source_kind,source_key));
      CREATE TABLE IF NOT EXISTS textile_order_lines(id TEXT PRIMARY KEY,order_id TEXT NOT NULL REFERENCES textile_orders(id),doc_json TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS textile_flow_links(flow_id TEXT PRIMARY KEY REFERENCES textile_flows(id),line_id TEXT NOT NULL REFERENCES textile_order_lines(id),batch TEXT NOT NULL,purpose TEXT NOT NULL,parent_flow_id TEXT REFERENCES textile_flows(id));
      CREATE INDEX IF NOT EXISTS textile_flow_links_line ON textile_flow_links(line_id);`);
  }
  all(): TextileOrder[] {
    return (
      this.db
        .prepare("SELECT doc_json FROM textile_orders ORDER BY rowid DESC")
        .all() as { doc_json: string }[]
    ).map((r) => JSON.parse(r.doc_json));
  }
  get(id: string): TextileOrder | null {
    const r = this.db
      .prepare("SELECT doc_json FROM textile_orders WHERE id=?")
      .get(id) as { doc_json: string } | undefined;
    return r ? JSON.parse(r.doc_json) : null;
  }
  bySource(ds: string, kind: string, key: string): TextileOrder | null {
    const r = this.db
      .prepare(
        "SELECT id FROM textile_orders WHERE source_ds=? AND source_kind=? AND source_key=?",
      )
      .get(ds, kind, key) as { id: string } | undefined;
    return r ? this.get(r.id) : null;
  }
  save(input: unknown): TextileOrder {
    const order = readOrder(input);
    const old = this.get(order.id);
    if (old ? old.revision !== order.revision : order.revision !== 0)
      throw new TextileError("订单已更新，请刷新后重试", 409);
    if (old && JSON.stringify(old.source) !== JSON.stringify(order.source))
      throw new TextileError("订单来源不可改写");
    if (old?.lines.some((l) => !order.lines.some((n) => n.id === l.id)))
      throw new TextileError("已有明细请保留，避免历史流程失去归属");
    order.revision++;
    this.db.exec("SAVEPOINT save_order");
    try {
      this.db
        .prepare(
          "INSERT INTO textile_orders VALUES(?,?,?,?,?,?) ON CONFLICT(id) DO UPDATE SET revision=excluded.revision,doc_json=excluded.doc_json",
        )
        .run(
          order.id,
          order.revision,
          JSON.stringify(order),
          order.source?.datasourceId ?? null,
          order.source?.kind ?? null,
          order.source?.key ?? null,
        );
      for (const line of order.lines) {
        const owner = this.db
          .prepare("SELECT order_id FROM textile_order_lines WHERE id=?")
          .get(line.id) as { order_id: string } | undefined;
        if (owner && owner.order_id !== order.id)
          throw new TextileError("明细已属于其他订单");
        this.db
          .prepare(
            "INSERT INTO textile_order_lines VALUES(?,?,?) ON CONFLICT(id) DO UPDATE SET doc_json=excluded.doc_json",
          )
          .run(line.id, order.id, JSON.stringify(line));
      }
      this.db.exec("RELEASE save_order");
      return order;
    } catch (e) {
      this.db.exec("ROLLBACK TO save_order; RELEASE save_order");
      throw e;
    }
  }
  links(): FlowLink[] {
    return this.db
      .prepare(
        "SELECT flow_id AS flowId,line_id AS lineId,batch,purpose,parent_flow_id AS parentFlowId FROM textile_flow_links",
      )
      .all() as unknown as FlowLink[];
  }
  lineOwner(lineId: string) {
    const row = this.db
      .prepare("SELECT order_id FROM textile_order_lines WHERE id=?")
      .get(lineId) as { order_id: string } | undefined;
    return row ? this.get(row.order_id) : null;
  }
  link(input: FlowLink, checkOnly = false) {
    const flowId = identifier(input.flowId),
      lineId = identifier(input.lineId),
      batch = text(input.batch);
    if (!batch) throw new TextileError("请输入批次／缸次名称");
    if (!this.lineOwner(lineId)) throw new TextileError("订单明细不存在", 404);
    if (!["normal", "repair"].includes(input.purpose))
      throw new TextileError("批次类型不对");
    const parent = input.parentFlowId ? identifier(input.parentFlowId) : null;
    const links = this.links();
    if (
      parent &&
      (parent === flowId ||
        !links.some((l) => l.flowId === parent && l.lineId === lineId))
    )
      throw new TextileError("来源批次须为同一订单明细中的其他批次");
    const seen = new Set([flowId]);
    let cursor = parent;
    while (cursor) {
      if (seen.has(cursor)) throw new TextileError("批次来源不能形成回路");
      seen.add(cursor);
      cursor = links.find((l) => l.flowId === cursor)?.parentFlowId ?? null;
    }
    if (
      links.some(
        (l) => l.flowId !== flowId && l.lineId === lineId && l.batch === batch,
      )
    )
      throw new TextileError("该明细已有同名批次");
    const old = links.find((l) => l.flowId === flowId);
    if (
      old &&
      old.lineId !== lineId &&
      links.some((l) => l.parentFlowId === flowId)
    )
      throw new TextileError("该批次已有后续批次，请先处理来源关系");
    if (checkOnly) return;
    this.db
      .prepare(
        "INSERT INTO textile_flow_links VALUES(?,?,?,?,?) ON CONFLICT(flow_id) DO UPDATE SET line_id=excluded.line_id,batch=excluded.batch,purpose=excluded.purpose,parent_flow_id=excluded.parent_flow_id",
      )
      .run(flowId, lineId, batch, input.purpose, parent);
  }
  /** 旧任务逐条迁移，绝不依据订单号／色号文本自动合并。 */
  migrateLegacy(
    flows: {
      id: string;
      orderNo: string;
      colorNumber: string;
      demo: boolean;
    }[],
  ) {
    const linked = new Set(this.links().map((l) => l.flowId));
    for (const f of flows)
      if (!linked.has(f.id)) {
        this.db.exec("SAVEPOINT legacy_order");
        try {
          const order = this.save({
            id: textileId("order"),
            revision: 0,
            kind: "unlinked",
            orderNo: f.orderNo,
            customer: "",
            dueDate: null,
            source: null,
            relatedOrderId: null,
            relatedSourceKey: null,
            demo: f.demo,
            lines: [
              {
                id: textileId("line"),
                sourceKey: null,
                colorNumberId: null,
                lineNo: "1",
                colorNo: f.colorNumber,
                colorName: "",
                material: "",
                quantity: null,
                unit: "",
                dueDate: null,
              },
            ],
          });
          this.link({
            flowId: f.id,
            lineId: order.lines[0]!.id,
            batch: "原有任务 · 待确认归属",
            purpose: "normal",
            parentFlowId: null,
          });
          this.db.exec("RELEASE legacy_order");
        } catch (e) {
          this.db.exec("ROLLBACK TO legacy_order; RELEASE legacy_order");
          throw e;
        }
      }
  }
}
