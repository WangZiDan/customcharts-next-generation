import { isButtonAction } from "../../../shared/button-action.ts";
// 编辑器的状态：当前报表（模型 + 页面）、选中项、撤销/重做。
import { planCopiedButtons, remapCopiedButtons } from "./copied-button-references.ts";
import { affectedSlicerBindings } from "./slicer-binding.ts";
import { create } from "zustand";
import { produce } from "immer";
import type {
  DbKind,
  FieldRef,
  FilterDef,
  LinkDef,
  LinkEnd,
  ModelColumn,
  ModelDoc,
  ModelTable,
  Page,
  Relationship,
  ReportDoc,
  ReportFull,
  Visual,
  VisualType,
  WellItem,
} from "../../../shared/types.ts";
import {
  VISUAL_WELLS,
  defaultAgg,
  isDateType,
  isDimItem,
  type WellDef,
} from "../../../shared/visuals.ts";
import { affectedPageButtons, planChartConversion, type ChartConversion } from "./chart-conversion.ts";
import { planVisualDeletion, type VisualDeletionPlan } from "./visual-deletion.ts";
import { statusMetricFields } from "../../../shared/status-card.ts";
import { expandGroups, groupOf, hasGroups, remapGroups, validGroupMove } from "./visual-groups.ts";
import { layoutFlow } from "../canvas/flowLayout.ts";
import type { SeriesInfo } from "../visuals/chartOption.ts";
import { applyStyleTemplate, type StyleTemplate } from "./style-templates.ts";

export interface Snapshot {
  model: ModelDoc;
  doc: ReportDoc;
}

export type EditorView = "report" | "data" | "model";

interface EditorState extends Snapshot {
  pasteNotice: string | null;
  pendingSlicerBinding: SlicerBindingReview | null;
  publicationMenu?: import("../../../shared/publications.ts").PublicationMenuOptions;
  loaded: boolean;
  reportId: string;
  revision?: number;
  name: string;
  datasourceId: string;
  datasourceName: string;
  datasourceKind: DbKind | null;
  publishedAt: string | null;
  visibility: "all" | "users";
  viewerIds: string[];
  allowExport: boolean;
  dirty: boolean;
  view: EditorView;
  pageId: string;
  /** 只选中一个视觉对象时是它的 id；没选或选了多个时为空（面板只在选中一个时显示它的设置） */
  selectedId: string | null;
  /** 画布上选中的全部视觉对象 */
  selectedIds: string[];
  /** 选中的连线（和选中视觉对象互斥） */
  selectedLinkId: string | null;
  rightTab: "build" | "format";
  showFilters: boolean;
  saveState: "saved" | "saving" | "unsaved" | "error" | "conflict";
  past: Snapshot[];
  future: Snapshot[];
  lastKey: string;
  lastAt: number;
  refreshToken: number;
  seriesInfo: Record<string, SeriesInfo[]>;
  load(r: ReportFull): void;
  /** 修改模型或页面。coalesce 相同且间隔很短的连续修改只记一步撤销（拖动、输入时用） */
  change(recipe: (d: Snapshot) => void, coalesce?: string): void;
  undo(): void;
  redo(): void;
  set(patch: Partial<EditorState>): void;
}

const HISTORY = 80;

export const useEditor = create<EditorState>((set, get) => ({
  pasteNotice: null,
  pendingSlicerBinding: null,
  loaded: false,
  reportId: "",
  name: "",
  datasourceId: "",
  datasourceName: "",
  datasourceKind: null,
  model: { tables: [], relationships: [], measures: [] },
  doc: { pages: [], theme: { mode: "light", palette: "default" }, filters: [] },
  publishedAt: null,
  visibility: "all",
  viewerIds: [],
  allowExport: true,
  dirty: false,
  view: "report",
  pageId: "",
  selectedId: null,
  selectedIds: [],
  selectedLinkId: null,
  rightTab: "build",
  showFilters: false,
  saveState: "saved",
  past: [],
  future: [],
  lastKey: "",
  lastAt: 0,
  refreshToken: 0,
  seriesInfo: {},

  load(r) {
    set({
      pasteNotice: null,
      pendingSlicerBinding: null,
      publicationMenu: r.publicationMenu,
      loaded: true,
      reportId: r.id,
      revision: r.revision,
      name: r.name,
      datasourceId: r.datasourceId,
      datasourceName: r.datasourceName,
      datasourceKind: r.datasourceKind,
      model: r.model,
      doc: { ...r.doc, filters: r.doc.filters ?? [] },
      publishedAt: r.publishedAt,
      visibility: r.visibility,
      viewerIds: r.viewerIds,
      allowExport: r.allowExport !== false,
      dirty: r.dirty,
      view: r.model.tables.length ? "report" : "model",
      pageId: r.doc.pages[0]?.id ?? "",
      selectedId: null,
      selectedIds: [],
      selectedLinkId: null,
      rightTab: "build",
      saveState: "saved",
      past: [],
      future: [],
      lastKey: "",
      seriesInfo: {},
    });
  },

  change(recipe, coalesce) {
    const s = get();
    const before: Snapshot = { model: s.model, doc: s.doc };
    const after = produce(before, recipe);
    if (after === before) return;
    const now = Date.now();
    const merge =
      !!coalesce &&
      coalesce === s.lastKey &&
      now - s.lastAt < 1200 &&
      s.past.length > 0;
    set({
      model: after.model,
      doc: after.doc,
      past: merge ? s.past : [...s.past.slice(-HISTORY + 1), before],
      future: [],
      lastKey: coalesce ?? "",
      lastAt: now,
    });
  },

  undo() {
    const s = get();
    const prev = s.past[s.past.length - 1];
    if (!prev) return;
    set({
      model: prev.model,
      doc: prev.doc,
      past: s.past.slice(0, -1),
      future: [{ model: s.model, doc: s.doc }, ...s.future],
      lastKey: "",
      ...fixSelection(prev.doc, s),
    });
  },

  redo() {
    const s = get();
    const next = s.future[0];
    if (!next) return;
    set({
      model: next.model,
      doc: next.doc,
      past: [...s.past, { model: s.model, doc: s.doc }],
      future: s.future.slice(1),
      lastKey: "",
      ...fixSelection(next.doc, s),
    });
  },

  set(patch) {
    const p: Partial<EditorState> = { ...patch };
    // 选中状态只有这一个入口：给了 selectedIds 就按它算 selectedId，只给 selectedId 就反过来补上 selectedIds
    if (p.selectedIds || "selectedId" in p) {
      const now = get();
      const page = now.doc.pages.find(page => page.id === (p.pageId ?? now.pageId));
      p.selectedIds = expandGroups(page, p.selectedIds ?? (p.selectedId ? [p.selectedId] : []));
      p.selectedId = p.selectedIds.length === 1 ? p.selectedIds[0]! : null;
    }
    if (p.selectedLinkId) {
      p.selectedIds = [];
      p.selectedId = null;
    } else if (
      !("selectedLinkId" in p) &&
      (p.selectedIds?.length || "pageId" in p)
    ) {
      p.selectedLinkId = null;
    }
    set(p);
  },
}));

/** 撤销后当前页、选中的视觉对象或连线可能已经不存在了 */
function fixSelection(doc: ReportDoc, s: EditorState): Partial<EditorState> {
  const page = doc.pages.find((p) => p.id === s.pageId) ?? doc.pages[0];
  const ids = expandGroups(page, s.selectedIds);
  return {
    pageId: page?.id ?? "",
    selectedIds: ids,
    selectedId: ids.length === 1 ? ids[0]! : null,
    selectedLinkId: page?.links?.some((l) => l.id === s.selectedLinkId)
      ? s.selectedLinkId
      : null,
  };
}

// ------------------------------------------------------------ 读取
export const uid = (prefix: string) =>
  `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
export const currentPage = (
  s: Snapshot & { pageId: string },
): Page | undefined =>
  s.doc.pages.find((p) => p.id === s.pageId) ?? s.doc.pages[0];
export const selectedVisual = (
  s: Snapshot & { pageId: string; selectedId: string | null },
): Visual | undefined =>
  currentPage(s)?.visuals.find((v) => v.id === s.selectedId);
export const selectedVisuals = (
  s: Snapshot & { pageId: string; selectedIds: string[] },
): Visual[] => {
  const ids = new Set(s.selectedIds);
  return ids.size
    ? (currentPage(s)?.visuals.filter((v) => ids.has(v.id)) ?? [])
    : [];
};
export const selectedLink = (
  s: Snapshot & { pageId: string; selectedLinkId: string | null },
): LinkDef | undefined =>
  s.selectedLinkId
    ? currentPage(s)?.links?.find((l) => l.id === s.selectedLinkId)
    : undefined;

export function columnOf(
  model: ModelDoc,
  f: FieldRef | undefined,
): { table: ModelTable; column: ModelColumn } | null {
  const table = model.tables.find((t) => t.id === f?.table);
  const column = table?.columns.find((c) => c.name === f?.column);
  return table && column ? { table, column } : null;
}

const ID_NAME = /(^id$|_id$|Id$|ID$|_no$|_code$|_key$|编号$|编码$)/;

/** 这一列拖进来时默认当数值汇总，还是当分组用。数字型的编号、关联键默认当分组。 */
export function isMeasureLike(
  model: ModelDoc,
  table: ModelTable,
  column: ModelColumn,
): boolean {
  if (column.dataType !== "number") return false;
  if (column.defaultAgg === "none") return false;
  if (column.defaultAgg) return true;
  if (ID_NAME.test(column.name)) return false;
  return !model.relationships.some(
    (r) =>
      (r.fromTable === table.id && r.fromColumn === column.name) ||
      (r.toTable === table.id && r.toColumn === column.name),
  );
}

// ------------------------------------------------------------ 拖放
export type DragPayload =
  | { kind: "component"; type: VisualType }
  | { kind: "column"; table: string; column: string }
  | { kind: "measure"; measureId: string }
  | { kind: "item"; visualId: string; well: string; itemId: string };

let dragPayload: DragPayload | null = null;
export const setDrag = (p: DragPayload | null) => {
  dragPayload = p;
};
export const getDrag = () => dragPayload;

const dateGrainFor = (type: VisualType): WellItem["grain"] =>
  type === "table" ? "raw" : "month";

export function makeItem(
  model: ModelDoc,
  payload: DragPayload,
  well: WellDef,
  type: VisualType,
): WellItem | null {
  if (type === "statusCard" && payload.kind === "measure") {
    const def = model.measures.find(m => m.id === payload.measureId);
    if (!def || !statusMetricFields(def.expr, model).length) return null;
  }
  if (payload.kind === "measure")
    return well.accepts === "dim"
      ? null
      : { id: uid("i"), kind: "measure", measureId: payload.measureId };
  if (payload.kind !== "column") return null;
  const hit = columnOf(model, payload);
  if (!hit || (type === "statusCard" && hit.column.dataType !== "number")) return null;
  const item: WellItem = {
    id: uid("i"),
    kind: "column",
    field: { table: payload.table, column: payload.column },
  };
  const asMeasure =
    well.accepts === "measure" ||
    (well.accepts === "any" && isMeasureLike(model, hit.table, hit.column));
  if (asMeasure) item.agg = defaultAgg(hit.column);
  else if (isDateType(hit.column.dataType)) item.grain = dateGrainFor(type);
  return item;
}

const hasRoom = (visual: Visual, w: WellDef) =>
  !w.max || (visual.wells[w.key]?.length ?? 0) < w.max;

/** 没有指明放哪个字段井时，按字段的性质挑一个 */
export function autoWell(
  model: ModelDoc,
  visual: Visual,
  payload: DragPayload,
): WellDef | null {
  const wells = VISUAL_WELLS[visual.type];
  let measureLike = payload.kind === "measure";
  if (payload.kind === "column") {
    const hit = columnOf(model, payload);
    if (!hit) return null;
    measureLike = isMeasureLike(model, hit.table, hit.column);
  }
  const any = wells.find((w) => w.accepts === "any" && hasRoom(visual, w));
  if (any) return any;
  const dim = wells.find((w) => w.accepts === "dim" && hasRoom(visual, w));
  const measure = wells.find(
    (w) => w.accepts === "measure" && hasRoom(visual, w),
  );
  if (payload.kind === "measure") return measure ?? null;
  return measureLike ? (measure ?? dim ?? null) : (dim ?? measure ?? null);
}

// ------------------------------------------------------------ 视觉对象
const DEFAULT_SIZE: Partial<Record<VisualType, [number, number]>> = {
  trendKpi: [320, 220],
  rankingCard: [420, 440],
  progressCard: [360, 240],
  statusCard: [320, 192],
  card: [220, 120],
  multiCard: [420, 120],
  slicer: [200, 260],
  actionButton: [200, 64],
  text: [360, 60],
  flowCard: [176, 84],
  colorCards: [740, 580],
  table: [440, 320],
  matrix: [540, 340],
  boxplot: [700, 440],
  sankey: [760, 440],
  waterfall: [700, 400],
  radar: [600, 400],
  gauge: [300, 240],
  pie: [380, 300],
  donut: [380, 300],
};

export function newVisual(
  type: VisualType,
  page: Page,
  at?: { x: number; y: number },
  fit = false,
): Visual {
  const size = DEFAULT_SIZE[type] ?? [460, 300];
  const w = fit ? Math.min(size[0], page.width) : size[0];
  const h = fit ? Math.min(size[1], page.height) : size[1];
  const n = page.visuals.length;
  let x = at ? at.x - w / 2 : 32 + ((n * 28) % 240);
  let y = at ? at.y - h / 2 : 32 + ((n * 28) % 200);
  if (!at) {
    // 没指定位置时，找一块不压着别的视觉对象的空地
    const gap = 16;
    const free = (px: number, py: number) =>
      !page.visuals.some(
        (v) =>
          px < v.x + v.w + gap &&
          px + w + gap > v.x &&
          py < v.y + v.h + gap &&
          py + h + gap > v.y,
      );
    search: for (let py = 24; py + h <= page.height - 16; py += 24) {
      for (let px = 24; px + w <= page.width - 16; px += 24) {
        if (free(px, py)) {
          x = px;
          y = py;
          break search;
        }
      }
    }
  }
  return {
    id: uid("v"),
    type,
    x: Math.round(Math.max(0, Math.min(page.width - w, x)) / 4) * 4,
    y: Math.round(Math.max(0, Math.min(page.height - h, y)) / 4) * 4,
    w,
    h,
    z: Math.max(0, ...page.visuals.map((v) => v.z)) + 1,
    wells: {},
    filters: [],
    format: {},
  };
}

/** Library activation creates a fresh visual. Only a canvas drop supplies coordinates. */
export function addLibraryComponent(type: unknown, at?: { x: number; y: number }, template?: StyleTemplate): string | null {
  const page = currentPage(useEditor.getState());
  if (typeof type !== "string" || !Object.hasOwn(VISUAL_WELLS, type) || !page) return null;
  if (!Number.isFinite(page.width) || !Number.isFinite(page.height) || page.width <= 0 || page.height <= 0) return null;
  if (at !== undefined && (!at || !Number.isFinite(at.x) || !Number.isFinite(at.y) ||
      at.x < 0 || at.y < 0 || at.x > page.width || at.y > page.height)) return null;
  return addVisual(type as VisualType, at, undefined, at !== undefined, template);
}

export function addVisual(
  type: VisualType,
  at?: { x: number; y: number },
  first?: DragPayload,
  fit = false,
  template?: StyleTemplate,
): string | null {
  const s = useEditor.getState();
  const page = currentPage(s);
  if (!page) return null;
  const visual = newVisual(type, page, at, fit);
  if (template) {
    const format = applyStyleTemplate(visual, template);
    if (!format) return null;
    visual.format = format;
  }
  if (fit) {
    visual.x = Math.min(visual.x, page.width - visual.w);
    visual.y = Math.min(visual.y, page.height - visual.h);
  }
  if (first) {
    const well = autoWell(s.model, visual, first);
    const item = well && makeItem(s.model, first, well, type);
    if (well && item) visual.wells[well.key] = [item];
  }
  s.change((d) => {
    d.doc.pages.find((p) => p.id === page.id)!.visuals.push(visual);
  });
  s.set({ selectedId: visual.id, rightTab: "build" });
  return visual.id;
}

export interface SlicerBindingReview {
  reportId: string; page: Page; source: Visual; proposed: Visual; model: ModelDoc;
  selectedIds: string[]; selectedId: string | null; affected: {id: string; label: string}[];
}
export function slicerBindingIsCurrent(review: SlicerBindingReview, s = useEditor.getState()): boolean {
  return s.pendingSlicerBinding === review && s.view === "report" && s.reportId === review.reportId &&
    s.pageId === review.page.id && currentPage(s) === review.page && s.model === review.model &&
    s.selectedId === review.selectedId && s.selectedIds.length === review.selectedIds.length &&
    s.selectedIds.every((id, index) => id === review.selectedIds[index]);
}
export function finishSlicerBinding(review: SlicerBindingReview, apply: boolean): boolean {
  const s = useEditor.getState(), current = slicerBindingIsCurrent(review, s);
  if (s.pendingSlicerBinding === review) s.set({pendingSlicerBinding: null});
  if (!apply || !current) return false;
  s.change(d => {
    const page = d.doc.pages.find(p => p.id === review.page.id)!;
    page.visuals[page.visuals.findIndex(v => v.id === review.source.id)] = review.proposed;
  });
  return true;
}
export function updateVisual(id: string, recipe: (v: Visual) => void, coalesce?: string): void {
  const s = useEditor.getState();
  const current = currentPage(s);
  const local = current?.visuals.find(v => v.id === id);
  const page = s.view === "report" && local?.type === "slicer" ? current : s.doc.pages.find(p => p.visuals.some(v => v.id === id));
  const source = page?.visuals.find(v => v.id === id);
  if (!source || !page) return;
  if (s.view === "report" && page.id === s.pageId && source.type === "slicer") {
    const proposed = produce(source, v => {
      const position = v.positionLocked === true || groupOf(page.visuals, v.id) ? {x:v.x, y:v.y, w:v.w, h:v.h} : null;
      recipe(v);
      if (position) Object.assign(v, position);
    });
    const affected = affectedSlicerBindings(source, proposed, s.model, page, s.reportId);
    if (affected.length) {
      // Never mutate the draft or undo history until the visible review is accepted.
      if (!s.pendingSlicerBinding) s.set({pendingSlicerBinding: {
        reportId:s.reportId, page, source, proposed, model:s.model,
        selectedId:s.selectedId, selectedIds:[...s.selectedIds], affected,
      }});
      return;
    }
    s.change(d => {
      const target = d.doc.pages.find(p => p.id === page.id)!;
      target.visuals[target.visuals.findIndex(v => v.id === id)] = proposed;
    }, coalesce);
    return;
  }
  s.change((d) => {
    for (const p of d.doc.pages) {
      const v = p.visuals.find((x) => x.id === id);
      if (v) {
        const position = v.positionLocked === true || groupOf(p.visuals,v.id) ? { x:v.x, y:v.y, w:v.w, h:v.h } : null;
        recipe(v);
        if (position) Object.assign(v, position);
        return;
      }
    }
  }, coalesce);
}

export interface VisualDeletionReview {
  reportId: string;
  page: Page;
  selection: string[];
  picked: string[];
  plan: VisualDeletionPlan;
}

export function prepareVisualDeletion(ids: string[]): VisualDeletionReview | null {
  const s = useEditor.getState(), page = s.doc.pages.find(p => p.id === s.pageId);
  if (s.view !== "report" || !page || s.selectedLinkId || !ids.length) return null;
  const plan = planVisualDeletion(page, ids);
  return plan.ids.length ? {reportId: s.reportId, page, selection: s.selectedIds, picked: [...ids], plan} : null;
}

/** Recheck the exact deletion and its surviving dependencies, not unrelated edits on the same page. */
export function visualDeletionIsCurrent(review: VisualDeletionReview, s = useEditor.getState()): boolean {
  if (s.view !== "report" || s.selectedLinkId || s.reportId !== review.reportId || s.pageId !== review.page.id ||
      s.selectedIds.length !== review.selection.length || !s.selectedIds.every((id, i) => id === review.selection[i])) return false;
  const live = s.doc.pages.find(p => p.id === s.pageId);
  if (!live || live === review.page) return live === review.page;
  const next = planVisualDeletion(live, review.picked), old = review.plan;
  if (next.ids.length !== old.ids.length || !next.ids.every((id, i) => id === old.ids[i]) ||
      next.affected.length !== old.affected.length || !next.affected.every((item, i) => item.buttonId === old.affected[i]!.buttonId)) return false;
  const seen = new Set([...old.ids, ...old.affected.map(b => b.buttonId)]);
  const oldObjects = review.page.visuals.filter(v => seen.has(v.id)), objects = live.visuals.filter(v => seen.has(v.id));
  if (objects.length !== oldObjects.length || !objects.every((item, i) => item === oldObjects[i])) return false;
  const removed = new Set(old.ids), attached = (page: Page) => (page.links ?? []).filter(l => removed.has(l.from.id) || removed.has(l.to.id));
  const oldLinks = attached(review.page), links = attached(live);
  return links.length === oldLinks.length && links.every((l, i) => l === oldLinks[i]);
}

function deletePageVisuals(s: EditorState, pageId: string, ids: string[]): void {
  const dead = new Set(ids);
  s.change(d => {
    // A copied/imported raw ID on a different page is not part of this selection.
    const page = d.doc.pages.find(p => p.id === pageId)!;
    page.visuals = page.visuals.filter(v => !dead.has(v.id));
    if (page.links) page.links = page.links.filter(l => !dead.has(l.from.id) && !dead.has(l.to.id));
    // Surviving buttons retain their authored references so that undo restores readiness.
  });
  if (s.selectedIds.some(id => dead.has(id))) s.set({selectedIds: s.selectedIds.filter(id => !dead.has(id))});
}

export function applyVisualDeletion(review: VisualDeletionReview): boolean {
  const s = useEditor.getState();
  if (!visualDeletionIsCurrent(review, s)) return false;
  deletePageVisuals(s, review.page.id, review.plan.ids);
  return true;
}

/** Low-level callers may remove an unreferenced visual; affected buttons require a separate, explicit UI review. */
export function removeVisuals(ids: string[]): void {
  const s = useEditor.getState(), page = s.doc.pages.find(p => p.id === s.pageId);
  if (!page) return;
  const plan = planVisualDeletion(page, ids);
  if (plan.ids.length && !plan.affected.length) deletePageVisuals(s, page.id, plan.ids);
}
export const removeVisual = (id: string): void => removeVisuals([id]);

/** 复制一个视觉对象：换新的 id，排序、前 N、条件格式里指向字段项的地方跟着改 */
function cloneVisual(src: Visual): Visual {
  const copy: Visual = { ...structuredClone(src), id: uid("v") };
  for (const items of Object.values(copy.wells))
    for (const it of items) it.id = uid("i");
  copy.sort = undefined;
  copy.topN = undefined;
  // 排序和前 N 指向的是原来的项，按位置对回新的项
  const map = new Map<string, string>();
  for (const [k, items] of Object.entries(src.wells))
    items.forEach((it, i) => map.set(it.id, copy.wells[k]![i]!.id));
  if (src.sort && map.has(src.sort.itemId))
    copy.sort = { ...src.sort, itemId: map.get(src.sort.itemId)! };
  if (src.topN && map.has(src.topN.itemId))
    copy.topN = { ...src.topN, itemId: map.get(src.topN.itemId)! };
  if (copy.format?.table?.cond) {
    const cond: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(copy.format.table.cond))
      if (map.has(k)) cond[map.get(k)!] = v;
    copy.format.table.cond = cond;
  }
  if (copy.cardTemplate) {
    copy.cardTemplate.keyItemId = map.get(copy.cardTemplate.keyItemId) ?? "";
    copy.cardTemplate.parentItemId =
      map.get(copy.cardTemplate.parentItemId) ?? "";
    for (const block of copy.cardTemplate.blocks) {
      block.id = uid("block");
      block.bindings = Object.fromEntries(
        Object.entries(block.bindings).map(([k, v]) => [k, map.get(v) ?? ""]),
      );
      if (block.condition)
        block.condition.itemId = map.get(block.condition.itemId) ?? "";
      if (block.link)
        block.link.carry = block.link.carry.map((c) => ({
          ...c,
          itemId: map.get(c.itemId) ?? "",
        }));
    }
  }
  if (copy.rowLink)
    copy.rowLink.carry = copy.rowLink.carry.map((c) => ({
      ...c,
      itemId: map.get(c.itemId) ?? "",
    }));
  return copy;
}

export interface ClipboardOrigin { reportId: string; pageId: string }

/** 粘贴一组视觉对象到当前页，它们之间的连线一起带上。相对位置保持不变。 */
export function pasteVisuals(
  srcs: Visual[],
  links: LinkDef[] = [],
  offset = 24,
  origin?: ClipboardOrigin,
  at?: {x: number; y: number},
): string[] {
  const s = useEditor.getState();
  const page = currentPage(s);
  if (!page || !srcs.length) return [];
  const refuse = (message: string): string[] => { s.set({pasteNotice:message}); return []; };
  // Snapshots must carry their originating report/page; only live local selections may omit it.
  let sourcePage: Page | undefined;
  if (origin) {
    if (origin.reportId === s.reportId) sourcePage = s.doc.pages.find(p => p.id === origin.pageId);
  } else {
    const live = new Set(page.visuals);
    if (srcs.every(v => live.has(v))) sourcePage = page;
  }
  if (!sourcePage) return refuse("没有粘贴。请在当前看板中重新复制要粘贴的组件。");
  const sorted = [...srcs].sort((a, b) => a.z - b.z);
  const plan = planCopiedButtons(sorted, sourcePage.visuals);
  if (sourcePage.id !== page.id && (plan.missingFromSelection || plan.missingFromOrigin))
    return refuse("没有粘贴。跨页复制交互按钮时，请同时复制它引用的来源切片器或目标明细表。");
  if (plan.missingFromOrigin)
    return refuse("没有粘贴。按钮原先引用的本页组件已不可用，请先恢复或重新选择来源或目标。");
  const left = Math.min(...srcs.map((v) => v.x));
  const top = Math.min(...srcs.map((v) => v.y));
  const right = Math.max(...srcs.map((v) => v.x + v.w));
  const bottom = Math.max(...srcs.map((v) => v.y + v.h));
  // Context-menu placement belongs to this same undo step. Keep existing locked-position behavior.
  const anchor = srcs.some(v => v.positionLocked) ? undefined : at;
  const dx = Math.max(-left, Math.min(anchor ? anchor.x - left : offset, page.width - right));
  const dy = Math.max(-top, Math.min(anchor ? anchor.y - top : offset, page.height - bottom));
  let z = Math.max(0, ...page.visuals.map((v) => v.z));
  const idMap = new Map<string, string>();
  const copies = sorted.map((src) => {
    const copy = cloneVisual(src);
    copy.x = src.x + dx;
    copy.y = src.y + dy;
    copy.z = ++z;
    idMap.set(src.id, copy.id);
    return copy;
  });
  remapGroups(sorted, copies, () => uid("group"));
  remapCopiedButtons(copies, plan.pairs);
  const newLinks = links
    .filter((l) => idMap.has(l.from.id) && idMap.has(l.to.id))
    .map((l): LinkDef => ({
      ...structuredClone(l),
      id: uid("l"),
      from: { ...l.from, id: idMap.get(l.from.id)! },
      to: { ...l.to, id: idMap.get(l.to.id)! },
    }));
  s.change((d) => {
    const p = d.doc.pages.find((x) => x.id === page.id)!;
    p.visuals.push(...copies);
    if (newLinks.length) (p.links ??= []).push(...newLinks);
  });
  const ids = copies.map((c) => c.id);
  s.set({ selectedIds: ids, pasteNotice: null });
  return ids;
}

export const pasteVisual = (src: Visual, offset = 24): void =>
  void pasteVisuals([src], [], offset);

// ------------------------------------------------------------ 多个对象：移动、对齐、层级
export function setVisualPositionLock(ids: string[], locked: boolean): void {
  const s = useEditor.getState();
  const page = currentPage(s);
  if (!page || !page.visuals.some(v => ids.includes(v.id) && (v.positionLocked === true) !== locked)) return;
  s.change(d => {
    for (const v of d.doc.pages.find(p => p.id === page.id)!.visuals)
      if (ids.includes(v.id)) { if (locked) v.positionLocked = true; else delete v.positionLocked; }
  });
}

/** Non-nested selection groups retain independent visual IDs, queries and geometry. */
export function groupSelection(): boolean {
  const s=useEditor.getState(), page=currentPage(s), ids=expandGroups(page,s.selectedIds);
  if (!page || ids.length<2) return false;
  const picked=page.visuals.filter(v=>ids.includes(v.id));
  const existing=groupOf(page.visuals,picked[0]!.id);
  if (existing && picked.every(v=>v.groupId===existing)) return false;
  const id=uid("group");
  s.change(d=>{ for(const v of d.doc.pages.find(p=>p.id===page.id)!.visuals) if(ids.includes(v.id)) v.groupId=id; });
  s.set({selectedIds:ids}); return true;
}
export function ungroupSelection(): boolean {
  const s=useEditor.getState(), page=currentPage(s), ids=expandGroups(page,s.selectedIds);
  if(!page || !ids.some(id=>groupOf(page.visuals,id))) return false;
  s.change(d=>{ for(const v of d.doc.pages.find(p=>p.id===page.id)!.visuals) if(ids.includes(v.id)) delete v.groupId; });
  s.set({selectedIds:ids}); return true;
}

export function moveVisuals(
  changes: { id: string; x: number; y: number; w?: number; h?: number }[],
  coalesce?: string,
): void {
  if (!changes.length) return;
  const s = useEditor.getState();
  const page = currentPage(s);
  if (!page) return;
  if (!validGroupMove(page.visuals, changes)) return;
  const byId = new Map(changes.map((c) => [c.id, c]));
  // Mixed positioning is atomic: never distort a selected group around a locked member.
  if (page.visuals.some(v => byId.has(v.id) && v.positionLocked === true)) return;
  s.change((d) => {
    for (const v of d.doc.pages.find((p) => p.id === page.id)!.visuals) {
      const c = byId.get(v.id);
      if (!c) continue;
      v.x = c.x;
      v.y = c.y;
      if (c.w !== undefined) v.w = c.w;
      if (c.h !== undefined) v.h = c.h;
    }
  }, coalesce);
}

export type AlignMode =
  "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom";

export function alignVisuals(mode: AlignMode): void {
  const vs = selectedVisuals(useEditor.getState());
  if (vs.length < 2 || hasGroups(vs)) return;
  const left = Math.min(...vs.map((v) => v.x));
  const right = Math.max(...vs.map((v) => v.x + v.w));
  const top = Math.min(...vs.map((v) => v.y));
  const bottom = Math.max(...vs.map((v) => v.y + v.h));
  moveVisuals(
    vs.map((v) => ({
      id: v.id,
      x: Math.round(
        mode === "left"
          ? left
          : mode === "right"
            ? right - v.w
            : mode === "hcenter"
              ? (left + right - v.w) / 2
              : v.x,
      ),
      y: Math.round(
        mode === "top"
          ? top
          : mode === "bottom"
            ? bottom - v.h
            : mode === "vcenter"
              ? (top + bottom - v.h) / 2
              : v.y,
      ),
    })),
  );
}

/** 等距分布：两头的不动，中间的排成间隔相等 */
export function distributeVisuals(axis: "h" | "v"): void {
  const vs = selectedVisuals(useEditor.getState());
  if (vs.length < 3 || hasGroups(vs)) return;
  const pos = (v: Visual) => (axis === "h" ? v.x : v.y);
  const size = (v: Visual) => (axis === "h" ? v.w : v.h);
  const sorted = [...vs].sort((a, b) => pos(a) - pos(b));
  const first = sorted[0]!;
  const last = sorted[sorted.length - 1]!;
  const gap =
    (pos(last) +
      size(last) -
      pos(first) -
      sorted.reduce((n, v) => n + size(v), 0)) /
    (sorted.length - 1);
  let at = pos(first);
  moveVisuals(
    sorted.map((v) => {
      const p = Math.round(at);
      at += size(v) + gap;
      return axis === "h"
        ? { id: v.id, x: p, y: v.y }
        : { id: v.id, x: v.x, y: p };
    }),
  );
}

export type OrderMode = "front" | "forward" | "backward" | "back";

export function reorderVisuals(mode: OrderMode): void {
  const s = useEditor.getState();
  const page = currentPage(s);
  const picked = new Set(s.selectedIds);
  if (!page || !picked.size) return;
  const order = [...page.visuals].sort((a, b) => a.z - b.z).map((v) => v.id);
  const sel = order.filter((id) => picked.has(id));
  const rest = order.filter((id) => !picked.has(id));
  let next: string[];
  if (mode === "front") next = [...rest, ...sel];
  else if (mode === "back") next = [...sel, ...rest];
  else {
    next = [...order];
    // 上移一层：从最上面的开始，和它上面第一个没选中的对换；下移一层反过来
    const idxs =
      mode === "forward"
        ? next.map((_id, i) => i).reverse()
        : next.map((_id, i) => i);
    const step = mode === "forward" ? 1 : -1;
    for (const i of idxs) {
      const j = i + step;
      if (
        !picked.has(next[i]!) ||
        j < 0 ||
        j >= next.length ||
        picked.has(next[j]!)
      )
        continue;
      [next[i], next[j]] = [next[j]!, next[i]!];
    }
  }
  const zOf = new Map(next.map((id, i) => [id, i + 1]));
  s.change((d) => {
    for (const v of d.doc.pages.find((p) => p.id === page.id)!.visuals)
      v.z = zOf.get(v.id) ?? v.z;
  });
}

// ------------------------------------------------------------ 连线
// 虚线通常是个别的线才用，不跟着沿用
const LINK_STYLE_KEYS = ["type", "arrow", "color", "width"] as const;

/** 新连线沿用这一页上一条连线的样式，画一整张流程图时不用每条都调 */
function inheritStyle(link: LinkDef, page: Page): void {
  const last = page.links?.[page.links.length - 1];
  if (!last) return;
  for (const k of LINK_STYLE_KEYS)
    if (last[k] !== undefined) (link as any)[k] = last[k];
}

export function addLink(from: LinkEnd, to: LinkEnd): string | null {
  if (from.id === to.id) return null;
  const s = useEditor.getState();
  const page = currentPage(s);
  if (!page) return null;
  const dup = page.links?.find(
    (l) => l.from.id === from.id && l.to.id === to.id,
  );
  if (dup) {
    s.set({ selectedLinkId: dup.id });
    return dup.id;
  }
  const link: LinkDef = { id: uid("l"), from, to };
  inheritStyle(link, page);
  s.change((d) => {
    (d.doc.pages.find((p) => p.id === page.id)!.links ??= []).push(link);
  });
  s.set({ selectedLinkId: link.id });
  return link.id;
}

export function updateLink(
  id: string,
  recipe: (l: LinkDef) => void,
  coalesce?: string,
): void {
  useEditor.getState().change((d) => {
    for (const p of d.doc.pages) {
      const l = p.links?.find((x) => x.id === id);
      if (l) {
        recipe(l);
        return;
      }
    }
  }, coalesce);
}

export function removeLink(id: string): void {
  const s = useEditor.getState();
  s.change((d) => {
    for (const p of d.doc.pages)
      if (p.links?.some((l) => l.id === id))
        p.links = p.links.filter((l) => l.id !== id);
  });
  if (s.selectedLinkId === id) s.set({ selectedLinkId: null });
}

/** 从一个对象的连接点拖到空白处：在那里新建一张流程卡片并连上。样式沿用起点那张卡片。 */
export function addLinkedCard(
  from: LinkEnd,
  at: { x: number; y: number },
): void {
  const s = useEditor.getState();
  const page = currentPage(s);
  const src = page?.visuals.find((v) => v.id === from.id);
  if (!page || !src) return;
  const card = newVisual("flowCard", page, at);
  if (src.type === "flowCard") {
    card.w = src.w;
    card.h = src.h;
    card.x =
      Math.round(
        Math.max(0, Math.min(page.width - card.w, at.x - card.w / 2)) / 4,
      ) * 4;
    card.y =
      Math.round(
        Math.max(0, Math.min(page.height - card.h, at.y - card.h / 2)) / 4,
      ) * 4;
    // 样式照搬，文字、变色规则和跳转不带
    const f = structuredClone(src.format?.flow ?? {});
    for (const k of ["title", "main", "sub"]) if (f[k]) delete f[k].text;
    delete f.link;
    delete f.rules;
    card.format = { flow: f };
  }
  const opposite = {
    left: "right",
    right: "left",
    top: "bottom",
    bottom: "top",
  } as const;
  const link: LinkDef = {
    id: uid("l"),
    from,
    to: { id: card.id, side: opposite[from.side] },
  };
  inheritStyle(link, page);
  s.change((d) => {
    const p = d.doc.pages.find((x) => x.id === page.id)!;
    p.visuals.push(card);
    (p.links ??= []).push(link);
  });
  s.set({ selectedId: card.id });
}

/**
 * 一键整理：把有连线的对象按连线方向排好。选中了两个以上时只整理选中的。
 * 页面放不下时先把间距收紧，还放不下就把页面加大（返回 'grown'），不让排好的对象跑到页面外面看不见。
 */
export function autoLayoutFlow(dir: "LR" | "TB"): "ok" | "grown" | false {
  const s = useEditor.getState();
  const page = currentPage(s);
  const links = page?.links ?? [];
  if (!page || !links.length) return false;
  const picked = new Set(
    s.selectedIds.length >= 2 ? s.selectedIds : page.visuals.map((v) => v.id),
  );
  const used = links.filter(
    (l) => picked.has(l.from.id) && picked.has(l.to.id),
  );
  const linked = new Set(used.flatMap((l) => [l.from.id, l.to.id]));
  const nodes = page.visuals.filter((v) => linked.has(v.id));
  if (nodes.length < 2 || nodes.some(v => v.positionLocked === true || groupOf(page.visuals,v.id))) return false;
  const edges = used.map((l) => ({ id: l.id, from: l.from.id, to: l.to.id }));
  const sizeOf = new Map(nodes.map((n) => [n.id, n]));
  const MARGIN = 8;
  const measure = (pos: Map<string, { x: number; y: number }>) => {
    const pts = [...pos.entries()];
    const left = Math.min(...pts.map(([, p]) => p.x));
    const top = Math.min(...pts.map(([, p]) => p.y));
    const right = Math.max(...pts.map(([id, p]) => p.x + sizeOf.get(id)!.w));
    const bottom = Math.max(...pts.map(([id, p]) => p.y + sizeOf.get(id)!.h));
    return { left, top, w: right - left, h: bottom - top };
  };
  // 间距从宽到窄试，取第一个放得下的
  let result = layoutFlow(nodes, edges, dir);
  let box = measure(result.pos);
  for (const [layerGap, nodeGap] of [
    [56, 24],
    [40, 20],
    [28, 16],
  ] as const) {
    if (box.w <= page.width - MARGIN * 2 && box.h <= page.height - MARGIN * 2)
      break;
    result = layoutFlow(nodes, edges, dir, layerGap, nodeGap);
    box = measure(result.pos);
  }
  const { pos, back } = result;
  const fits =
    box.w <= page.width - MARGIN * 2 && box.h <= page.height - MARGIN * 2;
  const width = fits
    ? page.width
    : Math.max(page.width, Math.ceil((box.w + 48) / 8) * 8);
  const height = fits
    ? page.height
    : Math.max(page.height, Math.ceil((box.h + 48) / 8) * 8);
  // 整块尽量留在原地，只在会超出页面时往回挪
  const clamp = (at: number, size: number, limit: number) =>
    Math.max(MARGIN, Math.min(at, limit - MARGIN - size));
  const shiftX = clamp(box.left, box.w, width) - box.left;
  const shiftY = clamp(box.top, box.h, height) - box.top;
  const usedIds = new Set(used.map((l) => l.id));
  s.change((d) => {
    const p = d.doc.pages.find((x) => x.id === page.id)!;
    p.width = width;
    p.height = height;
    for (const v of p.visuals) {
      const at = pos.get(v.id);
      if (at) {
        v.x = Math.round(at.x + shiftX);
        v.y = Math.round(at.y + shiftY);
      }
    }
    for (const l of p.links ?? []) {
      if (!usedIds.has(l.id)) continue;
      if (back.has(l.id)) {
        // 回路：从侧面绕回去，不和正向的线叠在一起
        l.from.side = dir === "LR" ? "bottom" : "right";
        l.to.side = dir === "LR" ? "bottom" : "right";
      } else {
        l.from.side = dir === "LR" ? "right" : "bottom";
        l.to.side = dir === "LR" ? "left" : "top";
      }
    }
  });
  return fits ? "ok" : "grown";
}

function clearItemSettings(v: Visual, itemId: string): void {
  if (v.sort?.itemId === itemId) v.sort = undefined;
  if (v.topN?.itemId === itemId) v.topN = undefined;
  if (v.format?.table?.cond) delete v.format.table.cond[itemId];
}

export function addField(
  visualId: string,
  payload: DragPayload,
  wellKey?: string,
  index?: number,
): void {
  const s = useEditor.getState();
  const visual = s.doc.pages
    .flatMap((p) => p.visuals)
    .find((v) => v.id === visualId);
  if (!visual) return;
  const wells = VISUAL_WELLS[visual.type];

  // 在字段井之间挪动已有的项
  if (payload.kind === "item") {
    if (payload.visualId !== visualId || !wellKey) return;
    const target = wells.find((w) => w.key === wellKey);
    const fromDef = wells.find((w) => w.key === payload.well);
    if (!target || !fromDef) return;
    updateVisual(visualId, (v) => {
      const from = v.wells[payload.well] ?? [];
      const pos = from.findIndex((i) => i.id === payload.itemId);
      if (pos < 0) return;
      const [item] = from.splice(pos, 1);
      if (!item) return;
      const wasDim = isDimItem(item, fromDef);
      // 换到另一类字段井时补上（或去掉）汇总方式
      if (item.kind === "column") {
        const col = columnOf(s.model, item.field)?.column;
        if (target.accepts === "measure" && (!item.agg || item.agg === "none"))
          item.agg = col ? defaultAgg(col) : "count";
        if (target.accepts === "dim") {
          item.agg = undefined;
          if (!wasDim && col && isDateType(col.dataType) && !item.grain)
            item.grain = dateGrainFor(v.type);
        }
      } else if (target.accepts === "dim") {
        from.splice(pos, 0, item);
        return;
      }
      const list = (v.wells[wellKey] ??= []);
      if (target.max && list.length >= target.max && wellKey !== payload.well)
        clearItemSettings(v, list.pop()!.id);
      list.splice(Math.min(index ?? list.length, list.length), 0, item);
    });
    return;
  }

  const well = wellKey
    ? wells.find((w) => w.key === wellKey)
    : autoWell(s.model, visual, payload);
  if (!well) return;
  const item = makeItem(s.model, payload, well, visual.type);
  if (!item) return;
  updateVisual(visualId, (v) => {
    const list = (v.wells[well.key] ??= []);
    // 这个井已满时，替换掉最后一项
    if (well.max && list.length >= well.max) clearItemSettings(v, list.pop()!.id);
    list.splice(Math.min(index ?? list.length, list.length), 0, item);
  });
}

export function removeItem(
  visualId: string,
  wellKey: string,
  itemId: string,
): void {
  updateVisual(visualId, (v) => {
    v.wells[wellKey] = (v.wells[wellKey] ?? []).filter((i) => i.id !== itemId);
    clearItemSettings(v, itemId);
  });
}

/** A pending review belongs to this exact selection and model, not just a matching visual ID. */
export interface ChartTypeReview {
  reportId: string;
  pageId: string;
  source: Visual;
  model: ModelDoc;
  plan: ChartConversion;
}

export function prepareChartTypeChange(visualId: string, target: VisualType): ChartTypeReview | null {
  const s = useEditor.getState();
  const current = s.doc.pages.find(p => p.id === s.pageId);
  const source = current?.visuals.find(v => v.id === s.selectedId);
  if (s.view !== "report" || !current || !source || source.id !== visualId || source.type === target) return null;
  return {reportId: s.reportId, pageId: s.pageId, source, model: s.model, plan: planChartConversion(source, target, current.visuals)};
}

export function chartTypeReviewCurrent(review: ChartTypeReview, s: EditorState): boolean {
  const current = s.doc.pages.find(p => p.id === s.pageId);
  if (s.view !== "report" || s.pageId !== review.pageId || s.reportId !== review.reportId ||
      s.selectedId !== review.source.id || s.model !== review.model ||
      !current || current.visuals.find(v => v.id === s.selectedId) !== review.source) return false;
  // A sibling can add/remove a reference or change the displayed button name without changing the source visual.
  const uses = affectedPageButtons(review.source, review.plan.target, current.visuals);
  const before = review.plan.affectedButtons;
  return uses.length === before.length && uses.every((u, i) =>
    u.id === before[i].id && u.kind === before[i].kind && u.label === before[i].label);
}

export function applyChartTypeChange(review: ChartTypeReview): boolean {
  const s = useEditor.getState();
  if (!chartTypeReviewCurrent(review, s)) return false;
  const {plan, source} = review;
  s.change(d => {
    const v = d.doc.pages.find(p => p.id === review.pageId)!.visuals.find(v => v.id === source.id)!;
    if (plan.wells !== source.wells) v.wells = plan.wells;
    if (plan.clearSort) v.sort = undefined;
    if (plan.clearTopN) v.topN = undefined;
    v.type = plan.target;
    v.slicer = undefined;
  });
  return true;
}

// ------------------------------------------------------------ 页面
export function addPage(): void {
  const s = useEditor.getState();
  const base = currentPage(s);
  const page: Page = {
    id: uid("p"),
    name: `第 ${s.doc.pages.length + 1} 页`,
    width: base?.width ?? 1280,
    height: base?.height ?? 720,
    visuals: [],
    filters: [],
  };
  s.change((d) => {
    d.doc.pages.push(page);
  });
  s.set({ pageId: page.id, selectedId: null });
}

export function duplicatePage(id: string): void {
  const s = useEditor.getState();
  const src = s.doc.pages.find((p) => p.id === id);
  if (!src) return;
  const copy: Page = {
    ...structuredClone(src),
    id: uid("p"),
    name: `${src.name} 副本`,
  };
  // 视觉对象换新的 id，连线两头跟着改
  const idMap = new Map<string, string>();
  copy.visuals = src.visuals.map((v) => {
    const c = cloneVisual(v);
    idMap.set(v.id, c.id);
    // A whole-page clone owns its self-navigation; intentional other targets stay authored.
    if (c.type === "actionButton" && isButtonAction(c.buttonAction) &&
        c.buttonAction.kind === "navigate" && c.buttonAction.pageId === src.id)
      c.buttonAction.pageId = copy.id;
    if (c.rowLink?.pageId === src.id) c.rowLink.pageId = copy.id;
    for (const b of c.cardTemplate?.blocks ?? [])
      if (b.link?.pageId === src.id) b.link.pageId = copy.id;
    return c;
  });
  remapGroups(src.visuals, copy.visuals, () => uid("group"));
  remapCopiedButtons(copy.visuals, planCopiedButtons(src.visuals, src.visuals).pairs);
  copy.links = (copy.links ?? []).flatMap((l) =>
    idMap.has(l.from.id) && idMap.has(l.to.id)
      ? [
          {
            ...l,
            id: uid("l"),
            from: { ...l.from, id: idMap.get(l.from.id)! },
            to: { ...l.to, id: idMap.get(l.to.id)! },
          },
        ]
      : [],
  );
  s.change((d) => {
    d.doc.pages.splice(d.doc.pages.findIndex((p) => p.id === id) + 1, 0, copy);
  });
  s.set({ pageId: copy.id, selectedId: null });
}

export function removePage(id: string): void {
  const s = useEditor.getState();
  if (s.doc.pages.length <= 1) return;
  const idx = s.doc.pages.findIndex((p) => p.id === id);
  s.change((d) => {
    d.doc.pages = d.doc.pages.filter((p) => p.id !== id);
  });
  if (s.pageId === id)
    s.set({
      pageId: s.doc.pages[idx === 0 ? 1 : idx - 1]!.id,
      selectedId: null,
    });
}

// ------------------------------------------------------------ 筛选
export type FilterScope = "visual" | "page" | "report";

export function filtersOf(
  d: Snapshot,
  scope: FilterScope,
  pageId: string,
  visualId: string | null,
): FilterDef[] | undefined {
  if (scope === "report") return d.doc.filters;
  const page = d.doc.pages.find((p) => p.id === pageId);
  if (scope === "page") return page?.filters;
  return page?.visuals.find((v) => v.id === visualId)?.filters;
}

// ------------------------------------------------------------ 模型
export function addTables(
  tables: ModelTable[],
  relationships: Relationship[],
): void {
  const s = useEditor.getState();
  s.change((d) => {
    d.model.tables.push(...tables);
    for (const r of relationships) {
      const dup = d.model.relationships.some(
        (x) =>
          (x.fromTable === r.fromTable &&
            x.fromColumn === r.fromColumn &&
            x.toTable === r.toTable &&
            x.toColumn === r.toColumn) ||
          (x.fromTable === r.toTable &&
            x.fromColumn === r.toColumn &&
            x.toTable === r.fromTable &&
            x.toColumn === r.fromColumn),
      );
      if (!dup) d.model.relationships.push(r);
    }
  });
}

/** 模型里的这张表在报表里被用到了几处 */
export function tableUsage(s: Snapshot, tableId: string): number {
  let n = 0;
  const measureIds = new Set(
    s.model.measures
      .filter((m) => JSON.stringify(m.expr).includes(`"table":"${tableId}"`))
      .map((m) => m.id),
  );
  for (const p of s.doc.pages) {
    for (const v of p.visuals) {
      for (const items of Object.values(v.wells))
        for (const i of items)
          if (
            i.field?.table === tableId ||
            (i.measureId && measureIds.has(i.measureId))
          )
            n++;
      n += v.filters.filter((f) => f.field.table === tableId).length;
    }
    n += p.filters.filter((f) => f.field.table === tableId).length;
  }
  return n + s.doc.filters.filter((f) => f.field.table === tableId).length;
}

export function removeTable(tableId: string): void {
  const s = useEditor.getState();
  s.change((d) => {
    d.model.tables = d.model.tables.filter((t) => t.id !== tableId);
    d.model.relationships = d.model.relationships.filter(
      (r) => r.fromTable !== tableId && r.toTable !== tableId,
    );
    const dead = new Set(
      d.model.measures
        .filter(
          (m) =>
            m.table === tableId ||
            JSON.stringify(m.expr).includes(`"table":"${tableId}"`),
        )
        .map((m) => m.id),
    );
    d.model.measures = d.model.measures.filter((m) => !dead.has(m.id));
    const gone = (i: WellItem) =>
      i.field?.table === tableId || (!!i.measureId && dead.has(i.measureId));
    d.doc.filters = d.doc.filters.filter((f) => f.field.table !== tableId);
    for (const p of d.doc.pages) {
      p.filters = p.filters.filter((f) => f.field.table !== tableId);
      for (const v of p.visuals) {
        v.filters = v.filters.filter((f) => f.field.table !== tableId);
        for (const k of Object.keys(v.wells))
          v.wells[k] = v.wells[k]!.filter((i) => !gone(i));
      }
    }
  });
}
