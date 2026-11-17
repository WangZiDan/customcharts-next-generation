import { textileDemo } from "../../../shared/textile-demo.ts";
import { textileId } from "../../../shared/textile.ts";
import type { TextileStore } from "./store.ts";

/** 全部为虚构数据，不访问来源库。 */
export function createOrderDemo(store: TextileStore) {
  const order = store.orders.save({
    id: textileId("order"),
    revision: 0,
    kind: "production",
    orderNo: "DEMO-2026-001",
    customer: "演示客户 · 虚构",
    dueDate: null,
    source: null,
    relatedOrderId: null,
    relatedSourceKey: null,
    demo: true,
    lines: ["青碧", "湖蓝"].map((name, i) => ({
      id: textileId("line"),
      sourceKey: null,
      colorNumberId: null,
      lineNo: String(i + 1),
      colorNo: `DEMO-${i + 1}`,
      colorName: name,
      material: "演示针织面料",
      quantity: (i + 1) * 500,
      unit: "kg",
      dueDate: null,
    })),
  });
  for (const [i, line] of order.lines.entries()) {
    const flow = textileDemo(textileId("flow"));
    flow.name = `${line.colorName} · 首缸`;
    flow.orderNo = order.orderNo;
    flow.colorNumber = line.colorNo;
    if (i === 1)
      flow.samples = flow.samples.filter((s) =>
        ["小样", "复样"].includes(s.stage),
      );
    const saved = store.save(flow);
    store.orders.link({
      flowId: saved.id,
      lineId: line.id,
      batch: "首缸",
      purpose: "normal",
      parentFlowId: null,
    });
    store.publish(saved.id, saved.revision, true, "all", []);
  }
  return order;
}
