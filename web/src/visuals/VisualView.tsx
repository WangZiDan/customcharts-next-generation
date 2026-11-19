import { boxplotSelections } from "./chartOption.ts";
import { waterfallSteps } from './waterfall.ts';
// 一个视觉对象的完整呈现：外框、标题、取数状态，以及按类型分发到图表 / 表格 / 卡片 / 切片器。
import {
  memo,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties, ReactNode } from "react";
import {
  ArrowUp,
  ChevronDown,
  ChevronsDown,
  CircleAlert,
  Download,
  Eraser,
  Search,
  TriangleAlert,
} from "lucide-react";
import type {
  Cell,
  ResultField,
  Visual,
  VisualData,
} from "../../../shared/types.ts";
import {
  VISUAL_LABELS,
  applyDrill,
  drillLevels,
} from "../../../shared/visuals.ts";
import { Checkbox, Dropdown, cx, toast } from "../ui.tsx";
import { EChart, type ReadLegend } from "./EChart.tsx";
import { CategoryFilter } from "./CategoryFilter.tsx";
import { ActionButton } from "./ActionButton.tsx";
import { PlainText } from "./PlainText.tsx";
import { RankingCard } from "./RankingCard.tsx";
import { StatusCard } from "./StatusCard.tsx";
import { ProgressCard } from "./ProgressCard.tsx";
import { TrendKpi } from "./TrendKpi.tsx";
import { FlowCard } from "./FlowCard.tsx";
import { ColorCards } from "./ColorCards.tsx";
import { ParentChildTable } from "./ParentChildTable.tsx";
import { ActiveFilters, QueryGuide, VisualExplanation } from "./VisualHelp.tsx";
import { MatrixVisual, TableVisual } from "./Grid.tsx";
import { buildChart, type PointSel } from "./chartOption.ts";
import { isChart, resolveFormat, type VisualFormat } from "./defaults.ts";
import { dimText, formatCell, formatNumber } from "./format.ts";
import {
  autoTitle,
  findColumn,
  hasFields,
  useHost,
  useVisualData,
  type SlicerState,
} from "./host.tsx";
import { VisualIcon } from "./icons.tsx";
import type { ChartTheme } from "./theme.ts";

function useSize<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ w: 0, h: 0 });
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => {
      const { width, height } = e!.contentRect;
      setSize((s) =>
        Math.abs(s.w - width) < 1 && Math.abs(s.h - height) < 1
          ? s
          : { w: Math.round(width), h: Math.round(height) },
      );
    });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, size] as const;
}

// ------------------------------------------------------------ 卡片
function CardVisual({
  fmt,
  data,
  theme,
}: {
  fmt: VisualFormat;
  data: VisualData;
  theme: ChartTheme;
}) {
  const f = data.main.fields[0];
  if (!f) return null;
  const v = data.main.rows[0]?.[0] ?? null;
  return (
    <div
      className="card-visual"
      style={{
        textAlign: fmt.card.align as CSSProperties["textAlign"],
        alignItems:
          fmt.card.align === "center"
            ? "center"
            : fmt.card.align === "right"
              ? "flex-end"
              : "flex-start",
      }}
    >
      <div
        className="card-value"
        style={{
          fontSize: fmt.card.fontSize,
          color: fmt.card.color ?? theme.text,
        }}
        title={
          typeof v === "number"
            ? formatNumber(v, { ...f.format, unit: "none" })
            : undefined
        }
      >
        {v === null
          ? "—"
          : typeof v === "number"
            ? formatNumber(v, f.format ?? {}, true)
            : String(v)}
      </div>
      {fmt.card.labelShow && (
        <div
          className="card-label"
          style={{ fontSize: fmt.card.labelSize, color: theme.text2 }}
        >
          {f.label}
        </div>
      )}
    </div>
  );
}

function MultiCardVisual({
  fmt,
  data,
  theme,
  width,
}: {
  fmt: VisualFormat;
  data: VisualData;
  theme: ChartTheme;
  width: number;
}) {
  const fields = data.main.fields;
  const n = fields.length;
  const columns =
    fmt.multiCard.columns > 0
      ? Math.min(n, fmt.multiCard.columns)
      : Math.max(1, Math.min(n, Math.floor(width / 150) || 1));
  return (
    <div
      className="multi-card"
      style={{ gridTemplateColumns: `repeat(${columns}, minmax(0, 1fr))` }}
    >
      {fields.map((f, i) => {
        const v = data.main.rows[0]?.[i] ?? null;
        return (
          <div
            key={f.key}
            className="multi-card-item"
            style={{
              textAlign: fmt.card.align as CSSProperties["textAlign"],
              borderColor: theme.grid,
            }}
          >
            <div
              className="card-value"
              style={{
                fontSize: fmt.multiCard.fontSize,
                color: fmt.card.color ?? theme.text,
              }}
            >
              {v === null
                ? "—"
                : typeof v === "number"
                  ? formatNumber(v, f.format ?? {}, true)
                  : String(v)}
            </div>
            {fmt.card.labelShow && (
              <div
                className="card-label"
                style={{ fontSize: fmt.card.labelSize, color: theme.text2 }}
              >
                {f.label}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ------------------------------------------------------------ 切片器
interface SlicerProps {
  visual: Visual;
  fmt: VisualFormat;
  data: VisualData | null;
  theme: ChartTheme;
  search: string;
  setSearch: (s: string) => void;
}

function SlicerList({
  visual,
  fmt,
  data,
  theme,
  search,
  setSearch,
}: SlicerProps) {
  const host = useHost();
  const state = host.slicerState(visual);
  const field = data?.main.fields[0];
  const values = useMemo(
    () => (data?.main.rows ?? []).map((r) => r[0] ?? null),
    [data],
  );
  const picked = useMemo(
    () => new Set((state.values ?? []).map((v) => JSON.stringify(v))),
    [state.values],
  );
  const [draft, setDraft] = useState(search);
  useEffect(() => {
    const t = setTimeout(() => draft !== search && setSearch(draft), 280);
    return () => clearTimeout(t);
  }, [draft, search, setSearch]);

  const toggle = (v: Cell) => {
    const k = JSON.stringify(v);
    const cur = state.values ?? [];
    if (fmt.slicer.single)
      return host.setSlicerState(visual, { values: picked.has(k) ? [] : [v] });
    host.setSlicerState(visual, {
      values: picked.has(k)
        ? cur.filter((x) => JSON.stringify(x) !== k)
        : [...cur, v],
    });
  };
  const allOn =
    values.length > 0 && values.every((v) => picked.has(JSON.stringify(v)));
  const someOn = values.some((v) => picked.has(JSON.stringify(v)));
  // 搜索时列表里只有搜到的值：「全选」只动这些，之前选中但没搜到的保持不变
  const toggleAll = () => {
    const shown = new Set(values.map((v) => JSON.stringify(v)));
    const rest = (state.values ?? []).filter(
      (v) => !shown.has(JSON.stringify(v)),
    );
    host.setSlicerState(visual, {
      values: allOn ? rest : [...rest, ...values],
    });
  };
  const tiles = fmt.slicer.orientation === "horizontal";
  const label = (v: Cell) => (field ? formatCell(v, field) : dimText(v));

  return (
    <div
      className="slicer"
      style={
        {
          fontSize: fmt.table.fontSize,
          color: theme.text,
          "--s-line": theme.grid,
          "--s-wash": theme.wash,
          "--s-accent": theme.accent,
          "--s-muted": theme.muted,
        } as CSSProperties
      }
    >
      {fmt.slicer.search && (
        <div className="slicer-search">
          <Search size={13} />
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder="搜索"
          />
        </div>
      )}
      <div className={cx("slicer-items", tiles && "tiles")}>
        {fmt.slicer.selectAll &&
          !fmt.slicer.single &&
          !tiles &&
          values.length > 0 && (
            <div className="slicer-item all">
              <Checkbox
                checked={allOn}
                indeterminate={!allOn && someOn}
                onChange={toggleAll}
              >
                全选
              </Checkbox>
            </div>
          )}
        {values.map((v) => {
          const on = picked.has(JSON.stringify(v));
          return tiles ? (
            <button
              key={JSON.stringify(v)}
              type="button"
              className={cx("slicer-tile", on && "on")}
              onClick={() => toggle(v)}
            >
              {label(v)}
            </button>
          ) : (
            <div
              key={JSON.stringify(v)}
              className={cx("slicer-item", on && "on")}
            >
              <Checkbox checked={on} onChange={() => toggle(v)}>
                {label(v)}
              </Checkbox>
            </div>
          );
        })}
        {data && !values.length && (
          <div className="slicer-empty">没有可选的值</div>
        )}
        {data?.main.truncated && (
          <div className="slicer-empty">
            值太多，只列出了一部分，可以用搜索框查找
          </div>
        )}
      </div>
    </div>
  );
}

function SlicerDropdown(props: SlicerProps) {
  const host = useHost();
  const state = host.slicerState(props.visual);
  const field = props.data?.main.fields[0];
  const picked = state.values ?? [];
  const summary = !picked.length
    ? "全部"
    : picked.length <= 2
      ? picked
          .map((v) => (field ? formatCell(v, field) : dimText(v)))
          .join("、")
      : `已选 ${picked.length} 项`;
  return (
    <div className="slicer-dd">
      <Dropdown
        width={260}
        className="slicer-pop"
        trigger={({ onClick }) => (
          <button
            type="button"
            className="slicer-dropdown"
            onClick={onClick}
            style={{
              fontSize: props.fmt.table.fontSize,
              color: props.theme.text,
              borderColor: props.theme.axis,
              background: "transparent",
            }}
          >
            <span className="grow ellipsis">{summary}</span>
            <ChevronDown size={14} />
          </button>
        )}
      >
        {() => <SlicerPopBody {...props} />}
      </Dropdown>
    </div>
  );
}

function SlicerPopBody(props: SlicerProps) {
  // 关上下拉层时清掉搜索词，下次打开看到的是全部的值
  const { setSearch } = props;
  useEffect(() => () => setSearch(""), [setSearch]);
  return (
    <div style={{ height: 300, display: "flex", padding: 8 }}>
      <SlicerList
        {...props}
        theme={{
          ...props.theme,
          text: "#1b1a18",
          grid: "#e3e1db",
          wash: "#f1f0ed",
          muted: "#8b8881",
        }}
      />
    </div>
  );
}

function SlicerBetween({ visual, fmt, data, theme }: SlicerProps) {
  const host = useHost();
  const state = host.slicerState(visual);
  const item = visual.wells.axis?.[0];
  const col = item ? findColumn(host.model, item)?.column : null;
  const [min, max] = data?.main.rows[0] ?? [null, null];
  const [lo, hi] = state.range ?? [null, null];
  const isDate = col?.dataType === "date" || col?.dataType === "datetime";
  const grain = isDate ? (item?.grain ?? "raw") : "raw";
  const type = isDate
    ? grain === "month"
      ? "month"
      : grain === "year"
        ? "number"
        : grain === "quarter"
          ? "text"
          : "date"
    : col?.dataType === "number"
      ? "number"
      : "text";
  const norm = (v: Cell | undefined): string => {
    if (v === null || v === undefined) return "";
    const s = String(v);
    return type === "date" ? s.slice(0, 10) : s;
  };
  const parse = (s: string): Cell =>
    s === "" ? null : type === "number" && !isDate ? Number(s) : s;
  const set = (next: [Cell, Cell]) =>
    host.setSlicerState(visual, {
      range: next[0] === null && next[1] === null ? undefined : next,
    });
  const style: CSSProperties = {
    fontSize: fmt.table.fontSize,
    color: theme.text,
    borderColor: theme.axis,
    colorScheme: theme.mode,
  };
  // 没取到数据范围时也给日期框一个上限，年份只收 4 位数字
  const cap =
    type === "date" ? "9999-12-31" : type === "month" ? "9999-12" : undefined;
  return (
    <div
      className="slicer-between"
      style={{ color: theme.text2, fontSize: fmt.table.fontSize }}
    >
      <input
        type={type}
        style={style}
        value={norm(lo)}
        placeholder={norm(min)}
        min={norm(min)}
        max={norm(max) || cap}
        onChange={(e) => set([parse(e.target.value), hi ?? null])}
        aria-label="从"
      />
      <span>至</span>
      <input
        type={type}
        style={style}
        value={norm(hi)}
        placeholder={norm(max)}
        min={norm(min)}
        max={norm(max) || cap}
        onChange={(e) => set([lo ?? null, parse(e.target.value)])}
        aria-label="到"
      />
    </div>
  );
}

// ------------------------------------------------------------ 外框
function Placeholder({
  icon,
  children,
  tone,
}: {
  icon: ReactNode;
  children: ReactNode;
  tone?: "error";
}) {
  return (
    <div className={cx("vz-placeholder", tone)}>
      {icon}
      <div>{children}</div>
    </div>
  );
}

export const VisualView = memo(function VisualView({
  visual: source,
}: {
  visual: Visual;
}) {
  const host = useHost();
  const theme = host.theme;
  // 下钻：打开后图只按当前这一级的字段分组，点数据点进入下一级
  const levels = useMemo(
    () => drillLevels(host.model, source),
    [host.model, source.type, source.wells],
  );
  const drill = levels.length ? host.drillOf(source.id) : null;
  const level = drill ? Math.min(drill.path.length, levels.length - 1) : -1;
  const visual = useMemo(
    () => (level >= 0 ? applyDrill(host.model, source, level) : source),
    [host.model, source, level],
  );
  const fmt = useMemo(
    () => resolveFormat(visual),
    [visual.type, visual.format],
  );
  const [search, setSearch] = useState("");
  const [retry, setRetry] = useState(0);
  const { data, loading, error, errorCode } = useVisualData(
    source,
    source.type === "slicer" ? search : undefined,
    retry,
  );
  const [bodyRef, size] = useSize<HTMLDivElement>();
  const readLegend = useRef<ReadLegend>(null);
  const selected = host.selectedKeys(visual.id);
  const onPoint = (sel: PointSel, additive: boolean) => {
    // Tuple selection cannot use the host's per-field union without selecting extra cells.
    if (visual.type === "heatmap" || visual.type === "sankey") additive = false;
    const item = level >= 0 && level < levels.length - 1 ? levels[level] : null;
    const mine = item
      ? sel.filters.filter(
          (f) =>
            f.field.table === item.field?.table &&
            f.field.column === item.field?.column,
        )
      : [];
    if (drill && mine.length) {
      const v = mine[0]!;
      const label =
        v.op === "isNull" ? "（空白）" : dimText(v.values[0] ?? null);
      host.setDrill(visual.id, {
        path: [...drill.path, { label, filters: mine }],
      });
      return;
    }
    host.select(visual.id, sel, additive);
  };
  const onBlank = () => host.select(visual.id, null, false);

  const chart = useMemo(() => {
    if (!data || !isChart(visual.type) || size.w < 10 || size.h < 10)
      return null;
    return buildChart(visual, fmt, data, theme, selected, size);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [data, visual.type, visual.wells, fmt, theme, selected, size.w, size.h]);

  const reportSeries = host.reportSeries;
  useEffect(() => {
    reportSeries?.(visual.id, chart?.series ?? []);
  }, [chart, reportSeries, visual.id]);

  const [exporting, setExporting] = useState(false);
  const exportExcel = async () => {
    if (!data || exporting) return;
    setExporting(true);
    try {
      const { exportGrid } = await import("../export/excel.ts");
      await exportGrid(host, visual, data, bodyRef.current);
    } catch (e: any) {
      toast(`导出失败：${e?.message ?? e}`, "error");
    } finally {
      setExporting(false);
    }
  };

  if (visual.type === "actionButton") return <ActionButton visual={visual} />;

  if (visual.type === "flowCard")
    return (
      <div className="flow-with-help" data-export-state={loading ? "loading" : error ? "error" : "ready"}>
        {error ? (
          <QueryGuide
            visual={visual}
            error={error}
            code={errorCode}
            retry={() => setRetry((n) => n + 1)}
          />
        ) : (
          <FlowCard
            visual={visual}
            fmt={fmt}
            data={data}
            error={error}
            theme={theme}
          />
        )}
        <div className="flow-help">
          <VisualExplanation visual={visual} />
        </div>
      </div>
    );

  const title = fmt.title.show
    ? fmt.title.text || autoTitle(host.model, visual)
    : "";
  const slicerState: SlicerState =
    visual.type === "slicer" ? host.slicerState(visual) : {};
  const slicerActive = !!(slicerState.values?.length || slicerState.range);
  const canExcel =
    host.canExport &&
    (visual.type === "table" || visual.type === "matrix") &&
    !!data &&
    hasFields(visual);

  const frame: CSSProperties = {
    background: fmt.background.show
      ? (fmt.background.color ?? theme.surface)
      : "transparent",
    border: fmt.border.show
      ? `${fmt.border.width}px solid ${fmt.border.color ?? theme.border}`
      : "none",
    borderRadius: fmt.border.radius,
    boxShadow: fmt.shadow
      ? theme.mode === "dark"
        ? "0 4px 18px rgba(0,0,0,.5)"
        : "0 2px 10px rgba(20,18,14,.09), 0 1px 2px rgba(20,18,14,.06)"
      : "none",
    padding: fmt.padding,
    color: theme.text,
  };

  let body: ReactNode;
  if (visual.type === "colorCards") {
    body = error ? (
      <QueryGuide
        visual={visual}
        error={error}
        code={errorCode}
        retry={() => setRetry((n) => n + 1)}
      />
    ) : (
      <ColorCards
        visual={visual}
        data={data}
        onUpdated={() => setRetry((n) => n + 1)}
      />
    );
  } else if (visual.type === "text") {
    body = <PlainText text={fmt.text} color={theme.text} muted={theme.muted} editable={host.editable} />;
  } else if (visual.type === "parentChildTable") {
    body = error ? (
      <QueryGuide visual={visual} error={error} code={errorCode} retry={() => setRetry((n) => n + 1)} />
    ) : (
      <ParentChildTable visual={visual} data={data} loading={loading} fmt={fmt} theme={theme} />
    );
  } else if (!hasFields(visual)) {
    body = host.editable ? (
      <Placeholder icon={<VisualIcon type={visual.type} size={34} />}>
        <b>{VISUAL_LABELS[visual.type]}</b>
        <span>从右侧「数据」里把字段拖进来，或勾选字段</span>
      </Placeholder>
    ) : null;
  } else if (error) {
    body = (
      <Placeholder icon={<CircleAlert size={22} />} tone="error">
        <QueryGuide
          visual={visual}
          error={error}
          code={errorCode}
          retry={() => setRetry((n) => n + 1)}
        />
      </Placeholder>
    );
  } else if (!data) {
    body = <div className="vz-skeleton" style={{ background: theme.wash }} />;
  } else if (visual.type === "statusCard") {
    body = <StatusCard data={data} fmt={fmt} theme={theme} />;
  } else if (!data.main.rows.length && visual.type !== "slicer" &&
    !(visual.type === "table" && data.main.fields.length > 0)) {
    body = (
      <div className="no-data-guide" data-nodrag>
        <b>当前条件下没有数据</b>
        <ActiveFilters visual={visual} />
        <span>试着清除筛选或调整日期范围。</span>
      </div>
    );
  } else if (isChart(visual.type)) {
    body = chart?.option ? (
      <EChart
        key={visual.type}
        readLegendRef={chart.categoryPoints ? readLegend : undefined}
        option={chart.option}
        dpr={host.chartDpr ?? (window.devicePixelRatio || 1) * host.scale}
        onPoint={onPoint}
        onBlank={onBlank}
      />
    ) : (
      <Placeholder icon={<VisualIcon type={visual.type} size={30} />}>
        <span>{chart?.hint ?? ""}</span>
      </Placeholder>
    );
  } else if (visual.type === "table") {
    body = (
      <TableVisual
        visual={visual}
        fmt={fmt}
        data={data}
        theme={theme}
        selected={selected}
        onPoint={onPoint}
        onBlank={onBlank}
        onSort={host.setSort ? (id) => host.setSort!(visual, id) : undefined}
      />
    );
  } else if (visual.type === "matrix") {
    body = (
      <MatrixVisual
        visual={visual}
        fmt={fmt}
        data={data}
        theme={theme}
        selected={selected}
        onPoint={onPoint}
        onBlank={onBlank}
      />
    );
  } else if (visual.type === "rankingCard") {
    body = <RankingCard fmt={fmt} data={data} theme={theme} selected={selected} onPoint={host.editable ? undefined : onPoint} />;
  } else if (visual.type === "progressCard") {
    body = <ProgressCard fmt={fmt} data={data} theme={theme} />;
  } else if (visual.type === "trendKpi") {
    body = <TrendKpi fmt={fmt} data={data} theme={theme} />;
  } else if (visual.type === "card") {
    body = <CardVisual fmt={fmt} data={data} theme={theme} />;
  } else if (visual.type === "multiCard") {
    body = (
      <MultiCardVisual fmt={fmt} data={data} theme={theme} width={size.w} />
    );
  } else if (visual.type === "slicer") {
    const p: SlicerProps = { visual, fmt, data, theme, search, setSearch };
    body =
      fmt.slicer.style === "between" ? (
        <SlicerBetween {...p} />
      ) : fmt.slicer.style === "dropdown" ? (
        <SlicerDropdown {...p} />
      ) : (
        <SlicerList {...p} />
      );
  }

  const warnings = data?.warnings ?? [];
  const waterfallState = visual.type === "waterfall" && data ? waterfallSteps(data.main.rows.map(row => row[data.main.fields.findIndex(field => field.role === "measure")]), data.main.truncated) : null;
  const radarIncomplete = visual.type === "radar" && data ? data.main.rows.filter(row => data.main.fields.some((field, index) => field.role === "measure" && (typeof row[index] !== "number" || !Number.isFinite(row[index])))).length : 0;
  return (
    <div className="vz" style={frame} data-export-state={loading ? "loading" : error ? "error" : "ready"}>
      {(title ||
        slicerActive ||
        visual.description ||
        (visual.type !== "text" && hasFields(visual))) && (
        <div
          className={cx(
            "vz-title",
            !title &&
              (visual.type === "card" || visual.type === "multiCard") &&
              "vz-title-overlay",
          )}
          style={{
            fontSize: fmt.title.fontSize,
            color: fmt.title.color ?? theme.text,
            fontWeight: fmt.title.bold ? 650 : 400,
            justifyContent:
              fmt.title.align === "center"
                ? "center"
                : fmt.title.align === "right"
                  ? "flex-end"
                  : "flex-start",
          }}
        >
          <span className="ellipsis" title={title}>
            {title}
          </span>
          {host.mode === "published" && !host.editable && !host.chartDpr &&
            !error && chart?.categoryPoints && (
              <CategoryFilter title={title || autoTitle(host.model, visual)} points={chart.categoryPoints}
                busy={loading} readLegend={readLegend} selected={selected} onPoint={onPoint} onClear={onBlank} />
            )}
          <VisualExplanation visual={visual} />
          {slicerActive && (
            <button
              type="button"
              className="vz-clear"
              title="清除选择"
              style={{ color: theme.muted }}
              onClick={() => host.setSlicerState(visual, {})}
            >
              <Eraser size={13} />
            </button>
          )}
        </div>
      )}
      <div className="vz-body" ref={bodyRef}>
        {body}
      </div>
      {visual.type === "boxplot" && data && boxplotSelections(data).length > 0 && <div role="group" aria-label="箱线图分组选择" style={{display:"flex",flexWrap:"wrap",gap:5,maxHeight:76,overflowY:"auto",flexShrink:0,paddingTop:4}}>
        {boxplotSelections(data).map(({label,n,sel})=><button key={sel.key} type="button" disabled={host.editable} aria-label={`选择分组 ${label}，有效样本 ${n}`} aria-pressed={selected?.has(sel.key)??false}
          onClick={event=>{event.stopPropagation();onPoint(sel,event.ctrlKey||event.metaKey);}}
          style={{minHeight:32,padding:"4px 8px",border:`1px solid ${selected?.has(sel.key)?theme.accent:theme.border}`,borderRadius:5,background:theme.surface,color:theme.text,fontSize:12,cursor:host.editable?"default":"pointer"}}>{label} · n={n}</button>)}
      </div>}
      {visual.type === "card" && host.mode === "published" && !host.editable && !host.readOnlyPreview && !error && data?.navigationFilterSkipped === true && (
        <div role="status" style={{flexShrink:0, fontSize:12, lineHeight:1.4, color:theme.text2}}>
          部分跳转筛选未应用于此指标；此数值未完全按所选记录筛选。
        </div>
      )}
      {visual.type === "boxplot" && data && <div role="status" style={{flexShrink:0,fontSize:11,color:theme.text2}}>原始样本精确频数 · R7分位数 · 1.5×IQR须线 · 异常仅计数、不绘制原始样本 · {data.main.rows.filter(r=>r[6]===0).length} 组无有效样本{data.warnings.length ? " · "+data.warnings.join("；") : ""}</div>}
      {visual.type === "sankey" && data && <div role="status" style={{flexShrink:0,fontSize:11,color:theme.text2}}>两阶段 · 仅正数权重 · 缺失类别/非正或缺失权重不绘制（不补零）{data.main.truncated ? " · 仅前100组，不是完整流量" : ""} · 已略去 {data.main.rows.filter(r => r[0] == null || r[1] == null || typeof r[2] !== "number" || !Number.isFinite(r[2]) || r[2] <= 0).length} 组</div>}
      {visual.type === "waterfall" && data && <div role="status" style={{ flexShrink: 0, fontSize: 11, color: theme.text2, paddingTop: 3 }}>
        从0累计 · 类别升序{waterfallState?.stopped ? " · 当前结果存在缺失/溢出：已停止累计，无完整总计" : ""}{data.main.truncated ? " · 仅前100类，不显示完整总计" : ""} · 缺失/溢出后停止累计，不补零
      </div>}
      {visual.type === "radar" && data && <div role="status" style={{ flexShrink: 0, fontSize: 11, color: theme.text2, paddingTop: 3 }}>
        各轴独立范围，勿比较面积{radarIncomplete > 0 ? ` · ${radarIncomplete} 类指标缺失，未绘制（不补零）` : ""}{data.main.truncated ? " · 仅前12类（按类别顺序）" : ""}
      </div>}
      {(levels.length > 0 || canExcel) && hasFields(visual) && (
        <div
          className={cx("vz-tools", drill && "on")}
          data-nodrag
          style={{
            background: fmt.background.show
              ? (fmt.background.color ?? theme.surface)
              : theme.page,
            color: theme.text2,
          }}
        >
          {drill && drill.path.length > 0 && (
            <>
              <span
                className="vz-crumb ellipsis"
                title={drill.path.map((p) => p.label).join(" › ")}
              >
                {drill.path.map((p) => p.label).join(" › ")}
              </span>
              <button
                type="button"
                title="返回上一级"
                aria-label="返回上一级"
                onClick={() =>
                  host.setDrill(visual.id, { path: drill.path.slice(0, -1) })
                }
              >
                <ArrowUp size={14} />
              </button>
            </>
          )}
          {levels.length > 0 && (
            <button
              type="button"
              className={cx(drill && "active")}
              style={drill ? { color: theme.accent } : undefined}
              title={
                drill
                  ? "关闭下钻（现在点数据点会进入下一级）"
                  : "打开下钻：点数据点进入下一级"
              }
              aria-label="下钻"
              aria-pressed={!!drill}
              onClick={() =>
                host.setDrill(visual.id, drill ? null : { path: [] })
              }
            >
              <ChevronsDown size={14} />
            </button>
          )}
          {canExcel && (
            <button
              type="button"
              title="导出 Excel"
              aria-label="导出 Excel"
              disabled={exporting}
              onClick={() => void exportExcel()}
            >
              <Download size={14} />
            </button>
          )}
        </div>
      )}
      {loading && (
        <div className="vz-loading" style={{ background: theme.accent }} />
      )}
      {warnings.length > 0 && host.editable && (
        <div className="vz-warn" title={warnings.join("\n")}>
          <TriangleAlert size={13} />
        </div>
      )}
    </div>
  );
});
