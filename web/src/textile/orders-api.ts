import type {
  FlowContext,
  OrderView,
  TextileOrder,
} from "../../../shared/orders.ts";
import { call } from "../api.ts";
import type { TextileFlow } from "../../../shared/textile.ts";
export const orderApi = {
  list: () => call<OrderView[]>("GET", "/api/textile/orders"),
  get: (id: string) => call<OrderView>("GET", `/api/textile/orders/${id}`),
  save: (order: TextileOrder) =>
    call<TextileOrder>(
      order.revision ? "PUT" : "POST",
      `/api/textile/orders${order.revision ? `/${order.id}` : ""}`,
      order,
    ),
  demo: () => call<TextileOrder>("POST", "/api/textile/order-demo"),
  context: (id: string, published: boolean) =>
    call<FlowContext | null>(
      "GET",
      `/api/textile/flows/${id}/context?mode=${published ? "published" : "draft"}`,
    ),
  batch: (
    order: TextileOrder,
    lineId: string,
    batch: string,
    purpose: "normal" | "repair",
    parentFlowId: string | null,
  ) => {
    const line = order.lines.find((l) => l.id === lineId)!;
    return call<TextileFlow>("POST", "/api/textile/flows", {
      lineId,
      batch,
      purpose,
      parentFlowId,
      name: `${line.colorName || line.colorNo || "色号任务"} · ${batch}`,
      orderNo: order.orderNo,
      colorNumber: line.colorNo,
    });
  },
  link: (
    flowId: string,
    lineId: string,
    batch: string,
    purpose: "normal" | "repair",
    parentFlowId: string | null,
  ) =>
    call("PUT", `/api/textile/flows/${flowId}/order-link`, {
      lineId,
      batch,
      purpose,
      parentFlowId,
    }),
  sources: (id: string, kind: string, q: string, after = "") =>
    call<{
      items: {
        key: string;
        orderNo: string;
        customer: string;
        dueDate: string | null;
      }[];
      next: string | null;
    }>(
      "GET",
      `/api/textile/sources/${id}/orders?kind=${kind}&q=${encodeURIComponent(q)}&after=${encodeURIComponent(after)}`,
    ),
  import: (id: string, kind: string, key: string) =>
    call<TextileOrder>("POST", `/api/textile/sources/${id}/import-order`, {
      kind,
      key,
    }),
};
