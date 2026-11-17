import {
  activeMeasurement,
  activeStandard,
  comparable,
  TEXTILE_STAGES,
  type TextileFlow,
} from "./textile.ts";
import { deltaE00, measurementColor } from "./textile-color.ts";

export type OrderKind = "sample" | "production" | "unlinked";
export interface OrderSource {
  datasourceId: string;
  kind: "sample" | "production";
  key: string;
}
export interface OrderLine {
  id: string;
  sourceKey: string | null;
  colorNumberId: string | null;
  lineNo: string;
  colorNo: string;
  colorName: string;
  material: string;
  quantity: number | null;
  unit: string;
  dueDate: string | null;
  sourceMissing?: boolean;
}
export interface TextileOrder {
  id: string;
  revision: number;
  kind: OrderKind;
  orderNo: string;
  customer: string;
  dueDate: string | null;
  source: OrderSource | null;
  relatedOrderId: string | null;
  relatedSourceKey: string | null;
  demo: boolean;
  updatedAt: string;
  lines: OrderLine[];
}
export interface FlowLink {
  flowId: string;
  lineId: string;
  batch: string;
  purpose: "normal" | "repair";
  parentFlowId: string | null;
}
export interface BatchSummary extends FlowLink {
  name: string;
  confirmed: boolean;
  dirty: boolean;
  updatedAt: string;
  revision: number;
  color: string | null;
  stage: string;
  stageIndex: number;
  quality: string;
  attention: boolean;
  hasFinishedSample: boolean;
}
export interface OrderView extends TextileOrder {
  lines: (OrderLine & { batches: BatchSummary[] })[];
}
export interface FlowContext {
  order: TextileOrder;
  line: OrderLine;
  link: FlowLink;
  batches: BatchSummary[];
}
export const ORDER_KIND_LABEL: Record<OrderKind, string> = {
  sample: "打样单",
  production: "生产订单",
  unlinked: "待关联任务",
};

export function flowProgress(flow: TextileFlow) {
  const adopted = flow.samples.filter((s) => s.adopted);
  const stageIndex = Math.max(
    -1,
    ...adopted.map((s) => TEXTILE_STAGES.indexOf(s.stage)),
  );
  const latest = adopted.filter(
    (s) => TEXTILE_STAGES.indexOf(s.stage) === stageIndex,
  );
  const standard = activeStandard(flow);
  const qualityOf = (s: (typeof latest)[number]) => {
    const m = activeMeasurement(s);
    if (!m) return "未测";
    if (!standard || !comparable(m, standard)) return "条件待补或不一致";
    const delta = deltaE00(m.lab, standard.lab);
    if (delta === null) return "色度值待补";
    if (flow.tolerance === null) return "未设限值";
    return delta > flow.tolerance ? "超差" : "符合限值";
  };
  const qualities = latest.map(qualityOf);
  const quality = qualities.includes("超差")
    ? "超差"
    : (qualities.find((q) => q !== "符合限值") ??
      (qualities.length ? "符合限值" : "未测"));
  return {
    stageIndex,
    stage: TEXTILE_STAGES[stageIndex] ?? "待开始",
    quality,
    attention: adopted.some((s) => qualityOf(s) === "超差"),
    hasFinishedSample: latest.some(
      (s) => s.stage === "成品样" && activeMeasurement(s) !== null,
    ),
    color: measurementColor(
      latest.map(activeMeasurement).find((m) => m !== null) ?? standard,
    ),
  };
}
export function orderState(
  order: OrderView,
  today = new Date().toISOString().slice(0, 10),
) {
  const batches = order.lines.flatMap((l) => l.batches);
  const finished =
    order.lines.length > 0 &&
    order.lines.every(
      (l) =>
        l.batches.length > 0 &&
        l.batches.every((b) => b.confirmed && b.hasFinishedSample),
    );
  const overdue = order.lines.some((l) => {
    const date = l.dueDate ?? order.dueDate;
    return (
      !!date &&
      date.slice(0, 10) < today &&
      !(
        l.batches.length &&
        l.batches.every((b) => b.confirmed && b.hasFinishedSample)
      )
    );
  });
  const attention =
    overdue || batches.some((b) => b.attention || b.purpose === "repair");
  const state =
    order.kind === "unlinked"
      ? "待关联"
      : !batches.length || !batches.some((b) => b.confirmed)
        ? "待确认"
        : finished
          ? "有成品样"
          : "进行中";
  return { state, overdue, attention, finished };
}
