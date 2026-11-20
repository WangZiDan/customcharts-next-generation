// 一页画布：按页面尺寸等比缩放，视觉对象绝对定位。编辑时可以多选、拖动、缩放、拉连线、接收拖进来的字段；
// 点图上的数据点会筛选同页的其他视觉对象（联动）。只读查看页也用这个组件。
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  CSSProperties,
  DragEvent as ReactDragEvent,
  MouseEvent as ReactMouseEvent,
  PointerEvent as ReactPointerEvent,
} from "react";
import { api } from "../api.ts";
import { resetTemporaryPage } from "./reset-page.ts";
import { expandGroups, groupOf, toggleGroup } from "../editor/visual-groups.ts";
import { FilterBar } from "./FilterBar.tsx";
import type {
  FilterDef,
  LinkEnd,
  LinkSide,
  ModelDoc,
  NavigationFilterRange,
  Page,
  ReportTheme,
  Visual,
} from "../../../shared/types.ts";
import type { DragPayload } from "../editor/store.ts";
import { getDrag, setDrag } from "../editor/store.ts";
import { ErrorBoundary, cx } from "../ui.tsx";
import { VisualView } from "../visuals/VisualView.tsx";
import type { PointSel, SeriesInfo } from "../visuals/chartOption.ts";
import { VISUAL_LABELS } from "../../../shared/visuals.ts";
import { filterActive, filterText } from "../visuals/describe.ts";
import {
  HostCtx,
  autoTitle,
  type ActiveFilter,
  type DrillState,
  type SlicerState,
  type VisualHost,
} from "../visuals/host.tsx";
import { themeOf } from "../visuals/theme.ts";
import { LinksLayer, type PendingLink } from "./LinksLayer.tsx";
import { SIDES, nearestSide } from "./links.ts";
import "../styles/textile-dashboard.css";

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface CanvasEdit {
  selectedIds: string[];
  selectedLinkId: string | null;
  onSelect(ids: string[]): void;
  onSelectLink(id: string | null): void;
  /** 移动或缩放了一个或一组视觉对象。key 相同的连续修改只算一步撤销。 */
  onMove(changes: ({ id: string } & Rect)[], key: string): void;
  onDrop(
    payload: DragPayload,
    target: { visualId?: string; x: number; y: number },
  ): void;
  onSort(visual: Visual, itemId: string): void;
  onSlicer(visual: Visual, s: SlicerState): void;
  reportSeries(visualId: string, series: SeriesInfo[]): void;
  /** 从一个对象的连接点拉线到另一个对象 */
  onLink(from: LinkEnd, to: LinkEnd): void;
  /** 从连接点拉到空白处：在那里新建一张卡片并连上 */
  onLinkToNew(from: LinkEnd, at: { x: number; y: number }): void;
  /** 双击流程卡片直接改文字 */
  onEditText(visual: Visual, text: string): void;
  /** 右键：在对象、空白处或连线上 */
  onContextMenu(e: CanvasContext): void;
  /** 格式刷：正在刷的时候点对象就把格式刷过去；点空白处传空字符串表示结束 */
  painting: boolean;
  onPaint(targetId: string): void;
  /** 编辑器里的「去解决」 */
  goto(target: "model" | "datasources"): void;
  fixMissing(visual: Visual): void;
  editMeasure(measureId: string): void;
}

export interface CanvasContext {
  kind: "visual" | "blank" | "link";
  id?: string;
  /** 屏幕坐标，菜单放在这里 */
  x: number;
  y: number;
  /** 页面坐标，「粘贴到这里」用 */
  at: { x: number; y: number };
}

import { mobileLayout } from "./mobile-layout.ts";

interface Props {
  desktopReader?: boolean;
  readOnlyPreview?: boolean;
  exportContext?: string;
  compactReading?: boolean;
  mode: "draft" | "published";
  reportId: string;
  page: Page;
  pageIds?: string[];
  model: ModelDoc;
  themeDef: ReportTheme;
  reportFilters: FilterDef[];
  navigationFilterRange?: NavigationFilterRange;
  refreshToken: number;
  edit?: CanvasEdit;
  /** 'fit' 自动适应宽度（编辑时适应整页），'page' 始终适应整页 */
  zoom?: number | "fit" | "page";
  onScale?: (scale: number) => void;
  /** 点带跳转的流程卡片时 */
  readerConditions?: {filter:FilterDef;source:string}[];
  onRemoveReaderCondition?: (id:string)=>void;
  onApplyPageFilter?: (visualId:string, filters:FilterDef[])=>void;
  onResetPageFilters?: () => void;
  navigationContext?:string;
  parameterFilters?:FilterDef[];
  onGotoReport?: (reportId: string,parameter?:boolean) => void;
  onGotoPage?: (pageId: string, filters?: FilterDef[]) => void;
  /** 能不能导出表格里的数据 */
  canExport?: boolean;
  /** 导出用：不留边距，按 1:1 画 */
  bare?: boolean;
  /** 查看页：画布上方一行，列出正在起作用的筛选，可以逐个去掉 */
  filterBar?: boolean;
}

interface Selection {
  keys: Set<string>;
  sels: PointSel[];
}

function slicerFilter(v: Visual, st: SlicerState): FilterDef | null {
  const item = v.wells.axis?.[0];
  if (v.type !== "slicer" || !item?.field) return null;
  if ((v.format?.slicer?.style ?? "list") === "between") {
    const [lo, hi] = st.range ?? [null, null];
    if (
      (lo === null || lo === undefined || lo === "") &&
      (hi === null || hi === undefined || hi === "")
    )
      return null;
    return {
      id: `slicer:${v.id}`,
      field: item.field,
      grain: item.grain,
      op: "between",
      values: [lo ?? null, hi ?? null],
    };
  }
  if (!st.values?.length) return null;
  return {
    id: `slicer:${v.id}`,
    field: item.field,
    grain: item.grain,
    op: "in",
    values: st.values,
  };
}

/** 一个视觉对象上按住 Ctrl 选了多个点：同一字段的值合并成一个「属于」条件 */
function mergeSels(sels: PointSel[]): FilterDef[] {
  if (sels.length === 1) return sels[0]!.filters;
  const byField = new Map<string, FilterDef>();
  for (const s of sels) {
    for (const f of s.filters) {
      const k = `${f.field.table}\u0001${f.field.column}\u0001${f.grain ?? ""}`;
      const vals = f.op === "isNull" ? [null] : f.values;
      const cur = byField.get(k);
      if (!cur) byField.set(k, { ...f, op: "in", values: [...vals] });
      else
        for (const v of vals) if (!cur.values.includes(v)) cur.values.push(v);
    }
  }
  return [...byField.values()];
}

const HANDLES = ["n", "s", "e", "w", "ne", "nw", "se", "sw"] as const;
const MIN_W = 60;
const MIN_H = 36;

/** 连接点放在边的外侧，按画布缩放反向放大，保证在屏幕上大小不变 */
const DOT_STYLE: Record<LinkSide, (inv: number) => CSSProperties> = {
  top: (inv) => ({
    left: "50%",
    top: 0,
    transform: `translate(-50%, -100%) scale(${inv})`,
    transformOrigin: "bottom center",
  }),
  bottom: (inv) => ({
    left: "50%",
    top: "100%",
    transform: `translate(-50%, 0) scale(${inv})`,
    transformOrigin: "top center",
  }),
  left: (inv) => ({
    left: 0,
    top: "50%",
    transform: `translate(-100%, -50%) scale(${inv})`,
    transformOrigin: "right center",
  }),
  right: (inv) => ({
    left: "100%",
    top: "50%",
    transform: `translate(0, -50%) scale(${inv})`,
    transformOrigin: "left center",
  }),
};

/** 视觉对象在提示里的称呼：标题，没有标题就用自动生成的名字或类型名 */
function visualName(model: ModelDoc, v: Visual): string {
  return (
    (v.format?.title?.text as string | undefined) ||
    autoTitle(model, v) ||
    VISUAL_LABELS[v.type]
  );
}

export function ReportCanvas({
  mode,
  desktopReader = false,
  readOnlyPreview = false,
  reportId,
  page,
  pageIds,
  model,
  themeDef,
  reportFilters,
  refreshToken,
  edit,
  zoom = "fit",
  onScale,
  onGotoPage,
  onGotoReport,
  navigationContext,
  navigationFilterRange,
  parameterFilters,
  onResetPageFilters,
  readerConditions = [],
  onRemoveReaderCondition,
  onApplyPageFilter,
  canExport = false,
  bare = false,
  filterBar = false,
  compactReading = false,
  exportContext,
}: Props) {
  const [fresh, setFresh] = useState<{token:string;expiresAt:number} | null>(null);
  const [refreshExpired, setRefreshExpired] = useState(false);
  const [refreshBusy, setRefreshBusy] = useState(false), [refreshCooldown, setRefreshCooldown] = useState(0);
  const refreshPending = useRef(false), refreshAlive = useRef(true);
  const freshScope = useRef({mode,reportId,pageId:page.id}); freshScope.current = {mode,reportId,pageId:page.id};
  useEffect(()=>{refreshAlive.current=true;return()=>{refreshAlive.current=false;};},[]);
  useEffect(()=>{if(!fresh)return;const timer=setTimeout(()=>setRefreshExpired(true),Math.max(0,fresh.expiresAt-Date.now()));return()=>clearTimeout(timer);},[fresh]);
  useEffect(()=>{if(!refreshCooldown)return;const timer=setInterval(()=>setRefreshCooldown(value=>Math.max(0,value-1)),1000);return()=>clearInterval(timer);},[refreshCooldown]);
  const requestFresh = async (visualId: string) => {
    if(mode!=="published" || edit || bare || refreshPending.current || refreshCooldown>0)return;
    const scope = JSON.stringify(freshScope.current);
    refreshPending.current=true;setRefreshBusy(true);
    try {
      const next=await api.refreshPage(reportId,page.id,visualId);
      if(!refreshAlive.current || JSON.stringify(freshScope.current)!==scope)return;
      setRefreshExpired(false);setFresh({token:next.token,expiresAt:next.expiresAt});setRefreshCooldown(Math.ceil(next.cooldownMs/1000));
    } catch(error) { if(refreshAlive.current) setRefreshCooldown(10); throw error; }
    finally {refreshPending.current=false;if(refreshAlive.current)setRefreshBusy(false);}
  };
  const latestFresh=useRef(requestFresh);latestFresh.current=requestFresh;
  const theme = useMemo(() => themeOf(themeDef, desktopReader), [themeDef, desktopReader]);
  const wrap = useRef<HTMLDivElement>(null);
  const pageEl = useRef<HTMLDivElement>(null);
  const [avail, setAvail] = useState({ w: 0, h: 0 });
  const [selections, setSelections] = useState<Record<string, Selection>>({});
  const [localSlicers, setLocalSlicers] = useState<Record<string, SlicerState>>(
    {},
  );
  const [drills, setDrills] = useState<Record<string, DrillState>>({});
  const [dropOn, setDropOn] = useState<string | null>(null);
  const [dragging, setDragging] = useState(false);
  useEffect(() => {
    const clear = () => { setDropOn(null); setDrag(null); };
    window.addEventListener("dragend", clear);
    return () => window.removeEventListener("dragend", clear);
  }, []);
  const [guides, setGuides] = useState<{ v: number[]; h: number[] }>({
    v: [],
    h: [],
  });
  const [marquee, setMarquee] = useState<Rect | null>(null);
  const [pending, setPending] = useState<PendingLink | null>(null);
  const [hires, setHires] = useState(false);

  // 导出当前页的图片前，导出模块会发这个事件，让图表先按两倍的清晰度重画一遍
  useEffect(() => {
    if (bare) return;
    const on = (e: Event) => setHires(!!(e as CustomEvent).detail);
    window.addEventListener("cc:hires", on);
    return () => window.removeEventListener("cc:hires", on);
  }, [bare]);

  useLayoutEffect(() => {
    if (!wrap.current) return;
    const ro = new ResizeObserver(([e]) =>
      setAvail({ w: e!.contentRect.width, h: e!.contentRect.height }),
    );
    ro.observe(wrap.current);
    return () => ro.disconnect();
  }, []);

  // 换页时清掉联动选择和下钻
  useEffect(() => {
    setSelections({});
    setDrills({});
  }, [page.id]);

  const pad = bare ? 0 : edit ? 28 : 16;
  const fit =
    avail.w > 0
      ? Math.max(
          0.001,
          edit || zoom === "page"
            ? Math.min(
                (avail.w - pad * 2) / page.width,
                (avail.h - pad * 2) / page.height,
              )
            : (avail.w - pad * 2) / page.width,
        )
      : 1;
  const compact = useMemo(() => compactReading && (mode === "published" || readOnlyPreview) && !edit && !bare && !hires && avail.w <= 600 ? mobileLayout(page, Math.floor(avail.w) - 16) : null, [compactReading, mode, readOnlyPreview, edit, bare, hires, avail.w, page]);
  const scale = compact ? 1 : bare ? 1 : zoom === "fit" || zoom === "page" ? fit : zoom;
  useEffect(() => onScale?.(scale), [scale, onScale]);

  const stateOf = useCallback(
    (v: Visual): SlicerState =>
      edit ? (v.slicer ?? {}) : (localSlicers[v.id] ?? v.slicer ?? {}),
    [edit, localSlicers],
  );

  // 切片器的状态只在和筛选有关的部分变化时才重新计算，拖动视觉对象不会触发
  const slicerKey = JSON.stringify(
    page.visuals
      .filter((v) => v.type === "slicer")
      .map((v) => [
        v.id,
        v.wells.axis?.[0]?.field,
        v.wells.axis?.[0]?.grain,
        v.format?.slicer?.style,
        stateOf(v),
      ]),
  );
  const latestVisuals = useRef(page.visuals);
  latestVisuals.current = page.visuals;
  const latestState = useRef(stateOf);
  latestState.current = stateOf;
  const latestEdit = useRef(edit);
  latestEdit.current = edit;
  const latestGoto = useRef(onGotoPage);
  latestGoto.current = onGotoPage;

  const sources = useMemo(() => {
    const out: {
      id: string;
      kind: "slicer" | "select";
      filters: FilterDef[];
    }[] = [];
    for (const v of latestVisuals.current) {
      const f = slicerFilter(v, latestState.current(v));
      if (f) out.push({ id: v.id, kind: "slicer", filters: [f] });
    }
    for (const [id, sel] of Object.entries(selections))
      if (sel.sels.length)
        out.push({ id, kind: "select", filters: mergeSels(sel.sels) });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slicerKey, selections]);

  const latestReportGoto = useRef(onGotoReport); latestReportGoto.current = onGotoReport;
  const latestApplyFilter = useRef(onApplyPageFilter); latestApplyFilter.current = onApplyPageFilter;
  const latestRemoveReader = useRef(onRemoveReaderCondition); latestRemoveReader.current = onRemoveReaderCondition;
  const canApplyFilter = mode === "published" && !edit && !bare && !!onApplyPageFilter;
  const latestReset = useRef(onResetPageFilters); latestReset.current = onResetPageFilters;
  const canResetPage = mode === "published" && !edit && !bare && !!onResetPageFilters;
  const hasReportGoto = !!onGotoReport;
  const hasGoto = !!onGotoPage;
  const barSource = useRef<{
    interactive: () => ActiveFilter[];
    fixed: () => ActiveFilter[];
  }>({ interactive: () => [], fixed: () => [] });
  const host = useMemo<VisualHost>(() => {
    const cache = new Map<string, FilterDef[]>();
    const host: VisualHost = {
      mode,
      desktopReader,
      readOnlyPreview,
      reportId,
      exportContext,
      refreshContext: fresh?.token,
      navigationContext:readOnlyPreview?undefined:navigationContext,
      navigationFilterRange,
      parameterFilters:readOnlyPreview?[]:parameterFilters,
      sourceSlicer:(id)=>latestVisuals.current.find(v=>v.id===id&&v.type==="slicer"),
      refreshPageData: mode === "published" && !edit && !bare && !navigationContext ? id => latestFresh.current(id) : undefined,
      refreshBusy, refreshCooldown, refreshExpired,
      pageId: page.id,
      pageIds,
      exportTable: (id) => latestVisuals.current.find(v => v.id === id && v.type === "table"),
      model,
      theme,
      scale,
      chartDpr: bare || hires ? 2 : undefined,
      editable: !!edit,
      canExport,
      reportFilters,
      pageFilters: page.filters,
      refreshToken,
      extraFor(id) {
        let hit = cache.get(id);
        if (!hit)
          cache.set(
            id,
            (hit = sources
              .filter((s) => s.id !== id)
              .flatMap((s) => s.filters)),
          );
        return hit;
      },
      selectedKeys: (id) => selections[id]?.keys ?? null,
      select(id, sel, additive) {
        setSelections((cur) => {
          if (!sel) {
            if (!cur[id]) return cur;
            const { [id]: _drop, ...rest } = cur;
            return rest;
          }
          const mine = cur[id];
          if (additive && mine) {
            const sels = mine.keys.has(sel.key)
              ? mine.sels.filter((s) => s.key !== sel.key)
              : [...mine.sels, sel];
            return {
              ...cur,
              [id]: { keys: new Set(sels.map((s) => s.key)), sels },
            };
          }
          // 再点一次同一个点 = 取消
          if (mine && mine.sels.length === 1 && mine.keys.has(sel.key)) {
            const { [id]: _drop, ...rest } = cur;
            return rest;
          }
          return {
            ...(additive ? cur : {}),
            [id]: { keys: new Set([sel.key]), sels: [sel] },
          };
        });
      },
      slicerState: (v) => latestState.current(v),
      setSlicerState(v, s) {
        if (edit) edit.onSlicer(v, s);
        else setLocalSlicers((cur) => ({ ...cur, [v.id]: s }));
      },
      setSort: edit ? (v, itemId) => edit.onSort(v, itemId) : undefined,
      reportSeries: edit?.reportSeries,
      drillOf: (id) => drills[id] ?? null,
      setDrill(id, next) {
        setDrills((cur) => {
          if (next) return { ...cur, [id]: next };
          if (!cur[id]) return cur;
          const { [id]: _drop, ...rest } = cur;
          return rest;
        });
        // 换了层级，原来点选的数据点就不存在了
        setSelections((cur) => {
          if (!cur[id]) return cur;
          const { [id]: _drop, ...rest } = cur;
          return rest;
        });
      },
      applyPageFilter: canApplyFilter ? (id,filters)=>latestApplyFilter.current?.(id,filters) : undefined,
      resetPageFilters: canResetPage ? () => {
        resetTemporaryPage(mode, !!latestEdit.current, {
          slicers: () => setLocalSlicers({}), selections: () => setSelections({}), drills: () => setDrills({}),
          reader: () => latestReset.current?.(),
        });
      } : undefined,
      gotoReport: hasReportGoto ? (id,parameter) => latestReportGoto.current?.(id,parameter) : undefined,
      gotoPage: hasGoto
        ? (id, filters) => latestGoto.current?.(id, filters)
        : undefined,
      editText: edit
        ? (v, text) => latestEdit.current?.onEditText(v, text)
        : undefined,
      filtersFor(id) {
        const out: ActiveFilter[] = interactive(id);
        const self = latestVisuals.current.find((v) => v.id === id);
        const path = drills[id]?.path ?? [];
        if (path.length)
          out.push({
            key: `drill:${id}`,
            kind: "drill",
            from: "下钻",
            text: path.map((p) => p.label).join(" › "),
            clear: () => host.setDrill(id, { path: [] }),
          });
        for (const f of self?.filters ?? [])
          if (filterActive(f))
            out.push({
              key: `v:${f.id}`,
              kind: "visual",
              from: "这个图自己的筛选",
              text: filterText(model, f),
            });
        return [...out, ...fixedFilters()];
      },
      goto: edit ? (t) => latestEdit.current?.goto(t) : undefined,
      fixMissing: edit ? (v) => latestEdit.current?.fixMissing(v) : undefined,
      editMeasure: edit ? (id) => latestEdit.current?.editMeasure(id) : undefined,
    };
    /** 别的视觉对象带来的筛选：切片器和点选 */
    function interactive(exceptId: string | null): ActiveFilter[] {
      const out: ActiveFilter[] = readerConditions.filter(item=>filterActive(item.filter)).map(item=>({key:`reader:${item.filter.id}`,kind:"report",from:item.source,text:filterText(model,item.filter),clear:onRemoveReaderCondition ? ()=>latestRemoveReader.current?.(item.filter.id) : undefined}));
      for (const src of sources) {
        if (src.id === exceptId) continue;
        const v = latestVisuals.current.find((x) => x.id === src.id);
        if (!v) continue;
        const name = visualName(model, v);
        for (const f of src.filters)
          out.push({
            key: `${src.kind}:${src.id}:${f.field.table}.${f.field.column}`,
            kind: src.kind,
            from:
              src.kind === "slicer" ? `切片器「${name}」` : `点选了「${name}」`,
            text: filterText(model, f),
            clear:
              src.kind === "slicer"
                ? () => host.setSlicerState(v, {})
                : () => host.select(src.id, null, false),
          });
      }
      return out;
    }
    /** 报表作者设置的筛选，看报表的人去不掉 */
    function fixedFilters(): ActiveFilter[] {
      return [
        ...page.filters
          .filter(filterActive)
          .map((f): ActiveFilter => ({
            key: `p:${f.id}`,
            kind: "page",
            from: "这一页的筛选",
            text: filterText(model, f),
          })),
        ...reportFilters
          .filter((f) => filterActive(f) && !f.id.startsWith("nav_"))
          .map((f): ActiveFilter => ({
            key: `r:${f.id}`,
            kind: "report",
            from: "整份报表的筛选",
            text: filterText(model, f),
          })),
      ];
    }
    barSource.current = {
      interactive: () => interactive(null),
      fixed: fixedFilters,
    };
    return host;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    mode,
    desktopReader,
    readOnlyPreview,
    reportId,
    page.id,
    pageIds,
    page.filters,
    model,
    theme,
    scale,
    bare,
    hires,
    !!edit,
    canExport,
    reportFilters,
    refreshToken,
    sources,
    selections,
    slicerKey,
    drills,
    hasGoto,
    hasReportGoto,
    navigationContext,
    navigationFilterRange,
    parameterFilters,
    canResetPage,
    canApplyFilter,
    readerConditions,
    onRemoveReaderCondition,
    exportContext, fresh, refreshBusy, refreshCooldown, refreshExpired,
  ]);

  const toPage = (clientX: number, clientY: number) => {
    const r = pageEl.current!.getBoundingClientRect();
    return { x: (clientX - r.left) / scale, y: (clientY - r.top) / scale };
  };

  // ---- 拖动 / 缩放
  const startDrag = (
    e: ReactPointerEvent,
    v: Visual,
    dir: string | null,
    moving: Visual[],
    collapseOnClick: boolean,
  ) => {
    if (!edit || e.button !== 0) return;
    if (dir && groupOf(page.visuals,v.id)) return;
    if (!dir) { const expanded=new Set(expandGroups(page,moving.map(v=>v.id))); moving=page.visuals.filter(v=>expanded.has(v.id)); }
    const positionBlocked = moving.some(v => v.positionLocked === true);
    const target = e.target as HTMLElement;
    if (!dir) {
      if (target.closest("input,textarea,select,a,[data-nodrag]")) return;
      // 点在滚动条上是要滚动，不是要拖动
      const sc = target.closest(
        ".grid-wrap,.slicer-items",
      ) as HTMLElement | null;
      if (sc) {
        const r = sc.getBoundingClientRect();
        if (
          e.clientX - r.left > sc.clientWidth * scale ||
          e.clientY - r.top > sc.clientHeight * scale
        )
          return;
      }
    }
    const sx = e.clientX;
    const sy = e.clientY;
    const start: Rect = { x: v.x, y: v.y, w: v.w, h: v.h };
    const group = moving.map((m) => ({
      id: m.id,
      x: m.x,
      y: m.y,
      w: m.w,
      h: m.h,
    }));
    const box = {
      x: Math.min(...group.map((g) => g.x)),
      y: Math.min(...group.map((g) => g.y)),
      r: Math.max(...group.map((g) => g.x + g.w)),
      b: Math.max(...group.map((g) => g.y + g.h)),
    };
    // 对齐参考线：别的对象的边和中线，再加上页面的边和中线
    const movingIds = new Set(group.map((g) => g.id));
    const others = latestVisuals.current.filter((o) => !movingIds.has(o.id));
    const xs = [
      0,
      page.width / 2,
      page.width,
      ...others.flatMap((o) => [o.x, o.x + o.w / 2, o.x + o.w]),
    ];
    const ys = [
      0,
      page.height / 2,
      page.height,
      ...others.flatMap((o) => [o.y, o.y + o.h / 2, o.y + o.h]),
    ];
    const key = `move:${group.map((g) => g.id).join(",")}:${dir ?? ""}`;
    let moved = false;
    const snap = (n: number, ev: PointerEvent) =>
      ev.altKey ? Math.round(n) : Math.round(n / 4) * 4;
    /** 在候选线里找离得够近的一条，返回要补的偏移 */
    const near = (
      mine: number[],
      cands: number[],
      thr: number,
    ): { d: number; at: number } | null => {
      let best: { d: number; at: number } | null = null;
      for (const m of mine) {
        for (const c of cands) {
          const d = c - m;
          if (Math.abs(d) <= thr && (!best || Math.abs(d) < Math.abs(best.d)))
            best = { d, at: c };
        }
      }
      return best;
    };
    const onMove = (ev: PointerEvent) => {
      let dx = (ev.clientX - sx) / scale;
      let dy = (ev.clientY - sy) / scale;
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      if (!moved) {
        moved = true;
        if (!positionBlocked) setDragging(true);
      }
      if (positionBlocked) return;
      if (!dir) {
        dx = Math.max(40 - box.r, Math.min(page.width - 40 - box.x, dx));
        dy = Math.max(-box.y, Math.min(page.height - 24 - box.y, dy));
        // 先吸附到网格（以被拖的那个对象为准），再看有没有可以对齐的参考线
        dx = snap(start.x + dx, ev) - start.x;
        dy = snap(start.y + dy, ev) - start.y;
        const lines = { v: [] as number[], h: [] as number[] };
        if (!ev.altKey) {
          const thr = 5 / scale;
          const hx = near(
            [box.x + dx, (box.x + box.r) / 2 + dx, box.r + dx],
            xs,
            thr,
          );
          const hy = near(
            [box.y + dy, (box.y + box.b) / 2 + dy, box.b + dy],
            ys,
            thr,
          );
          if (hx) {
            dx += hx.d;
            lines.v.push(hx.at);
          }
          if (hy) {
            dy += hy.d;
            lines.h.push(hy.at);
          }
        }
        setGuides(lines);
        edit.onMove(
          group.map((g) => ({
            ...g,
            x: moving.some(v=>groupOf(page.visuals,v.id)) ? g.x + Math.round(dx) : Math.round(g.x + dx),
            y: moving.some(v=>groupOf(page.visuals,v.id)) ? g.y + Math.round(dy) : Math.round(g.y + dy),
          })),
          key,
        );
        return;
      }
      const r = { ...start };
      if (dir.includes("e")) r.w = snap(Math.max(MIN_W, start.w + dx), ev);
      if (dir.includes("s")) r.h = snap(Math.max(MIN_H, start.h + dy), ev);
      if (dir.includes("w")) {
        const nx = snap(Math.min(start.x + start.w - MIN_W, start.x + dx), ev);
        r.w = start.x + start.w - nx;
        r.x = nx;
      }
      if (dir.includes("n")) {
        const ny = snap(Math.min(start.y + start.h - MIN_H, start.y + dy), ev);
        r.h = start.y + start.h - ny;
        r.y = ny;
      }
      edit.onMove([{ id: v.id, ...r }], key);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setGuides({ v: [], h: [] });
      setTimeout(() => setDragging(false), 0);
      // 在已选中的一组里点了一下没拖：只留下点的这一个
      if (!moved && collapseOnClick) edit.onSelect([v.id]);
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  const pressVisual = (e: ReactPointerEvent, v: Visual) => {
    if (!edit || e.button !== 0) return;
    if (edit.painting) {
      e.preventDefault();
      edit.onPaint(v.id);
      return;
    }
    const ids = edit.selectedIds;
    if (e.shiftKey) {
      // 按住 Shift 点：加进选中的一组，或从里面去掉
      edit.onSelect(
        toggleGroup(page,ids,v.id),
      );
      return;
    }
    if (ids.length > 1 && ids.includes(v.id)) {
      const set = new Set(ids);
      startDrag(
        e,
        v,
        null,
        latestVisuals.current.filter((o) => set.has(o.id)),
        true,
      );
      return;
    }
    if (ids.length !== 1 || ids[0] !== v.id) edit.onSelect([v.id]);
    startDrag(e, v, null, [v], false);
  };

  // ---- 在空白处按下：框选；只是点一下就取消选择
  const pressBlank = (e: ReactPointerEvent) => {
    if (e.button !== 0) return;
    if (!edit || !pageEl.current) {
      setSelections({});
      return;
    }
    if (edit.painting) {
      edit.onPaint("");
      return;
    }
    const origin = toPage(e.clientX, e.clientY);
    const sx = e.clientX;
    const sy = e.clientY;
    const keep = e.shiftKey ? edit.selectedIds : [];
    let moved = false;
    const onMove = (ev: PointerEvent) => {
      if (!moved && Math.hypot(ev.clientX - sx, ev.clientY - sy) < 4) return;
      moved = true;
      const p = toPage(ev.clientX, ev.clientY);
      const box: Rect = {
        x: Math.min(origin.x, p.x),
        y: Math.min(origin.y, p.y),
        w: Math.abs(p.x - origin.x),
        h: Math.abs(p.y - origin.y),
      };
      setMarquee(box);
      const hit = latestVisuals.current
        .filter(
          (o) =>
            o.x < box.x + box.w &&
            o.x + o.w > box.x &&
            o.y < box.y + box.h &&
            o.y + o.h > box.y,
        )
        .map((o) => o.id);
      const next = [...new Set([...keep, ...hit])];
      const cur = latestEdit.current?.selectedIds ?? [];
      if (next.length !== cur.length || next.some((id, i) => id !== cur[i]))
        edit.onSelect(next);
    };
    const onUp = () => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setMarquee(null);
      if (!moved) {
        edit.onSelect([]);
        edit.onSelectLink(null);
        setSelections({});
      }
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // ---- 从连接点拉一条线
  const startLink = (e: ReactPointerEvent, v: Visual, side: LinkSide) => {
    if (!edit || e.button !== 0) return;
    e.stopPropagation();
    e.preventDefault();
    const from: LinkEnd = { id: v.id, side };
    const sx = e.clientX;
    const sy = e.clientY;
    let last: PendingLink = { from, ...toPage(e.clientX, e.clientY) };
    const hitTest = (p: { x: number; y: number }): LinkEnd | undefined => {
      const hit = [...latestVisuals.current]
        .sort((a, b) => b.z - a.z)
        .find(
          (o) =>
            o.id !== v.id &&
            p.x >= o.x - 8 &&
            p.x <= o.x + o.w + 8 &&
            p.y >= o.y - 8 &&
            p.y <= o.y + o.h + 8,
        );
      return hit ? { id: hit.id, side: nearestSide(hit, p) } : undefined;
    };
    const onMove = (ev: PointerEvent) => {
      const p = toPage(ev.clientX, ev.clientY);
      last = { from, ...p, target: hitTest(p) };
      setPending(last);
    };
    const onUp = (ev: PointerEvent) => {
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      setPending(null);
      if (last.target) edit.onLink(from, last.target);
      else if (
        Math.hypot(ev.clientX - sx, ev.clientY - sy) > 36 &&
        last.x >= 0 &&
        last.y >= 0 &&
        last.x <= page.width &&
        last.y <= page.height
      )
        edit.onLinkToNew(from, { x: last.x, y: last.y });
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
  };

  // ---- 接收拖进来的字段
  // ---- 右键菜单
  const contextOn = (
    e: ReactMouseEvent,
    kind: CanvasContext["kind"],
    id?: string,
  ) => {
    if (!edit || !pageEl.current) return;
    e.preventDefault();
    e.stopPropagation();
    if (kind === "visual" && id && !edit.selectedIds.includes(id))
      edit.onSelect([id]);
    if (kind === "link" && id) edit.onSelectLink(id);
    if (kind === "blank") {
      edit.onSelect([]);
      edit.onSelectLink(null);
    }
    edit.onContextMenu({
      kind,
      id,
      x: e.clientX,
      y: e.clientY,
      at: toPage(e.clientX, e.clientY),
    });
  };

  const canDrop = () => {
    const p = getDrag();
    return !!edit && !!p && p.kind !== "item";
  };
  const dropOnPage = (e: ReactDragEvent) => {
    const p = getDrag();
    if (!edit || !p || p.kind === "item" || !pageEl.current) return;
    e.preventDefault();
    const at = toPage(e.clientX, e.clientY);
    if (!Number.isFinite(at.x) || !Number.isFinite(at.y) || at.x < 0 || at.y < 0 || at.x > page.width || at.y > page.height) return;
    setDrag(null);
    edit.onDrop(p, at);
    setDropOn(null);
  };

  const background = page.background ?? theme.page;
  const pageStyle: CSSProperties = {
    width: compact?.width ?? page.width,
    height: compact?.height ?? page.height,
    transform: `scale(${scale})`,
    background,
  };
  const ordered = useMemo(
    () => [...page.visuals].sort((a, b) => a.z - b.z),
    [page.visuals],
  );
  const selectedSet = useMemo(
    () => new Set(edit?.selectedIds ?? []),
    [edit?.selectedIds],
  );
  const single = edit?.selectedIds.length === 1;
  const inv = 1 / scale;

  const barItems = filterBar
    ? [...barSource.current.interactive(), ...barSource.current.fixed()]
    : [];
  const clearAll = () => {
    // New button conditions are temporary, while manual/fixed reader filters retain their semantics.
    for (const item of readerConditions)
      if (item.filter.id.startsWith("nav_button_")) latestRemoveReader.current?.(item.filter.id);
    setSelections({});
    setLocalSlicers((cur) => {
      const next = { ...cur };
      for (const v of page.visuals) if (v.type === "slicer") next[v.id] = {};
      return next;
    });
  };

  return (
    <HostCtx.Provider value={host}>
      {filterBar && <FilterBar items={barItems} color={theme.text2} onClear={clearAll} />}
      <div
        ref={wrap}
        className={cx("canvas-wrap", !edit && "readonly", bare && "bare", compact && "compact-reading")}
        onPointerDown={(e) => {
          if (
            e.target === e.currentTarget ||
            (e.target as HTMLElement).classList.contains("canvas-sizer")
          ) {
            edit?.onSelect([]);
            edit?.onSelectLink(null);
            setSelections({});
          }
        }}
      >
        <div
          className="canvas-sizer"
          style={{ width: (compact?.width ?? page.width) * scale, height: (compact?.height ?? page.height) * scale }}
        >
          <div
            ref={pageEl}
            className={cx(
              "canvas-page",
              themeDef?.palette === "textile" && "textile-dashboard",
              themeDef?.palette === "textile" && theme.mode === "dark" && !page.background && "textile-weave",
              edit && "editable",
              dropOn === "page" && "drop",
              pending && "linking",
              edit?.painting && "painting",
            )}
            style={pageStyle}
            onPointerDown={(e) => e.target === e.currentTarget && pressBlank(e)}
            onContextMenu={(e) =>
              e.target === e.currentTarget && contextOn(e, "blank")
            }
            onDragEnter={(e) => canDrop() && e.preventDefault()}
            onDragOver={(e) => {
              if (!canDrop()) return;
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              if (e.target === e.currentTarget) setDropOn("page");
            }}
            onDragLeave={(e) => e.target === e.currentTarget && setDropOn(null)}
            onDrop={(e) => (e.target === e.currentTarget || getDrag()?.kind === "component") && dropOnPage(e)}
          >
            {(compact?.ordered ?? ordered).map((v) => {
              const selected = selectedSet.has(v.id);
              return (
                <div
                  key={v.id}
                  data-visual={v.id}
                  className={cx(
                    "vframe",
                    edit && "editable",
                    selected && "selected",
                    edit && v.positionLocked === true && "position-locked",
                    edit && groupOf(page.visuals,v.id) && "is-grouped",
                    selected && !single && "multi",
                    dropOn === v.id && "drop",
                    pending?.target?.id === v.id && "link-target",
                  )}
                  style={{
                    left: compact?.frames.get(v.id)?.x ?? v.x,
                    top: compact?.frames.get(v.id)?.y ?? v.y,
                    width: compact?.frames.get(v.id)?.w ?? v.w,
                    height: compact?.frames.get(v.id)?.h ?? v.h,
                    zIndex: v.z,
                  }}
                  onPointerDown={(e) => pressVisual(e, v)}
                  onContextMenu={(e) => {
                    // 输入框里保留浏览器自己的右键菜单（复制粘贴文字）
                    if ((e.target as HTMLElement).closest("input,textarea"))
                      return;
                    contextOn(e, "visual", v.id);
                  }}
                  onDragEnter={(e) => canDrop() && e.preventDefault()}
                  onDragOver={(e) => {
                    if (!canDrop()) return;
                    e.preventDefault();
                    e.stopPropagation();
                    e.dataTransfer.dropEffect = "copy";
                    setDropOn(v.id);
                  }}
                  onDragLeave={() =>
                    setDropOn((cur) => (cur === v.id ? null : cur))
                  }
                  onDrop={(e) => {
                    const p = getDrag();
                    if (!edit || !p || p.kind === "item") return;
                    e.preventDefault();
                    e.stopPropagation();
                    if (p.kind === "component") { dropOnPage(e); return; }
                    setDrag(null);
                    edit.onDrop(p, { visualId: v.id, x: 0, y: 0 });
                    setDropOn(null);
                  }}
                >
                  <ErrorBoundary label="这个视觉对象">
                    <VisualView visual={v} />
                  </ErrorBoundary>
                  {edit && groupOf(page.visuals,v.id) && <span className="visual-group-badge" title="组合成员：点击选择整组，解组后可单独编辑">组合</span>}
                  {edit && v.positionLocked === true && <span className="position-lock-badge" title="位置已锁定，仍可选择和编辑内容">位置锁定</span>}
                  {dragging && selected && <div className="drag-shield" />}
                  {edit &&
                    !dragging &&
                    SIDES.map((side) => (
                      <span
                        key={side}
                        className={`link-dot link-dot-${side}`}
                        style={DOT_STYLE[side](inv)}
                        title="按住拖到另一个对象上，连一条线"
                        onPointerDown={(e) => startLink(e, v, side)}
                      >
                        <i />
                      </span>
                    ))}
                  {selected &&
                    v.positionLocked !== true &&
                    single &&
                    HANDLES.map((h) => (
                      <span
                        key={h}
                        className={`handle handle-${h}`}
                        style={{ transform: `scale(${inv})` }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          startDrag(e, v, h, [v], false);
                        }}
                      />
                    ))}
                </div>
              );
            })}
            <LinksLayer
              page={page}
              theme={theme}
              background={background}
              selectedId={edit?.selectedLinkId}
              onSelect={edit ? (id) => edit.onSelectLink(id) : undefined}
              onContextMenu={
                edit ? (e, id) => contextOn(e, "link", id) : undefined
              }
              pending={pending}
            />
            {guides.v.map((x) => (
              <i
                key={`v${x}`}
                className="guide guide-v"
                style={{ left: x, width: inv }}
              />
            ))}
            {guides.h.map((y) => (
              <i
                key={`h${y}`}
                className="guide guide-h"
                style={{ top: y, height: inv }}
              />
            ))}
            {marquee && (
              <div
                className="marquee"
                style={{
                  left: marquee.x,
                  top: marquee.y,
                  width: marquee.w,
                  height: marquee.h,
                  borderWidth: inv,
                }}
              />
            )}
          </div>
        </div>
      </div>
    </HostCtx.Provider>
  );
}
