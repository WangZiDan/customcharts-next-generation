import type { Cell, FieldRef, Visual } from "./types.ts";
export function validateCardTemplates(
  doc: import("./types.ts").ReportDoc,
): void {
  for (const page of doc.pages) {
    if (!Array.isArray(page.visuals)) throw new Error("页面组件格式不对");
    for (const visual of page.visuals) {
      const t = visual.cardTemplate;
      if (!t) continue;
      const number = (n: unknown, min: number, max: number) =>
        typeof n === "number" && Number.isFinite(n) && n >= min && n <= max;
      if (
        !number(t.width, 160, 1200) ||
        !number(t.height, 80, 4000) ||
        !number(t.gap, 0, 100) ||
        !number(t.columns, 0, 12) ||
        !["grid", "row", "flow"].includes(t.layout) ||
        typeof t.repeat !== "boolean" ||
        !Array.isArray(t.blocks) ||
        t.blocks.length > 200
      )
        throw new Error("卡片模板尺寸或内容块格式不对（最多200块）");
      if (new Set(t.blocks.map((b) => b.id)).size !== t.blocks.length)
        throw new Error("卡片内容块标识重复");
      for (const b of t.blocks) {
        if (
          !b ||
          !CARD_BLOCK_LABELS[b.kind] ||
          typeof b.id !== "string" ||
          !number(b.x, 0, 4000) ||
          !number(b.y, 0, 4000) ||
          !number(b.w, 1, 4000) ||
          !number(b.h, 1, 4000) ||
          !number(b.fontSize, 8, 96) ||
          !b.bindings ||
          Object.values(b.bindings).some((v) => typeof v !== "string") ||
          typeof b.text !== "string" ||
          b.text.length > 10000
        )
          throw new Error("卡片内容块属性格式不对");
      }
    }
  }
}
export type CardBlockKind =
  "text" | "field" | "swatch" | "lab" | "spectrum" | "recipe" | "button";
export interface CardBlock {
  id: string;
  kind: CardBlockKind;
  title: string;
  text: string;
  x: number;
  y: number;
  w: number;
  h: number;
  bindings: Record<string, string>;
  fontSize: number;
  color: string;
  background: string;
  radius: number;
  showLabel: boolean;
  align: "left" | "center" | "right";
  condition?: {
    itemId: string;
    op: "eq" | "ne" | "gt" | "lt" | "notEmpty";
    value: Cell;
  };
  link?: { pageId: string; carry: { itemId: string; target: FieldRef }[] };
  action?: "page" | "maintain" | "qtx";
  spectrumUnit?: "percent" | "fraction" | "";
  spectrumStart?: number | null;
  spectrumStep?: number | null;
}
export interface CardTemplate {
  width: number;
  height: number;
  gap: number;
  columns: number;
  repeat: boolean;
  layout: "grid" | "row" | "flow";
  keyItemId: string;
  parentItemId: string;
  background: string;
  border: string;
  radius: number;
  shadow: boolean;
  blocks: CardBlock[];
}
export const CARD_BLOCK_LABELS: Record<CardBlockKind, string> = {
  text: "文字",
  field: "字段",
  swatch: "色块",
  lab: "LabCh",
  spectrum: "反射率曲线",
  recipe: "配方表",
  button: "按钮",
};
export function cardBlock(kind: CardBlockKind, index = 0): CardBlock {
  return {
    id: `block_${crypto.randomUUID().slice(0, 8)}`,
    kind,
    title: CARD_BLOCK_LABELS[kind],
    text:
      kind === "button"
        ? "查看详情"
        : kind === "text"
          ? "双击后可在属性中修改文字"
          : "",
    x: 12,
    y: 12 + index * 48,
    w: 296,
    h:
      kind === "spectrum"
        ? 130
        : kind === "recipe"
          ? 140
          : kind === "swatch"
            ? 84
            : kind === "lab"
              ? 62
              : 40,
    bindings: {},
    fontSize: 13,
    color: "#294449",
    background: kind === "swatch" ? "#e6edef" : "",
    radius: 6,
    showLabel: true,
    align: "left",
    spectrumUnit: "",
    spectrumStart: null,
    spectrumStep: null,
  };
}
export function defaultCardTemplate(): CardTemplate {
  const blocks: CardBlock[] = [];
  for (const [kind, y, h] of [
    ["swatch", 0, 95],
    ["text", 104, 30],
    ["lab", 144, 60],
    ["spectrum", 214, 125],
    ["recipe", 350, 135],
    ["button", 495, 32],
  ] as const) {
    const b = cardBlock(kind);
    b.x = kind === "swatch" ? 0 : 12;
    b.y = y;
    b.h = h;
    b.w = kind === "swatch" ? 320 : 296;
    if (kind === "text") b.text = "色样名称";
    if (kind === "button") b.text = "查看详情";
    blocks.push(b);
  }
  return {
    width: 320,
    height: 540,
    gap: 16,
    columns: 0,
    repeat: true,
    layout: "grid",
    keyItemId: "",
    parentItemId: "",
    background: "#ffffff",
    border: "#dce6e0",
    radius: 12,
    shadow: false,
    blocks,
  };
}
export function templateOf(visual: Visual): CardTemplate {
  return visual.cardTemplate ?? defaultCardTemplate();
}
export function blockVisible(block: CardBlock, value: (id: string) => Cell) {
  const c = block.condition;
  if (!c) return true;
  const v = value(c.itemId);
  return c.op === "notEmpty"
    ? v !== null && v !== ""
    : c.op === "eq"
      ? v === c.value
      : c.op === "ne"
        ? v !== c.value
        : typeof v === "number" &&
          typeof c.value === "number" &&
          (c.op === "gt" ? v > c.value : v < c.value);
}
