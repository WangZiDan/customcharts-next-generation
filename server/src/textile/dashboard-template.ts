import type { FilterDef, Page, ReportDoc, Visual, WellItem } from "../../../shared/types.ts";
import { cardBlock, defaultCardTemplate } from "../../../shared/card-template.ts";
import { TEXTILE_STAGES } from "../../../shared/textile.ts";
import { textileTemplateDoc } from "./dataset.ts";

const ink = "#EDF3FA", muted = "#A9B9CE", surface = "#192B45", accent = "#53C7E8";
const field = (column: string, label?: string, agg: WellItem["agg"] = "none"): WellItem => ({
  id: `samples_${column}_${agg}`, kind: "column", field: { table: "samples", column }, agg, label,
  ...(agg !== "none" ? { format: { decimals: 0, unit: "none" as const } } : {}),
});
const filter = (column: string, values: FilterDef["values"]): FilterDef => ({
  id: `scope_${column}`, field: { table: "samples", column }, op: "in", values,
});
const visual = (id: string, type: Visual["type"], x: number, y: number, w: number, h: number, title = ""): Visual => ({
  id, type, x, y, w, h, z: 1, wells: {}, filters: [],
  format: {
    title: { show: !!title, text: title, fontSize: 22 }, padding: 20,
    border: { show: true, color: "#30445F", radius: 12 },
    table: { fontSize: 18, rowHeight: 40, totals: false, headerBg: "#203650", headerColor: muted, zebra: false },
  },
});
const text = (id: string, content: string, x: number, y: number, w: number, h: number, size = 18, color = muted): Visual => ({
  ...visual(id, "text", x, y, w, h),
  format: { title: { show: false }, background: { show: false }, border: { show: false }, padding: 0,
    text: { content, fontSize: size, color, bold: size >= 20, align: "left", valign: "middle" } },
});
const slicer = (id: string, column: string, title: string, x: number, y: number, w = 240): Visual => ({
  ...visual(id, "slicer", x, y, w, 88, title), wells: { axis: [field(column)] },
  format: { ...visual(id, "slicer", x, y, w, 88, title).format,
    padding: 12, title: { show: true, text: title, fontSize: 18 },
    slicer: { style: "dropdown", search: true, selectAll: true } },
});

/** A normal editable report document: all values use the existing read-only dataset/query engine. */
export function textileDashboardDoc(): ReportDoc {
  const visuals: Visual[] = [
    text("dashboard_title", "纺织订单与色彩品质", 40, 24, 960, 52, 32, ink),
    text("dashboard_subtitle", "从小样到成品，让每一次颜色确认有据可循", 40, 80, 940, 30),
    slicer("customer_filter", "customer", "客户", 1056, 28),
    slicer("order_filter", "order_no", "订单", 1312, 28, 248),
  ];
  const metrics = [
    { id: "orders_count", title: "关联订单", column: "order_no", note: "已有留样的订单 · 去重计数", filters: [] },
    { id: "batches_count", title: "关联批次", column: "flow_id", note: "已有留样的批次 · 去重计数", filters: [] },
    { id: "unmeasured_count", title: "待测样本", column: "id", note: "尚无当前测量记录", filters: [filter("quality", ["未测"])] },
    { id: "outliers_count", title: "超差样本", column: "id", note: "可比条件下 ΔE00 超过限值", filters: [filter("quality", ["超差"])] },
  ];
  metrics.forEach((m, i) => {
    const v = visual(m.id, "flowCard", 40 + i * 384, 144, 368, 126);
    v.wells = { values: [field(m.column, m.title, "countDistinct")] };
    v.filters = m.filters;
    v.description = m.note + "。随客户、订单及图表筛选同步更新；不是在制订单或生产完工数量。";
    v.format.flow = {
      fill: surface, stroke: i >= 2 ? "#716044" : "#30445F", strokeWidth: 1, radius: 12, align: "left",
      title: { text: m.title, fontSize: 20, color: muted }, main: { fontSize: 40, color: ink },
      sub: { text: m.note, fontSize: 18, color: muted },
    };
    visuals.push(v);
  });
  visuals.push(
    text("process_heading", "工序样本追踪", 40, 286, 500, 38, 24, ink),
    text("process_caption", "各阶段留样数量 / 不代表生产完成率", 1000, 290, 560, 30, 18),
  );
  TEXTILE_STAGES.forEach((stage, i) => {
    const v = visual(`stage_${i}`, "flowCard", 40 + i * 260, 336, 220, 132);
    v.wells = { values: [field("id", "留样数", "countDistinct")] };
    v.filters = [filter("stage", [stage])];
    v.description = `${stage}阶段的留样数，使用每个样本当前选中的测量记录。工序之间的线条表示顺序，不表示转化率。`;
    v.format.flow = {
      fill: i === 5 ? "#203D52" : surface, stroke: i === 5 ? accent : "#36516E", strokeWidth: 1.5, radius: 12,
      title: { text: stage, fontSize: 20, color: ink }, main: { fontSize: 38, color: ink },
      sub: { text: "份留样", fontSize: 18, color: muted },
    };
    visuals.push(v);
  });

  const orders = visual("order_overview", "table", 40, 500, 936, 294, "订单与交期");
  orders.description = "按订单号、客户、交期分组；只统计已有留样的订单。点击一行查看该订单色样。交期从早到晚排列，不判定是否逾期。";
  orders.wells = { columns: [field("order_no", "订单号"), field("customer", "客户"), field("due_date", "交期"), field("flow_id", "批次数", "countDistinct"), field("id", "留样数", "countDistinct")] };
  orders.sort = { itemId: field("due_date").id, dir: "asc" };
  orders.rowLink = { pageId: "colors", carry: [{ itemId: field("order_no").id, target: { table: "samples", column: "order_no" } }] };
  const quality = visual("quality_distribution", "barClustered", 1000, 500, 560, 294, "色差判定分布");
  quality.wells = { axis: [field("quality", "色差判定")], values: [field("id", "样本数", "countDistinct")] };
  quality.description = "按各样本当前测量判定统计，包括未测、条件待补或不一致、未设限值、符合限值和超差。点击条形筛选同页内容；可从图表菜单查看数据表。";
  quality.format = { ...quality.format, legend: { show: false }, labels: { show: true, color: ink, fontSize: 18 },
    catAxis: { fontSize: 18, line: false }, valAxis: { fontSize: 18, min: 0, decimals: 0 },
    bar: { maxWidth: 16, radius: 4 }, colors: { series: { "样本数": "#3987e5" } } };
  visuals.push(orders, quality);

  const swatches = visual("recent_samples", "colorCards", 40, 818, 936, 312, "最近测色色样");
  const swatchColumns = ["id", "color", "color_no", "stage", "quality", "recorded_at"];
  swatches.wells = { fields: swatchColumns.map((c) => field(c)) };
  swatches.sort = { itemId: field("recorded_at").id, dir: "desc" };
  swatches.filters = [{ id: "measured_only", field: { table: "samples", column: "recorded_at" }, op: "notNull", values: [] }];
  const template = defaultCardTemplate();
  Object.assign(template, { width: 210, height: 232, gap: 12, columns: 4, background: "#F3F4F6", border: "#D8DEE5", radius: 8, keyItemId: field("id").id });
  template.blocks = [];
  const swatch = cardBlock("swatch");
  Object.assign(swatch, { x: 8, y: 8, w: 194, h: 76, fontSize: 20, bindings: { color: field("color").id, title: field("color_no").id } });
  const stage = cardBlock("field");
  Object.assign(stage, { x: 12, y: 92, w: 186, h: 34, title: "阶段", color: "#25364A", fontSize: 18, bindings: { value: field("stage").id } });
  const qualityBlock = cardBlock("field");
  Object.assign(qualityBlock, { x: 12, y: 126, w: 186, h: 54, title: "判定", color: "#25364A", fontSize: 18, bindings: { value: field("quality").id } });
  const button = cardBlock("button");
  Object.assign(button, { x: 12, y: 184, w: 186, h: 36, text: "查看测量记录", color: "#164E70", fontSize: 18,
    link: { pageId: "history", carry: [{ itemId: field("id").id, target: { table: "measurements", column: "sample_id" } }] } });
  template.blocks.push(swatch, stage, qualityBlock, button);
  swatches.cardTemplate = template;
  swatches.description = "按当前测量的记录时间倒序排列，可滚动查看更多。色块为屏幕近似色；实际验色以标准光源及测量结果为准。";

  const exceptions = visual("attention_samples", "table", 1000, 818, 560, 312, "需要复核的色样");
  exceptions.wells = { columns: [field("order_no", "订单"), field("color_no", "色号"), field("quality", "原因")] };
  exceptions.filters = [filter("quality", ["超差", "未测", "条件待补或不一致", "未设限值"])];
  exceptions.rowLink = { pageId: "colors", carry: [
    { itemId: field("order_no").id, target: { table: "samples", column: "order_no" } },
    { itemId: field("color_no").id, target: { table: "samples", column: "color_no" } },
  ] };
  exceptions.description = "按订单、色号和复核原因分组；点击查看对应色样。空表表示当前筛选范围内没有这些复核项。";
  visuals.push(swatches, exceptions,
    text("footer_note", "统计口径：已有留样的订单与批次；色差以当前测量为准。屏幕颜色仅供参考。", 40, 1150, 1480, 30, 18));
  const overview: Page = {
    id: "overview", name: "工厂总览", width: 1600, height: 1200, visuals, filters: [],
    links: TEXTILE_STAGES.slice(0, -1).map((_, i) => ({
      id: `stage_link_${i}`, from: { id: `stage_${i}`, side: "right" }, to: { id: `stage_${i + 1}`, side: "left" },
      type: "straight", arrow: "end", color: "#53C7E8", width: 2,
    })),
  };

  const details = textileTemplateDoc().pages;
  for (const page of details) {
    page.width = 1600;
    page.name = page.id === "orders" ? "订单明细" : page.id === "colors" ? "色样档案" : "测量历史";
    const main = page.visuals[0]!;
    main.x = 40; main.y = 160; main.w = 1520;
    main.h = page.id === "orders" ? 700 : 1240;
    main.format = { ...main.format, title: { show: false }, padding: 20,
      border: { radius: 12, color: "#30445F" }, table: { fontSize: 18, rowHeight: 42, totals: false } };
    page.height = main.y + main.h + 40;
    page.visuals.push(
      text(`${page.id}_title`, page.name, 40, 26, 800, 52, 32, ink),
      text(`${page.id}_subtitle`, page.id === "orders" ? "按订单查看色号、面料与交期，点击记录进入色样档案" : "保留测色条件、光谱与配方，逐项核对颜色确认依据", 40, 84, 880, 30),
    );
    const back = visual(`${page.id}_back`, "flowCard", 1360, 40, 200, 60);
    back.format.flow = { fill: surface, stroke: "#36516E", radius: 8, link: "overview",
      title: { text: "返回工厂总览", fontSize: 18, color: ink }, main: { show: false }, sub: { show: false } };
    page.visuals.push(back);
  }
  return { theme: { mode: "dark", palette: "textile" }, filters: [], pages: [overview, ...details] };
}
