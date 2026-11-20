import { cardNavigationRange, queryInteractionIdentity, rankingQueryConfig } from "./query-identity.ts";
// 视觉对象运行时需要的上下文（报表、主题、联动状态）和取数钩子。编辑器画布和只读查看页各自提供一份。
import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  Cell,
  FilterDef,
  ModelDoc,
  QueryRequest,
  NavigationFilterRange,
  Visual,
  VisualData,
  WellItem,
} from "../../../shared/types.ts";
import {
  AGG_LABELS,
  GRAIN_LABELS,
  VISUAL_WELLS,
  aggsFor,
  defaultAgg,
  isDateType,
  isDimItem,
  parentChildRelationship,
  type WellDef,
} from "../../../shared/visuals.ts";
import { api } from "../api.ts";
import type { PointSel, SeriesInfo } from "./chartOption.ts";
import type { ChartTheme } from "./theme.ts";

export interface SlicerState {
  values?: Cell[];
  range?: [Cell, Cell];
}

/** 一个图的下钻状态：有这个对象就表示打开了下钻，path 是一路点下来的值 */
export interface DrillState {
  path: { label: string; filters: FilterDef[] }[];
}

/** 正在起作用的一个筛选条件，筛选提示和「没有数据」的提示里列出来 */
export interface ActiveFilter {
  key: string;
  /** 给人看的一句话：「品类 是 家具」 */
  text: string;
  /** 从哪来的：切片器「品类」、点选了「各渠道每月销售额」、此页的筛选 */
  from: string;
  kind: "slicer" | "select" | "drill" | "visual" | "page" | "report";
  /** 能当场去掉的给出这个；报表作者设置的筛选去不掉 */
  clear?: () => void;
}

export interface VisualHost {
  desktopReader?: boolean;
  readOnlyPreview?: boolean;
  exportContext?: string;
  navigationContext?: string;
  navigationFilterRange?: NavigationFilterRange;
  parameterFilters?:FilterDef[];
  sourceSlicer?(id:string):Visual|undefined;
  refreshContext?: string;
  refreshPageData?(visualId: string): Promise<void>;
  refreshBusy?: boolean;
  refreshExpired?: boolean;
  refreshCooldown?: number;
  mode: "draft" | "published";
  reportId: string;
  pageId: string;
  model: ModelDoc;
  theme: ChartTheme;
  /** 画布缩放比例（图表按它提高清晰度） */
  scale: number;
  /** 导出图片时用：图表按这个像素比重画，导出来才清楚 */
  chartDpr?: number;
  editable: boolean;
  /** 能不能把表格里的数据导出去 */
  canExport: boolean;
  reportFilters: FilterDef[];
  pageFilters: FilterDef[];
  /** 其他视觉对象（切片器、点选）给这个视觉对象带来的筛选 */
  extraFor(visualId: string): FilterDef[];
  selectedKeys(visualId: string): Set<string> | null;
  select(visualId: string, sel: PointSel | null, additive: boolean): void;
  slicerState(visual: Visual): SlicerState;
  setSlicerState(visual: Visual, s: SlicerState): void;
  /** 编辑时点表头排序会写回报表；查看时为空，由视觉对象自己在本地排 */
  setSort?(visual: Visual, itemId: string): void;
  reportSeries?(visualId: string, series: SeriesInfo[]): void;
  drillOf(visualId: string): DrillState | null;
  setDrill(visualId: string, next: DrillState | null): void;
  /** 点带跳转的流程卡片时跳到另一页 */
  applyPageFilter?(visualId:string, filters:FilterDef[]): void;
  resetPageFilters?(): void;
  gotoReport?(reportId: string, parameter?:boolean): void;
  gotoPage?(pageId: string, filters?: FilterDef[]): void;
  pageIds?: string[];
  /** Only visual objects from the currently scoped mounted page. */
  exportTable?(visualId: string): Visual | undefined;
  /** 编辑时双击流程卡片直接改文字 */
  editText?(visual: Visual, text: string): void;
  /** 对这个视觉对象起作用的筛选（不含它自己点选的） */
  filtersFor(visualId: string): ActiveFilter[];
  /** 出错时的「去解决」：编辑器里跳到模型视图或数据源 */
  goto?(target: "model" | "datasources"): void;
  /** 编辑器里：把视觉对象上已经不在模型里的字段去掉 */
  fixMissing?(visual: Visual): void;
  /** 编辑器里：打开度量值编辑框，替换指标内部已失效的字段 */
  editMeasure?(measureId: string): void;
  refreshToken: number;
}

export const HostCtx = createContext<VisualHost | null>(null);
export function useHost(): VisualHost {
  const h = useContext(HostCtx);
  if (!h) throw new Error("缺少 VisualHost");
  return h;
}

// ------------------------------------------------------------ 字段显示名（和后端生成结果列名的规则一致）
export function findColumn(model: ModelDoc, item: WellItem) {
  const table = model.tables.find((t) => t.id === item.field?.table);
  const column = table?.columns.find((c) => c.name === item.field?.column);
  return table && column ? { table, column } : null;
}

export function itemLabel(
  model: ModelDoc,
  item: WellItem,
  well: WellDef,
): string {
  if (item.kind === "measure")
    return (
      item.label ||
      model.measures.find((m) => m.id === item.measureId)?.name ||
      "（已删除的度量值）"
    );
  const hit = findColumn(model, item);
  if (!hit) return "（已删除的字段）";
  const base = item.label || hit.column.label || hit.column.name;
  if (item.label) return item.label;
  if (isDimItem(item, well)) {
    const grained =
      isDateType(hit.column.dataType) && item.grain && item.grain !== "raw";
    return grained ? `${base}（${GRAIN_LABELS[item.grain!]}）` : base;
  }
  const allowed = aggsFor(hit.column.dataType);
  const agg =
    item.agg && item.agg !== "none" && allowed.includes(item.agg)
      ? item.agg
      : allowed.includes(defaultAgg(hit.column))
        ? defaultAgg(hit.column)
        : allowed[0]!;
  return agg === "sum" ? base : `${base}（${AGG_LABELS[agg]}）`;
}

export function hasFields(visual: Visual): boolean {
  return Object.values(visual.wells ?? {}).some((items) => items.length > 0);
}

/** 没填标题时按字段自动生成一个 */
export function autoTitle(model: ModelDoc, visual: Visual): string {
  const wells = VISUAL_WELLS[visual.type] ?? [];
  const dims: string[] = [];
  const measures: string[] = [];
  for (const w of wells) {
    for (const item of visual.wells[w.key] ?? []) {
      (isDimItem(item, w) ? dims : measures).push(itemLabel(model, item, w));
    }
  }
  if (visual.type === "slicer") return dims[0] ?? "";
  if (
    visual.type === "table" ||
    visual.type === "matrix" ||
    visual.type === "card" ||
    visual.type === "multiCard" ||
    visual.type === "text"
  )
    return "";
  if (!measures.length) return dims.join("、");
  if (!dims.length) return measures.join("、");
  return `${measures.slice(0, 3).join("、")}${measures.length > 3 ? " 等" : ""}（按${dims.join("、")}）`;
}

// ------------------------------------------------------------ 取数
const modelKeys = new WeakMap<ModelDoc, { key: string; slim: ModelDoc }>();

/** 只保留和查询有关的部分：在模型视图里拖动表的位置不应该让图重新取数 */
function slimModel(model: ModelDoc): { key: string; slim: ModelDoc } {
  let hit = modelKeys.get(model);
  if (!hit) {
    const slim: ModelDoc = {
      tables: model.tables.map((t) => ({
        id: t.id,
        schema: t.schema,
        name: t.name,
        kind: t.kind,
        label: t.label,
        x: 0,
        y: 0,
        columns: t.columns.map((c) => ({
          name: c.name,
          dbType: c.dbType,
          dataType: c.dataType,
          nullable: c.nullable,
          label: c.label,
          defaultAgg: c.defaultAgg,
          format: c.format,
        })),
      })),
      relationships: model.relationships,
      measures: model.measures,
    };
    hit = { key: JSON.stringify(slim), slim };
    modelKeys.set(model, hit);
  }
  return hit;
}

const CACHE_TTL = 60_000;
const cache = new Map<string, { at: number; promise: Promise<VisualData> }>();

export function clearDataCache(): void {
  cache.clear();
}

function fetchCached(
  key: string,
  make: () => QueryRequest,
): Promise<VisualData> {
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < CACHE_TTL) return hit.promise;
  const promise = api.query(make());
  cache.set(key, { at: Date.now(), promise });
  promise.catch(() => cache.delete(key));
  if (cache.size > 300) cache.delete(cache.keys().next().value!);
  return promise;
}

export interface VisualDataState {
  data: VisualData | null;
  loading: boolean;
  error: string | null;
  /** 出错的类别：no_relation、missing_field、timeout、connect、query */
  errorCode?: string;
}

/** 拼出取数请求。导出表格时也用它，只是多带一个 exportRows。 */
export function queryRequest(
  h: VisualHost,
  v: Visual,
  extra: FilterDef[],
  opts: { search?: string; drill?: number; exportRows?: boolean; childParent?: Cell } = {},
): QueryRequest {
  const range = cardNavigationRange(h, v, opts.exportRows);
  const common = {
    ...(range ? {navigationFilterRange: range} : {}),
    reportId: h.reportId,
    exportContext: h.exportContext,
    refreshContext: h.refreshContext,
    navigationContext:h.mode==="published"&&!h.readOnlyPreview?h.navigationContext:undefined,
    pageId: h.pageId,
    visualId: v.id,
    extra: h.mode === "published" ? [...h.reportFilters, ...extra] : extra,
    search: opts.search || undefined,
    drill: opts.drill,
    childParent: opts.childParent,
    exportRows: opts.exportRows || undefined,
  };
  if (h.mode !== "draft") return { ...common, mode: "published" };
  return {
    ...common,
    mode: "draft",
    model: slimModel(h.model).slim,
    visual: {
      ...v,
      format: { matrix: v.format?.matrix, slicer: v.format?.slicer, ranking: rankingQueryConfig(v) },
      slicer: undefined,
    },
    pageFilters: h.pageFilters,
    reportFilters: h.reportFilters,
  };
}

/** 这个视觉对象现在受到的全部交互筛选：别的对象带来的，加上它自己下钻一路点下来的 */
export function interactionFilters(
  h: VisualHost,
  visualId: string,
): { extra: FilterDef[]; drill: number | undefined } {
  const drill = h.drillOf(visualId);
  const base = h.extraFor(visualId);
  return drill
    ? {
        extra: [...base, ...drill.path.flatMap((p) => p.filters)],
        drill: drill.path.length,
      }
    : { extra: base, drill: undefined };
}

/** nonce 变了就重新取一次（出错后点「重试」用） */
export function useVisualData(
  visual: Visual,
  search?: string,
  nonce = 0,
): VisualDataState {
  const host = useHost();
  const [state, setState] = useState<VisualDataState & { queryKey?: string }>({
    data: null,
    loading: false,
    error: null,
  });
  const active = hasFields(visual) && visual.type !== "text" && visual.type !== "actionButton" &&
    (visual.type !== "parentChildTable" || !!(
      parentChildRelationship(host.model, visual) &&
      visual.wells.columns?.length && visual.wells.children?.length
    ));
  const base = host.extraFor(visual.id);
  const drillState = host.drillOf(visual.id);
  const { extra, drill } = useMemo(
    () => interactionFilters(host, visual.id),
    [base, drillState],
  );

  // 只有会影响查询的部分才参与判断是否要重新取数；调格式不触发查询
  const visualPart = JSON.stringify({
    type: visual.type,
    wells: visual.wells,
    filters: visual.filters,
    sort: visual.sort,
    parentChild: visual.parentChild,
    topN: visual.topN,
    fm:
      visual.type === "matrix"
        ? {
            r: visual.format?.matrix?.rowSubtotals,
            c: visual.format?.matrix?.colSubtotals,
          }
        : undefined,
    ranking: rankingQueryConfig(visual),
    fs: visual.type === "slicer" ? visual.format?.slicer?.style : undefined,
    cards:
      visual.type === "colorCards"
        ? {
            key: visual.cardTemplate?.keyItemId,
            parent: visual.cardTemplate?.parentItemId,
            blocks: visual.cardTemplate?.blocks.map((b) => ({
              bindings: b.bindings,
              condition: b.condition,
              action: b.action,
              carry: b.link?.carry,
            })),
          }
        : undefined,
  });
  const range = cardNavigationRange(host, visual);
  const rest = queryInteractionIdentity(host.mode, host.reportFilters, host.pageFilters, extra, drill, search, range);
  const modelKey = host.mode === "draft" ? slimModel(host.model).key : "";
  const key = active
    ? [
        host.mode,
        host.reportId,
        host.pageId,
        visual.id,
        host.refreshToken,
        host.refreshContext ?? "",
        host.navigationContext ?? "",
        nonce,
        visualPart,
        rest,
        modelKey,
      ].join("\u0001")
    : "";

  const latest = useRef({ host, visual, extra, search, drill, key });
  latest.current = { host, visual, extra, search, drill, key };

  useEffect(() => {
    if (!key) {
      setState({ data: null, loading: false, error: null });
      return;
    }
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    const timer = setTimeout(() => {
      const {
        host: h,
        visual: v,
        extra: x,
        search: q,
        drill: lv,
      } = latest.current;
      const make = () => queryRequest(h, v, x, { search: q, drill: lv });
      const run = (retried: boolean) => {
        fetchCached(key, make).then(
          (data) => !cancelled && latest.current.key === key && setState({ data, loading: false, error: null, queryKey: key }),
          (e) => {
            if (cancelled || latest.current.key !== key) return;
            const current = latest.current.host;
            if (!retried && e?.status === 409 && e?.code === "draft_revision_changed" &&
                h.mode === "draft" && h.editable && !h.readOnlyPreview &&
                current.mode === "draft" && current.editable && !current.readOnlyPreview) {
              setState({ data: null, loading: true, error: null, queryKey: key });
              run(true); // One new authorized request; never reuse a rejected result.
              return;
            }
            setState({ data: null, loading: false, error: e?.message ?? "查询出错", errorCode: e?.code, queryKey: key });
          },
        );
      };
      run(false);
    }, 90);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [key]);

  // 父键和指标状态只属于其原始查询上下文，切换筛选或权限时先清空旧结果。
  // Keep the value and its coverage note with the same request when navigation is changed or cleared.
  const navigationCard = visual.type === "card" && (!!range || state.data?.navigationFilterSkipped === true);
  return (navigationCard || visual.type === "parentChildTable" || visual.type === "statusCard") && state.queryKey !== key
    ? { data: null, loading: !!key, error: null }
    : state;
}
