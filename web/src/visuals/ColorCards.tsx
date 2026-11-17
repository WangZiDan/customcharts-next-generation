import {
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type {
  Cell,
  FilterDef,
  ResultField,
  Visual,
  VisualData,
} from "../../../shared/types.ts";
import {
  blockVisible,
  templateOf,
  type CardBlock,
  type CardTemplate,
} from "../../../shared/card-template.ts";
import { lch, validateSpectrum } from "../../../shared/textile.ts";
import { LabMetrics, SpectralPlot } from "../textile/ColorCard.tsx";
import { useHost } from "./host.tsx";
import { inkOn } from "./theme.ts";
import { formatCell } from "./format.ts";
import { download } from "../export/download.ts";
import { toast } from "../ui.tsx";
import "../styles/card-designer.css";

const json = (v: Cell): unknown => {
  if (typeof v !== "string") return null;
  try {
    return JSON.parse(v);
  } catch {
    return null;
  }
};
const numeric = (v: Cell) =>
  v !== null && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
export function CardBlockContent({
  block,
  value,
  rows,
  field,
  onLink,
  preview = false,
}: {
  block: CardBlock;
  value(id: string): Cell;
  rows: Cell[][];
  field(id: string): ResultField | undefined;
  onLink?(b: CardBlock): void;
  preview?: boolean;
}) {
  const get = (key: string) => value(block.bindings[key] ?? "");
  const label = (key: string) => {
    const id = block.bindings[key] ?? "",
      v = value(id),
      f = field(id);
    return f ? formatCell(v, f) : v == null ? "—" : String(v);
  };
  if (block.kind === "text" || block.kind === "field")
    return (
      <div className="template-field">
        <span>
          {block.showLabel && block.kind === "field" ? block.title : ""}
        </span>
        <b>
          {block.bindings.value
            ? label("value")
            : block.text || (preview ? "绑定字段" : "—")}
        </b>
      </div>
    );
  if (block.kind === "swatch") {
    const raw = get("color"),
      rgb = ["r", "g", "b"].map((k) => numeric(get(k)));
    const color =
      typeof raw === "string" && /^#[0-9a-f]{6}$/i.test(raw)
        ? raw
        : rgb.every((n) => n !== null && n >= 0 && n <= 255)
          ? "#" +
            rgb
              .map((n) => Math.round(n!).toString(16).padStart(2, "0"))
              .join("")
          : null;
    return (
      <div
        className="template-swatch"
        style={{
          background: color ?? block.background ?? "#e6edef",
          color: color ? inkOn(color) : block.color,
        }}
      >
        <b>
          {block.bindings.title ? label("title") : block.text || block.title}
        </b>
        <small>
          {color
            ? "屏幕近似色"
            : preview
              ? "绑定显示颜色字段"
              : "显示颜色未提供"}
        </small>
      </div>
    );
  }
  if (block.kind === "lab") {
    const lab = lch(
      Object.fromEntries(
        ["l", "a", "b", "c", "h"].map((k) => [k, numeric(get(k))]),
      ) as any,
    );
    return <LabMetrics measurement={{ lab } as any} />;
  }
  if (block.kind === "spectrum") {
    let points: { wavelength: number; reflectance: number }[] = [];
    const data = json(get("json")),
      unit = block.spectrumUnit;
    if (unit) {
      if (
        Array.isArray(data) &&
        data.every(
          (p) =>
            p &&
            typeof p === "object" &&
            typeof p.wavelength === "number" &&
            typeof p.reflectance === "number",
        )
      )
        points = data.map((p) => ({
          wavelength: p.wavelength,
          reflectance: p.reflectance * (unit === "fraction" ? 100 : 1),
        }));
      else if (
        Array.isArray(data) &&
        data.every((p) => typeof p === "number") &&
        block.spectrumStart != null &&
        block.spectrumStep != null &&
        block.spectrumStep > 0
      )
        points = data.map((v, i) => ({
          wavelength: block.spectrumStart! + i * block.spectrumStep!,
          reflectance: v * (unit === "fraction" ? 100 : 1),
        }));
      else if (block.bindings.wavelength && block.bindings.reflectance) {
        const wf = field(block.bindings.wavelength),
          rf = field(block.bindings.reflectance);
        if (
          wf &&
          rf &&
          rows.every(
            (r) =>
              numeric(r[(wf as any)._index] ?? null) !== null &&
              numeric(r[(rf as any)._index] ?? null) !== null,
          )
        )
          points = rows.map((r) => ({
            wavelength: Number(r[(wf as any)._index]),
            reflectance:
              Number(r[(rf as any)._index]) * (unit === "fraction" ? 100 : 1),
          }));
      }
    }
    try {
      points = validateSpectrum(points);
    } catch {
      points = [];
    }
    return (
      <div className="template-spectrum">
        {block.showLabel && <small>{block.title}</small>}
        <SpectralPlot points={points} compact />
        {!unit && <small>请明确设置反射率单位</small>}
      </div>
    );
  }
  if (block.kind === "recipe") {
    let items: { name: string; amount: Cell; unit: string }[] = [];
    const data = json(get("json"));
    if (Array.isArray(data))
      items = data
        .filter((i) => i && typeof i === "object")
        .map((i) => ({
          name: String(i.name ?? ""),
          amount:
            typeof i.amount === "number"
              ? i.amount
              : i.amount == null
                ? null
                : String(i.amount),
          unit: String(i.unit ?? ""),
        }));
    else if (block.bindings.name) {
      const indexes = ["name", "amount", "unit"].map(
        (k) => (field(block.bindings[k] ?? "") as any)?._index,
      );
      items = rows.map((r) => ({
        name: String(r[indexes[0]] ?? ""),
        amount: r[indexes[1]] ?? null,
        unit: String(r[indexes[2]] ?? ""),
      }));
    }
    return (
      <div className="template-recipe">
        {block.showLabel && <small>{block.title}</small>}
        {items.length ? (
          <table>
            <thead>
              <tr>
                <th>原料</th>
                <th>用量</th>
                <th>单位</th>
              </tr>
            </thead>
            <tbody>
              {items.slice(0, 100).map((i, index) => (
                <tr key={index}>
                  <td>{i.name}</td>
                  <td>{i.amount ?? "—"}</td>
                  <td>{/^%\s*(owf)?$/i.test(i.unit.trim()) ? "%" : /^g\s*\/\s*l$/i.test(i.unit.trim()) ? "g/L" : ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <span className="template-empty">配方未提供</span>
        )}
      </div>
    );
  }
  return (
    <button
      type="button"
      className="template-button"
      onClick={(e) => {
        e.stopPropagation();
        onLink?.(block);
      }}
    >
      {block.text || block.title || "查看详情"}
    </button>
  );
}
export function CardRecord({
  template,
  fields,
  rows,
  onLink,
  preview = false,
}: {
  template: CardTemplate;
  fields: ResultField[];
  rows: Cell[][];
  onLink?(b: CardBlock): void;
  preview?: boolean;
}) {
  const ref = useRef<HTMLDivElement>(null),
    [width, setWidth] = useState(template.width);
  useLayoutEffect(() => {
    if (!ref.current) return;
    const ro = new ResizeObserver(([e]) => {
      if (e) setWidth(e.contentRect.width);
    });
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  const scale = width / template.width;
  const byId = new Map(fields.map((f, i) => [f.itemId, { ...f, _index: i }]));
  const value = (id: string): Cell =>
    rows[0]?.[byId.get(id)?._index ?? -1] ?? null;
  const style: CSSProperties = {
    width: "100%",
    height: template.height * scale,
    position: "relative",
    overflow: "hidden",
    borderRadius: template.radius,
    background: template.background,
    border: `1px solid ${template.border}`,
    boxShadow: template.shadow ? "0 4px 16px #203e4214" : undefined,
  };
  return (
    <div ref={ref} className="template-record" style={style}>
      <div
        style={{
          position: "absolute",
          width: template.width,
          height: template.height,
          transform: `scale(${scale})`,
          transformOrigin: "top left",
        }}
      >
        {template.blocks
          .filter((b) => b.action !== "maintain" && blockVisible(b, value))
          .map((b) => (
            <div
              key={b.id}
              className={`template-block ${b.kind}`}
              style={{
                left: b.x,
                top: b.y,
                width: b.w,
                height: b.h,
                fontSize: b.fontSize,
                color: b.color,
                background: b.background || undefined,
                borderRadius: b.radius,
                textAlign: b.align,
              }}
            >
              <CardBlockContent
                block={b}
                value={value}
                rows={rows}
                field={(id) => byId.get(id)}
                onLink={onLink}
                preview={preview}
              />
            </div>
          ))}
      </div>
    </div>
  );
}
export function ColorCards({
  visual,
  data,
}: {
  visual: Visual;
  data: VisualData | null;
  onUpdated?(): void;
}) {
  const host = useHost(),
    t = templateOf(visual),
    [page, setPage] = useState(0);
  const groups = useMemo(() => {
    const fields = data?.main.fields ?? [],
      keyIndex = fields.findIndex((f) => f.itemId === t.keyItemId),
      map = new Map<string, Cell[][]>();
    if (!data && !Object.values(visual.wells).some((a) => a.length))
      return [["static", [[]]]] as [string, Cell[][]][];
    for (const [i, row] of (data?.main.rows ?? []).entries()) {
      const key = keyIndex >= 0 ? JSON.stringify(row[keyIndex]) : String(i);
      const entries = map.get(key);
      if (entries) entries.push(row);
      else map.set(key, [row]);
    }
    return [...map.entries()];
  }, [data, t.keyItemId, visual.wells]);
  const fields = data?.main.fields ?? [],
    items = t.repeat
      ? groups.slice(page * 60, (page + 1) * 60)
      : groups.slice(0, 1);
  const jump = (b: CardBlock, rows: Cell[][]) => {
    if (host.readOnlyPreview) return;
    if (b.action === "maintain") return;
    if (b.action === "qtx") {
      const sampleId =
        rows[0]?.[
          fields.findIndex(
            (f) => f.itemId === (b.bindings.sample || t.keyItemId),
          )
        ];
      if (sampleId == null) {
        toast("请绑定内置数据源的样本标识字段", "error");
        return;
      }
      void (async () => {
        try {
          const res = await fetch(
            `/api/reports/${host.reportId}/records/${encodeURIComponent(String(sampleId))}/qtx`,
            { method: "POST", credentials: "same-origin" },
          );
          if (!res.ok) {
            const body = await res.json();
            throw new Error(body.error || "下载失败");
          }
          download(await res.blob(), `${sampleId}.qtx`);
        } catch (e: any) {
          toast(e.message, "error");
        }
      })();
      return;
    }
    if (!b.link?.pageId) return;
    const filters: FilterDef[] = b.link.carry
      .map((c) => ({
        id: `nav_${b.id}_${c.itemId}`,
        field: c.target,
        op: "eq",
        values: [
          rows[0]?.[fields.findIndex((f) => f.itemId === c.itemId)] ?? null,
        ],
      }))
      .map((f) =>
        f.values[0] === null ? { ...f, op: "isNull" } : f,
      ) as FilterDef[];
    host.gotoPage?.(b.link.pageId, filters);
  };
  const parentIndex = fields.findIndex((f) => f.itemId === t.parentItemId);
  const positions = new Map<string, { x: number; y: number }>();
  if (t.layout === "flow") {
    const keyIndex = fields.findIndex((f) => f.itemId === t.keyItemId);
    const depth = (row: Cell[], seen = new Set<string>()): number => {
      const parent = row[parentIndex];
      if (parent == null || parent === "") return 0;
      const key = JSON.stringify(parent);
      if (seen.has(key)) return 0;
      seen.add(key);
      const p = items.find(([, r]) => JSON.stringify(r[0]?.[keyIndex]) === key);
      return p ? 1 + depth(p[1][0]!, seen) : 0;
    };
    const ranks = new Map<number, number>();
    for (const [key, rows] of items) {
      const col = depth(rows[0]!),
        rank = ranks.get(col) ?? 0;
      ranks.set(col, rank + 1);
      positions.set(key, {
        x: col * (t.width + 64),
        y: rank * (t.height + t.gap),
      });
    }
  }
  const flowWidth = Math.max(
      t.width,
      ...[...positions.values()].map((p) => p.x + t.width),
    ),
    flowHeight = Math.max(
      t.height,
      ...[...positions.values()].map((p) => p.y + t.height),
    );
  return (
    <div className="template-cards-visual">
      {!groups.length ? (
        <div className="template-no-data">
          {host.editable
            ? "将数据库字段拖入“卡片字段”，再点“设计卡片内容”。"
            : "没有符合条件的记录"}
        </div>
      ) : (
        <div
          className={`template-card-list ${t.layout}`}
          style={
            t.layout === "flow"
              ? { position: "relative", width: flowWidth, height: flowHeight }
              : t.layout === "row"
                ? { display: "flex", gap: t.gap }
                : {
                    display: "grid",
                    gap: t.gap,
                    gridTemplateColumns:
                      t.columns > 0
                        ? `repeat(${t.columns},minmax(0,1fr))`
                        : `repeat(auto-fill,minmax(min(100%,${t.width}px),1fr))`,
                  }
          }
        >
          {t.layout === "flow" && (
            <svg
              className="template-data-links"
              width={flowWidth}
              height={flowHeight}
            >
              {items.map(([key, rows]) => {
                const from = positions.get(
                    JSON.stringify(rows[0]?.[parentIndex]),
                  ),
                  to = positions.get(key);
                return from && to ? (
                  <path
                    key={key}
                    d={`M${from.x + t.width},${from.y + 70} H${from.x + t.width + 32} V${to.y + 70} H${to.x}`}
                    fill="none"
                    stroke="#9ab6ad"
                    strokeWidth="2"
                  />
                ) : null;
              })}
            </svg>
          )}
          {items.map(([key, rows]) => (
            <div
              key={key}
              style={
                t.layout === "flow"
                  ? {
                      position: "absolute",
                      ...{
                        left: positions.get(key)!.x,
                        top: positions.get(key)!.y,
                      },
                      width: t.width,
                    }
                  : t.layout === "row"
                    ? { width: t.width, flex: "none" }
                    : undefined
              }
            >
              <CardRecord
                template={t}
                fields={fields}
                rows={rows}
                onLink={(b) => jump(b, rows)}
              />
            </div>
          ))}
        </div>
      )}
      {t.repeat && groups.length > 60 && (
        <div className="template-pagination">
          <button disabled={page === 0} onClick={() => setPage((n) => n - 1)}>
            上一页
          </button>
          <span>
            {page + 1} / {Math.ceil(groups.length / 60)}
          </span>
          <button
            disabled={(page + 1) * 60 >= groups.length}
            onClick={() => setPage((n) => n + 1)}
          >
            下一页
          </button>
        </div>
      )}
      {data?.main.truncated && (
        <small>仅显示查询返回的部分记录，可增加筛选缩小范围。</small>
      )}
    </div>
  );
}
