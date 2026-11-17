import { createContext, useContext } from "react";
import { Handle, Position, type Node, type NodeProps } from "@xyflow/react";
import { Check, Download, Ellipsis, Plus } from "lucide-react";
import {
  activeMeasurement,
  activeRecipe,
  activeStandard,
  comparable,
  lch,
  type ColorMeasurement,
  type SpectralPoint,
  type TextileFlow,
  type TextileSample,
} from "../../../shared/textile.ts";
import { deltaE00, measurementColor } from "../../../shared/textile-color.ts";
import { Dropdown, IconButton, MenuDivider, MenuItem, cx } from "../ui.tsx";
import { inkOn } from "../visuals/theme.ts";

export type SampleAction =
  | "measurement"
  | "source"
  | "sourceRecipe"
  | "recipe"
  | "details"
  | "downstream"
  | "adopt"
  | "qtx";
export interface FlowActions {
  flow: TextileFlow;
  editable: boolean;
  canExport: boolean;
  action(id: string, action: SampleAction): void;
  selectMeasurement(id: string, measurementId: string): void;
  selectRecipe(id: string, recipeId: string): void;
}
export const FlowActionsCtx = createContext<FlowActions | null>(null);
export type SampleNode = Node<{ sampleId: string }, "sample">;
const num = (v: number | null | undefined) =>
  v === null || v === undefined ? "—" : v.toFixed(2);

export function LabMetrics({
  measurement,
}: {
  measurement: ColorMeasurement | null;
}) {
  const lab = measurement ? lch(measurement.lab) : null;
  return (
    <div className="color-lab-metrics">
      {(["l", "a", "b", "c", "h"] as const).map((k) => (
        <div key={k}>
          <span>{{ l: "L*", a: "a*", b: "b*", c: "C*", h: "h°" }[k]}</span>
          <b>{num(lab?.[k])}</b>
        </div>
      ))}
    </div>
  );
}

export function SpectralPlot({
  points,
  standard = [],
  compact = false,
}: {
  points: SpectralPoint[];
  standard?: SpectralPoint[];
  compact?: boolean;
}) {
  if (!points.length)
    return <div className="spectrum-empty">反射率光谱未提供</div>;
  const all = [...points, ...standard];
  const min = Math.min(...all.map((p) => p.wavelength));
  const max = Math.max(...all.map((p) => p.wavelength));
  const highest = Math.max(100, ...all.map((p) => p.reflectance));
  const x = (n: number) => 28 + ((n - min) / (max - min || 1)) * 244;
  const y = (n: number) => 104 - (n / highest) * 82;
  const plot = (items: SpectralPoint[]) =>
    items.map((p) => `${x(p.wavelength)},${y(p.reflectance)}`).join(" ");
  return (
    <svg
      className={cx("spectral-plot", compact && "compact")}
      viewBox="0 0 300 130"
      role="img"
      aria-label={`反射率曲线，${min}至${max}纳米，${points.length}个采样点`}
    >
      {[0, highest / 2, highest].map((v) => (
        <g key={v}>
          <line x1="28" x2="272" y1={y(v)} y2={y(v)} stroke="#e9edef" />
          <text x="23" y={y(v) + 3} textAnchor="end">
            {v.toFixed(0)}
          </text>
        </g>
      ))}
      <text x="8" y="12">
        R %
      </text>
      <text x="28" y="121">
        {min}
      </text>
      <text x="272" y="121" textAnchor="end">
        {max} nm
      </text>
      {standard.length > 0 && (
        <polyline
          points={plot(standard)}
          fill="none"
          stroke="#89999f"
          strokeDasharray="4 3"
          strokeWidth="1.5"
        />
      )}
      <polyline
        points={plot(points)}
        fill="none"
        stroke="#257e8d"
        strokeWidth="2.3"
        strokeLinejoin="round"
      />
    </svg>
  );
}
export function MeasurementConditions({
  measurement: m,
}: {
  measurement: ColorMeasurement | null;
}) {
  const none = "未提供";
  return (
    <details className="measurement-conditions nodrag nopan">
      <summary>
        设备与测色条件 <span>{m?.device.model || none}</span>
      </summary>
      <dl>
        <dt>品牌／型号</dt>
        <dd>
          {[m?.device.brand, m?.device.model].filter(Boolean).join(" / ") ||
            none}
        </dd>
        <dt>仪器编号</dt>
        <dd>{m?.device.serial || none}</dd>
        <dt>测量时间</dt>
        <dd>
          {m?.measuredAt ? new Date(m.measuredAt).toLocaleString() : none}
        </dd>
        <dt>计算光源／观察者</dt>
        <dd>
          {m?.conditions.illuminant || none} / {m?.conditions.observer || none}
        </dd>
        <dt>测量几何</dt>
        <dd>{m?.conditions.geometry || none}</dd>
        <dt>SCI／SCE</dt>
        <dd>{m?.conditions.specular || none}</dd>
        <dt>UV</dt>
        <dd>{m?.conditions.uv || none}</dd>
        <dt>孔径</dt>
        <dd>{m?.conditions.aperture || none}</dd>
        <dt>衬底／折叠</dt>
        <dd>{m?.conditions.backing || none}</dd>
        <dt>条件原文</dt>
        <dd>{m?.conditions.notes || none}</dd>
      </dl>
    </details>
  );
}

export function reference(
  flow: TextileFlow,
  sample: TextileSample,
): ColorMeasurement | null {
  const seen = new Set<string>();
  let parent = sample.parentId;
  while (parent && !seen.has(parent)) {
    seen.add(parent);
    const p = flow.samples.find((s) => s.id === parent);
    if (!p) break;
    const m = activeMeasurement(p);
    if (m) return m;
    parent = p.parentId;
  }
  return activeStandard(flow);
}
export function ColorCard({ data, selected }: NodeProps<SampleNode>) {
  const context = useContext(FlowActionsCtx)!;
  const { flow, editable, canExport } = context;
  const sample = flow.samples.find((s) => s.id === data.sampleId)!;
  const m = activeMeasurement(sample);
  const std = activeStandard(flow);
  const r = activeRecipe(sample);
  const color = measurementColor(m ?? reference(flow, sample));
  const ink = color ? inkOn(color) : "#56656b";
  const matches = m && std && comparable(m, std);
  const de = matches ? deltaE00(m.lab, std.lab) : null;
  const accepted =
    de !== null && flow.tolerance !== null ? de <= flow.tolerance : null;
  return (
    <article
      className={cx(
        "textile-color-card",
        selected && "focused",
        !sample.adopted && "alternative",
      )}
      data-sample-id={sample.id}
    >
      <Handle type="target" position={Position.Left} isConnectable={false} />
      <div
        className="color-card-swatch"
        style={{ background: color ?? undefined, color: ink }}
      >
        <div className="color-card-stage">
          <span>{sample.stage}</span>
          <span className="color-adoption">
            {sample.adopted ? (
              <>
                <Check size={11} />
                采用
              </>
            ) : (
              "备选"
            )}
          </span>
        </div>
        <strong>{sample.name}</strong>
        <div className="color-card-color-note">
          {m
            ? color
              ? "屏幕近似色"
              : "未提供显示颜色"
            : color
              ? "参考色 · 尚未实测"
              : "尚未测色"}
        </div>
        <div className="color-card-menu nodrag nopan">
          <Dropdown
            align="right"
            trigger={({ onClick }) => (
              <IconButton
                label={`${sample.name}操作`}
                size="sm"
                onClick={onClick}
              >
                <Ellipsis size={16} />
              </IconButton>
            )}
          >
            {(close) => (
              <div className="menu">
                {editable && (
                  <>
                    <MenuItem
                      onClick={() => {
                        close();
                        context.action(sample.id, "measurement");
                      }}
                    >
                      新增测量
                    </MenuItem>
                    <MenuItem
                      onClick={() => {
                        close();
                        context.action(sample.id, "source");
                      }}
                    >
                      从业务库读取测量
                    </MenuItem>
                    <MenuItem
                      onClick={() => {
                        close();
                        context.action(sample.id, "recipe");
                      }}
                    >
                      新增配方版本
                    </MenuItem>
                    <MenuItem
                      disabled={!m?.source}
                      onClick={() => {
                        close();
                        context.action(sample.id, "sourceRecipe");
                      }}
                    >
                      从业务库读取配方
                    </MenuItem>
                    <MenuItem
                      onClick={() => {
                        close();
                        context.action(sample.id, "adopt");
                      }}
                    >
                      {sample.adopted ? "标为备选" : "标为采用"}
                    </MenuItem>
                    <MenuDivider />
                  </>
                )}
                <MenuItem
                  onClick={() => {
                    close();
                    context.action(sample.id, "details");
                  }}
                >
                  查看全部记录与配方
                </MenuItem>
                {canExport && (
                  <MenuItem
                    disabled={!m?.spectrum.length}
                    onClick={() => {
                      close();
                      context.action(sample.id, "qtx");
                    }}
                  >
                    下载 QTX
                  </MenuItem>
                )}
              </div>
            )}
          </Dropdown>
        </div>
      </div>
      <div className="color-card-body">
        <LabMetrics measurement={m} />
        {sample.measurements.length > 0 && (
          <select
            className="measurement-version nodrag nopan"
            aria-label={`${sample.name}测量版本`}
            value={sample.activeMeasurementId ?? ""}
            disabled={!editable}
            onChange={(e) =>
              context.selectMeasurement(sample.id, e.target.value)
            }
          >
            {sample.measurements.map((x, i) => (
              <option key={x.id} value={x.id}>
                测量 {i + 1} · {x.name}
              </option>
            ))}
          </select>
        )}
        <div
          className={cx(
            "delta-chip",
            accepted === true && "pass",
            accepted === false && "fail",
          )}
        >
          {de === null ? (
            m ? (
              "条件不全或不一致，暂不比较"
            ) : (
              "等待实测"
            )
          ) : (
            <>
              ΔE00 <b>{de.toFixed(2)}</b>
              <span>
                {accepted === null
                  ? "未设合格线"
                  : accepted
                    ? "合格"
                    : "超出限值"}
              </span>
            </>
          )}
        </div>
        <SpectralPlot points={m?.spectrum ?? []} standard={std?.spectrum} />
        <div className="spectral-caption">
          {m?.spectrum.length
            ? `${m.spectrum.length} 个波长点 · %R`
            : m?.rawSpectralData
              ? `原始反射率 ${m.rawSpectralData.reflectance.length} 点 · 波长或单位待补齐`
              : "实测光谱为空"}
          {m?.spectrum.length && std?.spectrum.length ? " · 虚线为目标色" : ""}
        </div>
        <div className="card-recipe-head">
          <b>配方</b>
          {r && (
            <select
              className="nodrag nopan"
              aria-label={`${sample.name}配方版本`}
              value={r.id}
              disabled={!editable}
              onChange={(e) => context.selectRecipe(sample.id, e.target.value)}
            >
              {sample.recipes.map((x) => (
                <option key={x.id} value={x.id}>
                  {x.name}
                </option>
              ))}
            </select>
          )}
        </div>
        <table className="card-recipe-table">
          <thead>
            <tr>
              <th>原料</th>
              <th>用量</th>
              <th>单位</th>
            </tr>
          </thead>
          <tbody>
            {r?.items.slice(0, 4).map((item) => (
              <tr key={item.id}>
                <td title={item.name}>{item.name}</td>
                <td>{item.amount ?? "—"}</td>
                <td>{item.unit || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!r?.items.length && (
          <div className="color-empty-recipe">配方未提供</div>
        )}
        {r && r.items.length > 4 && (
          <button
            className="textile-text-button nodrag nopan"
            onClick={() => context.action(sample.id, "details")}
          >
            查看全部 {r.items.length} 项原料
          </button>
        )}
        <MeasurementConditions measurement={m} />
      </div>
      <div className="color-card-footer nodrag nopan">
        {editable ? (
          <button onClick={() => context.action(sample.id, "downstream")}>
            <Plus size={13} />
            添加下游／分支
          </button>
        ) : (
          <span>{sample.stage}</span>
        )}
        {canExport && (
          <button
            disabled={!m?.spectrum.length}
            title="QTX 软件兼容待验证；日期缺失时使用记录创建时间"
            onClick={() => context.action(sample.id, "qtx")}
          >
            <Download size={13} />
            QTX
          </button>
        )}
      </div>
      <Handle type="source" position={Position.Right} isConnectable={false} />
    </article>
  );
}
