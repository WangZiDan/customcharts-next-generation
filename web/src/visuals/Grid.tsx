import "../styles/table-sort.css";
import { ScrollableGrid } from "./ScrollableGrid.tsx";
// 表格和矩阵（透视表）。都是普通的 HTML 表格，样式由格式设置控制。
import { useMemo, useState } from "react";
import type { CSSProperties } from "react";
import { ArrowDown, ArrowUp, ChevronDown, ChevronRight } from "lucide-react";
import type {
  Cell,
  ResultField,
  Visual,
  VisualData,
} from "../../../shared/types.ts";
import { dimFilter, type PointSel } from "./chartOption.ts";
import type { VisualFormat } from "./defaults.ts";
import { dimText, formatCell } from "./format.ts";
import { inkOn, mix, rgba, type ChartTheme } from "./theme.ts";
import { useHost } from "./host.tsx";
import { ActiveFilters } from "./VisualHelp.tsx";
import { resolveRowDrillthrough } from "../../../shared/drillthrough.ts";
import { toast } from "../ui.tsx";

interface GridProps {
  visual: Visual;
  fmt: VisualFormat;
  data: VisualData;
  theme: ChartTheme;
  selected: Set<string> | null;
  onPoint: (sel: PointSel, additive: boolean) => void;
  onBlank: () => void;
  onSort?: (itemId: string) => void;
}

const isNum = (v: Cell | undefined): v is number =>
  typeof v === "number" && Number.isFinite(v);

function compare(a: Cell | undefined, b: Cell | undefined): number {
  const x = a ?? null;
  const y = b ?? null;
  if (x === y) return 0;
  if (x === null) return 1;
  if (y === null) return -1;
  if (typeof x === "number" && typeof y === "number") return x - y;
  return String(x).localeCompare(String(y), "zh-Hans-CN", { numeric: true });
}

export function gridVars(fmt: VisualFormat, theme: ChartTheme): CSSProperties {
  const t = fmt.table;
  return {
    "--g-fs": `${t.fontSize}px`,
    "--g-rh": `${t.rowHeight}px`,
    "--g-text": theme.text,
    "--g-muted": theme.text2,
    "--g-line": theme.grid,
    "--g-surface": fmt.background.show
      ? (fmt.background.color ?? theme.surface)
      : theme.page,
    "--g-head-bg": t.headerBg ?? theme.wash,
    "--g-head-color": t.headerColor ?? theme.text2,
    "--g-head-weight": t.headerBold ? 600 : 400,
    "--g-zebra": t.zebra ? theme.wash : "transparent",
    "--g-hline": t.hLines ? "1px" : "0px",
    "--g-vline": t.vLines ? "1px" : "0px",
    "--g-hover": rgba(theme.accent, 0.07),
    "--g-select": rgba(theme.accent, 0.16),
    "--g-wrap": t.wrap ? "normal" : "nowrap",
  } as CSSProperties;
}

/** 条件格式：色阶或数据条 */
function condStyle(
  rule: { type: string; color?: string } | undefined,
  v: Cell | undefined,
  range: [number, number] | undefined,
  theme: ChartTheme,
  surface: string,
): CSSProperties | undefined {
  if (!rule || rule.type === "none" || !isNum(v) || !range) return undefined;
  const color = rule.color ?? theme.accent;
  const [min, max] = range;
  if (rule.type === "bar") {
    const top = Math.max(Math.abs(min), Math.abs(max)) || 1;
    const pct = Math.max(0, Math.min(100, (Math.abs(v) / top) * 100));
    return {
      backgroundImage: `linear-gradient(to right, ${rgba(color, 0.32)} ${pct}%, transparent ${pct}%)`,
      backgroundRepeat: "no-repeat",
      backgroundPosition: "0 4px",
      backgroundSize: "100% calc(100% - 8px)",
    };
  }
  const t = max > min ? (v - min) / (max - min) : 0.5;
  const bg = mix(surface, color, 0.1 + t * 0.78);
  return { background: bg, color: inkOn(bg) };
}

// ------------------------------------------------------------ 表格
export function TableVisual({
  visual,
  fmt,
  data,
  theme,
  selected,
  onPoint,
  onBlank,
  onSort,
}: GridProps) {
  const host = useHost();
  const fields = data.main.fields;
  const [localSort, setLocalSort] = useState<{
    itemId: string;
    dir: "asc" | "desc";
  } | null>(null);
  const surface = fmt.background.show
    ? (fmt.background.color ?? theme.surface)
    : theme.page;

  // 列的顺序跟字段井里的顺序走
  const order = useMemo(() => {
    const ids = (visual.wells.columns ?? []).map((i) => i.id);
    const idx = fields.map((_f, i) => i);
    idx.sort(
      (a, b) => ids.indexOf(fields[a]!.itemId) - ids.indexOf(fields[b]!.itemId),
    );
    return idx;
  }, [fields, visual.wells.columns]);
  const dimIdx = useMemo(
    () => fields.flatMap((f, i) => (f.role === "dim" ? [i] : [])),
    [fields],
  );

  const sort = onSort ? visual.sort : localSort;
  const rows = useMemo(() => {
    if (onSort || !localSort) return data.main.rows;
    const i = fields.findIndex((f) => f.itemId === localSort.itemId);
    if (i < 0) return data.main.rows;
    return [...data.main.rows].sort((a, b) => {
      if ((a[i] ?? null) === null) return 1;
      if ((b[i] ?? null) === null) return -1;
      const c = compare(a[i], b[i]);
      return localSort.dir === "desc" ? -c : c;
    });
  }, [data.main.rows, fields, localSort, onSort]);

  const ranges = useMemo(() => {
    const out: Record<number, [number, number]> = {};
    fields.forEach((f, i) => {
      if (
        f.role !== "measure" ||
        !fmt.table.cond[f.itemId] ||
        fmt.table.cond[f.itemId]!.type === "none"
      )
        return;
      let min = Infinity;
      let max = -Infinity;
      for (const r of data.main.rows) {
        const v = r[i];
        if (isNum(v)) {
          min = Math.min(min, v);
          max = Math.max(max, v);
        }
      }
      if (min <= max) out[i] = [min, max];
    });
    return out;
  }, [fields, data.main.rows, fmt.table.cond]);

  const clickHeader = (f: ResultField) => {
    if (onSort) return onSort(f.itemId);
    setLocalSort((s) =>
      s?.itemId === f.itemId
        ? s.dir === "asc"
          ? { itemId: f.itemId, dir: "desc" }
          : null
        : { itemId: f.itemId, dir: f.role === "measure" ? "desc" : "asc" },
    );
  };
  const rowSel = (r: Cell[]): PointSel | null =>
    dimIdx.length
      ? {
          key: JSON.stringify(dimIdx.map((i) => r[i] ?? null)),
          filters: dimIdx.map((i) => dimFilter(fields[i]!, r[i] ?? null)),
        }
      : null;
  const showTotals = fmt.table.totals && !!data.totals && dimIdx.length > 0;
  const numeric = (f: ResultField) =>
    f.role === "measure" || f.dataType === "number";
  const dimCount = dimIdx.length;

  return (
    <ScrollableGrid label={`${fmt.title.text || "数据表"}，可滚动数据区域`}
      className="grid-wrap"
      style={gridVars(fmt, theme)}
      onClick={(e) => e.target === e.currentTarget && onBlank()}
    >
      <table className="grid-table">
        <thead>
          <tr>
            {order.map((i) => {
              const f = fields[i]!;
              return (
                <th
                  key={f.key}
                  className={`grid-sort-header ${numeric(f) ? "num" : ""}`}
                  scope="col"
                  aria-sort={sort?.itemId === f.itemId ? sort.dir === "asc" ? "ascending" : "descending" : undefined}
                >
                  <button type="button" className="grid-sort-button" onClick={() => clickHeader(f)} aria-label={`${f.label}，排序`} title="点击或按 Enter / 空格排序">
                  <span className="th-inner">
                    <span className="th-text">{f.label}</span>
                    {sort?.itemId === f.itemId &&
                      (sort.dir === "asc" ? (
                        <ArrowUp size={11} aria-hidden="true" />
                      ) : (
                        <ArrowDown size={11} aria-hidden="true" />
                      ))}
                  </span>
                  </button>
                </th>
              );
            })}
          </tr>
        </thead>
        <tbody>
          {!rows.length && (
            <tr><td colSpan={Math.max(1, order.length)} className="grid-empty">
              <b>当前条件下没有数据</b>
              <ActiveFilters visual={visual} />
              <span>试着清除筛选或调整日期范围。</span>
            </td></tr>
          )}
          {rows.map((r, ri) => {
            const sel = rowSel(r);
            const on = !!sel && !!selected?.has(sel.key);
            const dimmed = !!selected?.size && !on;
            return (
              <tr
                key={ri}
                className={`${on ? "selected" : ""} ${dimmed ? "dimmed" : ""}`}
                onClick={(e) => {
                  if (visual.rowLink?.pageId && (!host.editable || e.ctrlKey)) {
                    const navigation = resolveRowDrillthrough(visual, host.model, fields, r);
                    if (!navigation.ok) {
                      toast(navigation.error, "error");
                      return;
                    }
                    host.gotoPage?.(visual.rowLink.pageId, navigation.filters);
                  } else if (sel) onPoint(sel, e.ctrlKey || e.metaKey);
                }}
              >
                {order.map((i) => {
                  const f = fields[i]!;
                  return (
                    <td
                      key={f.key}
                      className={numeric(f) ? "num" : ""}
                      style={condStyle(
                        fmt.table.cond[f.itemId],
                        r[i],
                        ranges[i],
                        theme,
                        surface,
                      )}
                    >
                      {formatCell(r[i] ?? null, f)}
                    </td>
                  );
                })}
              </tr>
            );
          })}
        </tbody>
        {showTotals && (
          <tfoot>
            <tr>
              {order.map((i, pos) => {
                const f = fields[i]!;
                const mi = i - dimCount;
                return (
                  <td key={f.key} className={numeric(f) ? "num" : ""}>
                    {f.role === "measure"
                      ? formatCell(data.totals![mi] ?? null, f)
                      : pos === 0
                        ? "合计"
                        : ""}
                  </td>
                );
              })}
            </tr>
          </tfoot>
        )}
      </table>
      {data.main.truncated && (
        <div className="grid-note">行数较多，只显示了前 {rows.length} 行</div>
      )}
    </ScrollableGrid>
  );
}

// ------------------------------------------------------------ 矩阵
interface RNode {
  prefix: Cell[];
  children: RNode[];
}
interface Col {
  tuple: Cell[];
  kind: "leaf" | "sub" | "total";
}

const MAX_COLS = 80;
const MAX_ROWS = 1500;

export function MatrixVisual({
  visual,
  fmt,
  data,
  theme,
  selected,
  onPoint,
  onBlank,
}: GridProps) {
  const mx = data.matrix;
  const r = mx?.rowDims ?? 0;
  const c = mx?.colDims ?? 0;
  const fields = data.main.fields;
  const rowF = fields.slice(0, r);
  const colF = fields.slice(r, r + c);
  const mF = fields.slice(r + c);
  const M = mF.length;
  const surface = fmt.background.show
    ? (fmt.background.color ?? theme.surface)
    : theme.page;
  const [collapsed, setCollapsed] = useState<Set<string> | null>(null);
  const [sort, setSort] = useState<{
    col: number;
    m: number;
    dir: "asc" | "desc";
  } | null>(null);
  void visual;

  const lookup = useMemo(() => {
    const m = new Map<string, Map<string, Cell[]>>();
    for (const s of mx?.sets ?? []) {
      const n = s.rowLevel + s.colLevel;
      const inner = new Map<string, Cell[]>();
      for (const row of s.rows)
        inner.set(JSON.stringify(row.slice(0, n)), row.slice(n));
      m.set(`${s.rowLevel}|${s.colLevel}`, inner);
    }
    return m;
  }, [mx]);
  const val = (rowPrefix: Cell[], colPrefix: Cell[]) =>
    lookup
      .get(`${rowPrefix.length}|${colPrefix.length}`)
      ?.get(JSON.stringify([...rowPrefix, ...colPrefix]));

  const { cols, colsTruncated } = useMemo(() => {
    const out: Col[] = [];
    let truncated = false;
    if (c === 0) out.push({ tuple: [], kind: "leaf" });
    else {
      let tuples = (
        mx?.sets.find((s) => s.rowLevel === 0 && s.colLevel === c)?.rows ?? []
      ).map((row) => row.slice(0, c));
      if (tuples.length > MAX_COLS) {
        tuples = tuples.slice(0, MAX_COLS);
        truncated = true;
      }
      tuples.forEach((t, i) => {
        out.push({ tuple: t, kind: "leaf" });
        const next = tuples[i + 1];
        if (
          c === 2 &&
          fmt.matrix.colSubtotals &&
          (!next || JSON.stringify(next[0]) !== JSON.stringify(t[0]))
        )
          out.push({ tuple: [t[0] ?? null], kind: "sub" });
      });
      if (fmt.matrix.colTotal) out.push({ tuple: [], kind: "total" });
    }
    return { cols: out, colsTruncated: truncated };
  }, [mx, c, fmt.matrix.colSubtotals, fmt.matrix.colTotal]);

  const tree = useMemo(() => {
    const root: RNode = { prefix: [], children: [] };
    if (r === 0) return root;
    const index = new Map<string, RNode>([["[]", root]]);
    for (const row of mx?.sets.find((s) => s.rowLevel === r && s.colLevel === 0)
      ?.rows ?? []) {
      for (let l = 1; l <= r; l++) {
        const prefix = row.slice(0, l);
        const key = JSON.stringify(prefix);
        if (index.has(key)) continue;
        const node: RNode = { prefix, children: [] };
        index.get(JSON.stringify(prefix.slice(0, l - 1)))!.children.push(node);
        index.set(key, node);
      }
    }
    return root;
  }, [mx, r]);

  const leafCount =
    mx?.sets.find((s) => s.rowLevel === r && s.colLevel === 0)?.rows.length ??
    0;
  // 行很多时默认先折叠到第一层
  const closed = useMemo(
    () =>
      collapsed ??
      new Set(
        r > 1 && leafCount > 300
          ? tree.children.map((n) => JSON.stringify(n.prefix))
          : [],
      ),
    [collapsed, tree, r, leafCount],
  );

  const visible = useMemo(() => {
    const out: RNode[] = [];
    const walk = (node: RNode) => {
      let kids = node.children;
      if (sort) {
        const col = cols[sort.col];
        if (col) {
          kids = [...kids].sort((a, b) => {
            const x = val(a.prefix, col.tuple)?.[sort.m] ?? null;
            const y = val(b.prefix, col.tuple)?.[sort.m] ?? null;
            if (x === null && y === null) return 0;
            if (x === null) return 1;
            if (y === null) return -1;
            const d = compare(x, y);
            return sort.dir === "desc" ? -d : d;
          });
        }
      }
      for (const k of kids) {
        out.push(k);
        if (k.children.length && !closed.has(JSON.stringify(k.prefix))) walk(k);
      }
    };
    walk(tree);
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, closed, sort, cols, lookup]);

  const ranges = useMemo(() => {
    const out: Record<number, [number, number]> = {};
    const detail = mx?.sets.find((s) => s.rowLevel === r && s.colLevel === c);
    mF.forEach((f, k) => {
      const rule = fmt.table.cond[f.itemId];
      if (!rule || rule.type === "none" || !detail) return;
      let min = Infinity;
      let max = -Infinity;
      for (const row of detail.rows) {
        const v = row[r + c + k];
        if (isNum(v)) {
          min = Math.min(min, v);
          max = Math.max(max, v);
        }
      }
      if (min <= max) out[k] = [min, max];
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mx, fmt.table.cond]);

  if (!mx) return null;

  const span = Math.max(1, M);
  const measureRow = M > 1 || c === 0;
  const headRows = c + (measureRow ? 1 : 0);
  const toggle = (key: string) => {
    const next = new Set(closed);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    setCollapsed(next);
  };
  const clickSort = (col: number, m: number) =>
    setSort((s) =>
      s && s.col === col && s.m === m
        ? s.dir === "desc"
          ? { col, m, dir: "asc" }
          : null
        : { col, m, dir: "desc" },
    );
  const sortIcon = (col: number, m: number) =>
    sort && sort.col === col && sort.m === m ? (
      sort.dir === "asc" ? (
        <ArrowUp size={11} />
      ) : (
        <ArrowDown size={11} />
      )
    ) : null;

  const rowSel = (prefix: Cell[]): PointSel => ({
    key: JSON.stringify(["r", ...prefix]),
    filters: prefix.map((v, i) => dimFilter(rowF[i]!, v)),
  });
  const cellSel = (prefix: Cell[], col: Col): PointSel => ({
    key: JSON.stringify(["c", prefix, col.tuple]),
    filters: [
      ...prefix.map((v, i) => dimFilter(rowF[i]!, v)),
      ...col.tuple.map((v, i) => dimFilter(colF[i]!, v)),
    ],
  });

  // 表头：每一层把相邻且前缀相同的列合并
  const headCells = (level: number) => {
    const cells: {
      key: string;
      text: string;
      span: number;
      col: number;
      kind: Col["kind"];
    }[] = [];
    cols.forEach((col, j) => {
      let key: string;
      let text: string;
      if (col.kind === "total") {
        key = "total";
        text = level === 0 ? "总计" : "";
      } else if (col.kind === "sub" && level > 0) {
        key = `sub:${JSON.stringify(col.tuple)}`;
        text = "小计";
      } else {
        key = JSON.stringify(col.tuple.slice(0, level + 1));
        text = dimText(col.tuple[level] ?? null);
      }
      const last = cells[cells.length - 1];
      if (last && last.key === key) last.span += span;
      else cells.push({ key, text, span, col: j, kind: col.kind });
    });
    return cells;
  };

  const shown = visible.slice(0, MAX_ROWS);
  const renderValues = (prefix: Cell[], isLeaf: boolean, blank: boolean) =>
    cols.flatMap((col, j) => {
      const vals = blank ? undefined : val(prefix, col.tuple);
      const sel = cellSel(prefix, col);
      const on = !!selected?.has(sel.key);
      return (M ? mF : [null]).map((f, k) => (
        <td
          key={`${j}:${k}`}
          className={`num ${col.kind !== "leaf" ? "sub" : ""} ${on ? "cell-on" : ""}`}
          data-v={
            typeof vals?.[k] === "number" ? (vals[k] as number) : undefined
          }
          style={
            f && isLeaf && col.kind === "leaf"
              ? condStyle(
                  fmt.table.cond[f.itemId],
                  vals?.[k],
                  ranges[k],
                  theme,
                  surface,
                )
              : undefined
          }
          onClick={(e) => {
            e.stopPropagation();
            if (sel.filters.length) onPoint(sel, e.ctrlKey || e.metaKey);
          }}
        >
          {f ? formatCell(vals?.[k] ?? null, f) : ""}
        </td>
      ));
    });

  return (
    <ScrollableGrid label={`${fmt.title.text || "数据表"}，可滚动数据区域`}
      className="grid-wrap"
      style={gridVars(fmt, theme)}
      onClick={(e) => e.target === e.currentTarget && onBlank()}
    >
      <table className="grid-table matrix">
        <thead>
          {Array.from({ length: headRows }, (_x, level) => (
            <tr
              key={level}
              style={
                { "--g-top": `calc(var(--g-rh) * ${level})` } as CSSProperties
              }
            >
              {level === 0 && (
                <th className="corner" rowSpan={headRows}>
                  {rowF.map((f) => f.label).join(" / ")}
                </th>
              )}
              {level < c
                ? headCells(level).map((h) => {
                    const lastLevel = level === c - 1 && !measureRow;
                    return (
                      <th
                        key={h.key + h.col}
                        colSpan={h.span}
                        className={`col-head ${h.kind !== "leaf" ? "sub" : ""}`}
                        onClick={
                          lastLevel ? () => clickSort(h.col, 0) : undefined
                        }
                      >
                        <span className="th-inner">
                          <span className="th-text">{h.text}</span>
                          {lastLevel && sortIcon(h.col, 0)}
                        </span>
                      </th>
                    );
                  })
                : cols.flatMap((col, j) =>
                    mF.map((f, k) => (
                      <th
                        key={`${j}:${k}`}
                        className={`num ${col.kind !== "leaf" ? "sub" : ""}`}
                        onClick={() => clickSort(j, k)}
                        title="点击排序"
                      >
                        <span className="th-inner">
                          <span className="th-text">{f.label}</span>
                          {sortIcon(j, k)}
                        </span>
                      </th>
                    )),
                  )}
            </tr>
          ))}
        </thead>
        <tbody>
          {r === 0 ? (
            <tr>
              <th className="row-head">值</th>
              {renderValues([], true, false)}
            </tr>
          ) : (
            shown.map((node) => {
              const key = JSON.stringify(node.prefix);
              const level = node.prefix.length;
              const group = node.children.length > 0;
              const sel = rowSel(node.prefix);
              const on = !!selected?.has(sel.key);
              return (
                <tr
                  key={key}
                  className={`${group ? "group" : ""} ${on ? "selected" : ""} ${selected?.size && !on ? "dimmed" : ""}`}
                >
                  <th
                    className="row-head"
                    style={{ paddingLeft: 8 + (level - 1) * 16 }}
                    onClick={(e) => onPoint(sel, e.ctrlKey || e.metaKey)}
                  >
                    <span className="row-head-inner">
                      {r > 1 &&
                        (group ? (
                          <button
                            type="button"
                            className="expander"
                            aria-label={closed.has(key) ? "展开" : "折叠"}
                            onClick={(e) => {
                              e.stopPropagation();
                              toggle(key);
                            }}
                          >
                            {closed.has(key) ? (
                              <ChevronRight size={13} />
                            ) : (
                              <ChevronDown size={13} />
                            )}
                          </button>
                        ) : (
                          <span className="expander-gap" />
                        ))}
                      <span className="th-text">
                        {dimText(node.prefix[level - 1] ?? null)}
                      </span>
                    </span>
                  </th>
                  {renderValues(
                    node.prefix,
                    !group,
                    group && !fmt.matrix.rowSubtotals,
                  )}
                </tr>
              );
            })
          )}
        </tbody>
        {r > 0 && fmt.matrix.rowTotal && (
          <tfoot>
            <tr>
              <th className="row-head">总计</th>
              {renderValues([], false, false)}
            </tr>
          </tfoot>
        )}
      </table>
      {(data.main.truncated || colsTruncated || visible.length > MAX_ROWS) && (
        <div className="grid-note">
          数据较多，只显示了一部分；可以加筛选或减少行列字段
        </div>
      )}
    </ScrollableGrid>
  );
}
