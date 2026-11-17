import { useEffect, useRef, useState } from "react";
import { Link, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  History,
  Pencil,
  RefreshCw,
} from "lucide-react";
import {
  activeMeasurement,
  activeRecipe,
  activeStandard,
  comparable,
  TEXTILE_STAGES,
  type ColorMeasurement,
  type TextileFlow,
  type TextileSample,
} from "../../../shared/textile.ts";
import { deltaE00, measurementColor } from "../../../shared/textile-color.ts";
import { flowProgress, type FlowContext } from "../../../shared/orders.ts";
import { buildXlsx } from "../../../shared/xlsx.ts";
import { useAuth } from "../auth.tsx";
import {
  Button,
  Checkbox,
  Field,
  Modal,
  Select,
  Spinner,
  toast,
} from "../ui.tsx";
import { download, safeFileName } from "../export/download.ts";
import { inkOn } from "../visuals/theme.ts";
import {
  LabMetrics,
  MeasurementConditions,
  SpectralPlot,
  reference,
} from "./ColorCard.tsx";
import { textileApi } from "./api.ts";
import { orderApi } from "./orders-api.ts";
import { BatchDialog, LinkOrderDialog } from "./Orders.tsx";
import "../styles/textile.css";
import "../styles/orders.css";

const time = (v: string | null | undefined) =>
  v ? new Date(v).toLocaleString("zh-CN", { hour12: false }) : "未提供";
function quality(flow: TextileFlow, m: ColorMeasurement | null) {
  const target = activeStandard(flow);
  if (!m) return { label: "未测", kind: "unknown" };
  if (!target || !comparable(m, target))
    return { label: "条件待补或不一致", kind: "unknown" };
  const de = deltaE00(m.lab, target.lab);
  if (de === null) return { label: "色度值待补", kind: "unknown" };
  return {
    label: `ΔE00 ${de.toFixed(2)} · ${flow.tolerance === null ? "未设限值" : de > flow.tolerance ? "超差" : "符合限值"}`,
    kind:
      flow.tolerance === null
        ? "unknown"
        : de > flow.tolerance
          ? "fail"
          : "pass",
  };
}
function SampleDetails({
  flow,
  sample,
  canExport,
  onClose,
  onQtx,
}: {
  flow: TextileFlow;
  sample: TextileSample;
  canExport: boolean;
  onClose(): void;
  onQtx(): void;
}) {
  const [measurementId, setMeasurement] = useState(
      sample.activeMeasurementId ?? "",
    ),
    [recipeId, setRecipe] = useState(sample.activeRecipeId ?? "");
  const m = sample.measurements.find((m) => m.id === measurementId) ?? null;
  const r = sample.recipes.find((r) => r.id === recipeId) ?? null;
  const q = quality(flow, m),
    parent = flow.samples.find((s) => s.id === sample.parentId);
  return (
    <Modal
      title={`${sample.stage} · ${sample.name}`}
      width={860}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>关闭</Button>
          {canExport && (
            <>
              <Button
                disabled={
                  !m?.spectrum.length || m.id !== sample.activeMeasurementId
                }
                onClick={onQtx}
              >
                下载当前确认测量 QTX
              </Button>
              <Button
                disabled={!r}
                onClick={async () => {
                  if (!r) return;
                  try {
                    download(
                      await buildXlsx({
                        name: "配方",
                        headerRows: 1,
                        rows: [
                          ["原料", "用量", "单位"],
                          ...r.items.map((i) => [i.name, i.amount, i.unit]),
                        ],
                      }),
                      `${safeFileName(sample.name)}-${safeFileName(r.name)}.xlsx`,
                    );
                  } catch (e: any) {
                    toast(e.message, "error");
                  }
                }}
              >
                下载配方
              </Button>
            </>
          )}
        </>
      }
    >
      <div className="board-detail-meta">
        <span className="tag">{sample.adopted ? "采用方案" : "备选方案"}</span>
        <span>
          来源：{parent ? `${parent.stage} / ${parent.name}` : "未指定上游样本"}
        </span>
      </div>
      <div className="order-form-grid">
        <Field label="测量历史（只切换查看）">
          <Select
            value={measurementId}
            onChange={(id) => {
              setMeasurement(id);
              const linked = sample.measurements.find(
                (m) => m.id === id,
              )?.recipeVersionId;
              if (linked) setRecipe(linked);
            }}
            options={[
              { value: "", label: "未选择测量" },
              ...sample.measurements.map((m, i) => ({
                value: m.id,
                label: `${i + 1} · ${m.name}${m.id === sample.activeMeasurementId ? " · 当前确认" : ""}`,
              })),
            ]}
          />
        </Field>
        <Field label="配方历史（只切换查看）">
          <Select
            value={recipeId}
            onChange={setRecipe}
            options={[
              { value: "", label: "未选择配方" },
              ...sample.recipes.map((r) => ({
                value: r.id,
                label: `${r.name}${r.id === sample.activeRecipeId ? " · 当前确认" : ""}`,
              })),
            ]}
          />
        </Field>
      </div>
      <LabMetrics measurement={m} />
      <p className={`board-quality ${q.kind}`}>{q.label}</p>
      <SpectralPlot
        points={m?.spectrum ?? []}
        standard={activeStandard(flow)?.spectrum}
      />
      {m?.rawSpectralData && !m.spectrum.length && (
        <p className="muted">
          保留原始反射率 {m.rawSpectralData.reflectance.length}{" "}
          点，波长或单位待补齐。
        </p>
      )}
      <p className="muted">
        测量时间：{time(m?.measuredAt)} · 记录时间：{time(m?.recordedAt)}
      </p>
      <MeasurementConditions measurement={m} />
      {m?.spectrum.length ? (
        <details>
          <summary>查看波长与反射率原始点（{m.spectrum.length}）</summary>
          <div className="board-spectrum-data">
            <table className="order-table">
              <thead>
                <tr>
                  <th>波长 nm</th>
                  <th>反射率 %R</th>
                </tr>
              </thead>
              <tbody>
                {m.spectrum.map((p) => (
                  <tr key={p.wavelength}>
                    <td>{p.wavelength}</td>
                    <td>{p.reflectance}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </details>
      ) : null}
      <h3>配方 · {r?.name ?? "未提供"}</h3>
      {m?.recipeVersionId && m.recipeVersionId !== r?.id && (
        <p className="order-error">当前查看的配方与此测量关联配方不同。</p>
      )}
      <table className="order-table">
        <thead>
          <tr>
            <th>原料</th>
            <th>用量</th>
            <th>单位</th>
          </tr>
        </thead>
        <tbody>
          {r?.items.map((i) => (
            <tr key={i.id}>
              <td>{i.name}</td>
              <td>{i.amount ?? "—"}</td>
              <td>{i.unit || "未提供"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">{r?.note || "配方备注未提供"}</p>
      {sample.note && <p>{sample.note}</p>}
    </Modal>
  );
}
function StandardHistory({
  flow,
  onClose,
}: {
  flow: TextileFlow;
  onClose(): void;
}) {
  const [id, setId] = useState(flow.activeStandardId ?? "");
  const m = flow.standards.find((m) => m.id === id) ?? null;
  return (
    <Modal
      title="标准样记录"
      width={760}
      onClose={onClose}
      footer={<Button onClick={onClose}>关闭</Button>}
    >
      <Field label="标准色版本">
        <Select
          value={id}
          onChange={setId}
          options={[
            { value: "", label: "未选择标准色" },
            ...flow.standards.map((m, i) => ({
              value: m.id,
              label: `V${i + 1} · ${m.name}${m.id === flow.activeStandardId ? " · 当前确认" : ""}`,
            })),
          ]}
        />
      </Field>
      <LabMetrics measurement={m} />
      <SpectralPlot points={m?.spectrum ?? []} />
      <MeasurementConditions measurement={m} />
      <p className="muted">
        测量时间：{time(m?.measuredAt)} · 记录时间：{time(m?.recordedAt)}
      </p>
      <p className="muted">切换仅供查看；卡片色差仍使用当前确认的目标色。</p>
    </Modal>
  );
}
function StageCard({
  flow,
  sample,
  onOpen,
}: {
  flow: TextileFlow;
  sample: TextileSample;
  onOpen(): void;
}) {
  const m = activeMeasurement(sample),
    r = activeRecipe(sample),
    target = activeStandard(flow),
    q = quality(flow, m),
    color = measurementColor(m ?? reference(flow, sample));
  const parent = flow.samples.find((s) => s.id === sample.parentId);
  return (
    <article
      className={`board-sample ${sample.adopted ? "" : "alternative"}`}
      data-sample-id={sample.id}
    >
      <div
        className="board-sample-color"
        style={{
          background: color ?? "#e7eeef",
          color: color ? inkOn(color) : "#536c72",
        }}
      >
        <span className="board-adopted">
          {sample.adopted ? (
            <>
              <Check size={12} />
              采用
            </>
          ) : (
            "备选"
          )}
        </span>
        <b>{sample.name}</b>
        <small>
          {m
            ? color
              ? "屏幕近似色"
              : "显示颜色未提供"
            : color
              ? "参考色 · 尚未实测"
              : "尚未实测"}
        </small>
      </div>
      <div className="board-sample-body">
        <LabMetrics measurement={m} />
        <div className={`board-quality ${q.kind}`}>{q.label}</div>
        <SpectralPlot
          points={m?.spectrum ?? []}
          standard={target?.spectrum}
          compact
        />
        <div className="board-card-recipe">
          <b>配方</b>
          <span>{r?.name ?? "未提供"}</span>
        </div>
        {r?.items.length ? (
          <table className="card-recipe-table">
            <tbody>
              {r.items.slice(0, 3).map((i) => (
                <tr key={i.id}>
                  <td>{i.name}</td>
                  <td>{i.amount ?? "—"}</td>
                  <td>{i.unit || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="muted">配方未提供</p>
        )}
        <p className="board-parent">
          来源：{parent ? `${parent.stage} / ${parent.name}` : "未指定"}
        </p>
        <Button size="sm" onClick={onOpen}>
          查看测量与配方 <ArrowRight size={12} />
        </Button>
      </div>
    </article>
  );
}

export function TextileDashboard() {
  const { id } = useParams(),
    { user } = useAuth(),
    editor = user?.role === "editor";
  const [params, setParams] = useSearchParams(),
    version = params.get("revision")
      ? Number(params.get("revision"))
      : undefined;
  const [flow, setFlow] = useState<TextileFlow | null>(null),
    [context, setContext] = useState<FlowContext | null>(null),
    [versions, setVersions] = useState<
      { revision: number; publishedAt: string }[]
    >([]),
    [draft, setDraft] = useState(false),
    [error, setError] = useState(""),
    [refreshing, setRefreshing] = useState(false),
    [checkedAt, setCheckedAt] = useState(""),
    [detail, setDetail] = useState<string | null>(null),
    [linking, setLinking] = useState(false),
    [adding, setAdding] = useState(false),
    [standardHistory, setStandardHistory] = useState(false),
    [exporting, setExporting] = useState(false),
    [exportIds, setExportIds] = useState<string[] | null>(null);
  const sequence = useRef(0);
  const reload = async () => {
    const seq = ++sequence.current;
    setRefreshing(true);
    try {
      let f: TextileFlow;
      let isDraft = false;
      if (editor && !version) {
        const d = await textileApi.get(id!);
        isDraft = !d.publishedAt;
        f = isDraft ? d : await textileApi.get(id!, true);
      } else f = await textileApi.get(id!, true, version);
      const c = await orderApi.context(id!, !isDraft),
        v = isDraft ? [] : await textileApi.publications(id!);
      if (seq !== sequence.current) return;
      setFlow(f);
      setContext(c);
      setVersions(v);
      setDraft(isDraft);
      setError("");
      setCheckedAt(new Date().toLocaleTimeString("zh-CN", { hour12: false }));
    } catch (e: any) {
      if (seq === sequence.current) {
        setError(e.message);
        setFlow(null);
        setContext(null);
      }
    } finally {
      if (seq === sequence.current) setRefreshing(false);
    }
  };
  useEffect(() => {
    setFlow(null);
    setDetail(null);
    void reload();
    const timer = version ? null : setInterval(() => void reload(), 30000);
    const focus = () => {
      if (!version) void reload();
    };
    window.addEventListener("focus", focus);
    return () => {
      sequence.current++;
      if (timer) clearInterval(timer);
      window.removeEventListener("focus", focus);
    };
  }, [id, version, editor]);
  if (error)
    return (
      <main className="board-error">
        <h2>看板暂时无法显示</h2>
        <p role="alert">{error}</p>
        <div className="row">
          <Link to="/?section=orders" className="btn btn-default">
            返回订单中心
          </Link>
          <Button onClick={() => void reload()}>重新加载</Button>
        </div>
      </main>
    );
  if (!flow)
    return (
      <div className="boot">
        <Spinner />
      </div>
    );
  const progress = flowProgress(flow),
    target = activeStandard(flow),
    canExport = editor || flow.allowExport,
    selected = flow.samples.find((s) => s.id === detail);
  const qtx = async (ids: string[]) => {
    setExporting(true);
    try {
      await textileApi.qtx(
        flow,
        ids,
        !draft,
        version ?? (!draft ? (flow.publishedRevision ?? undefined) : undefined),
      );
      setExportIds(null);
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setExporting(false);
    }
  };
  const back = context
    ? `/?section=orders&order=${context.order.id}`
    : "/?section=orders";
  return (
    <main className="textile-dashboard">
      <header className="board-topbar">
        <Link to={back} className="board-back">
          <ArrowLeft size={16} />
          订单中心
        </Link>
        <span className="board-breadcrumb">
          / {context?.order.orderNo || flow.orderNo || "待关联订单"} /{" "}
          {context?.line.colorNo || flow.colorNumber || "色号未提供"}
        </span>
        <span className="grow" />
        <Button
          size="sm"
          icon={<RefreshCw size={14} />}
          loading={refreshing}
          onClick={() => void reload()}
        >
          刷新
        </Button>
        {editor && (
          <Link
            className="btn btn-default btn-sm"
            to={`/textile/${flow.id}/edit`}
          >
            <Pencil size={13} />
            维护数据
          </Link>
        )}
        {canExport && (
          <Button
            size="sm"
            icon={<Download size={14} />}
            onClick={() =>
              setExportIds(
                flow.samples
                  .filter(
                    (s) => s.adopted && activeMeasurement(s)?.spectrum.length,
                  )
                  .map((s) => s.id),
              )
            }
          >
            下载 QTX
          </Button>
        )}
      </header>
      <div className="board-content">
        <section className="board-title-row">
          <div>
            <div className="order-eyebrow">COLOR PROGRESS</div>
            <h1>{context?.line.colorName || flow.name}</h1>
            <p>
              {context?.line.colorNo || flow.colorNumber || "未提供色号"}{" "}
              <span>·</span> {context?.line.material || "面料未提供"}
            </p>
          </div>
          <div className="board-title-status">
            {flow.demo && (
              <span className="tag amber">演示数据 · 虚构测量</span>
            )}
            <span
              className={`board-status-pill ${progress.attention ? "attention" : ""}`}
            >
              {draft
                ? "草稿预览"
                : version
                  ? `历史确认 V${version}`
                  : progress.stage}
            </span>
            <small>
              {draft
                ? "尚未确认，仅编辑者可见"
                : `确认于 ${time(flow.publishedAt)}`}
            </small>
          </div>
        </section>
        {draft && (
          <div className="board-notice">
            此批次尚未确认。维护数据后选择“确认并更新看板”，查看者即可看到确认版本。
          </div>
        )}
        {version && (
          <div className="board-notice">
            正在查看历史版本，自动更新已暂停。
            <Link to={`/textile/${flow.id}`}>返回最新确认看板</Link>
          </div>
        )}
        {context?.order.kind === "unlinked" && (
          <div className="board-notice">
            旧任务待关联真实订单明细。
            {editor && (
              <Button size="sm" onClick={() => setLinking(true)}>
                关联订单明细
              </Button>
            )}
          </div>
        )}
        <section className="board-metadata">
          {[
            { label: "客户", value: context?.order.customer || "未提供" },
            {
              label: "订单数量",
              value:
                context?.line.quantity != null
                  ? `${context.line.quantity} ${context.line.unit || "单位未提供"}`
                  : "未提供",
            },
            {
              label: "交期",
              value:
                context?.line.dueDate ?? context?.order.dueDate ?? "未提供",
            },
            { label: "当前批次", value: context?.link.batch || "待关联" },
            { label: "质量提示", value: progress.quality },
          ].map((x) => (
            <div key={x.label}>
              <small>{x.label}</small>
              <strong>{x.value}</strong>
            </div>
          ))}
        </section>
        <section className="board-batch-bar">
          <b>批次／缸次</b>
          <div className="board-batch-tabs">
            {context?.batches.map((b) => (
              <Link
                key={b.flowId}
                className={b.flowId === flow.id ? "active" : ""}
                to={`/textile/${b.flowId}`}
              >
                {b.batch}
                {b.purpose === "repair" ? " · 返修" : ""}
                {!b.confirmed ? " · 待确认" : ""}
              </Link>
            ))}
          </div>
          {editor && (
            <>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setLinking(true)}
              >
                调整归属
              </Button>
              {context && context.order.kind !== "unlinked" && (
                <Button size="sm" onClick={() => setAdding(true)}>
                  新增批次
                </Button>
              )}
            </>
          )}
        </section>
        {context?.link.parentFlowId &&
          context.batches.some(
            (b) => b.flowId === context.link.parentFlowId,
          ) && (
            <p className="muted">
              来源批次：
              <Link to={`/textile/${context.link.parentFlowId}`}>
                {
                  context.batches.find(
                    (b) => b.flowId === context.link.parentFlowId,
                  )?.batch
                }
              </Link>
            </p>
          )}
        <section className="board-target">
          <i style={{ background: measurementColor(target) ?? "#e7eeef" }} />
          <div>
            <small>客户标准样 / 目标色</small>
            <b>{target?.name || "尚未设置目标色"}</b>
            <span>
              {target?.conditions.illuminant || "光源未提供"} ·{" "}
              {target?.conditions.observer || "观察者未提供"} · ΔE00 限值{" "}
              {flow.tolerance ?? "未设置"}
            </span>
          </div>
          <LabMetrics measurement={target} />
          <Button size="sm" onClick={() => setStandardHistory(true)}>
            标准样记录
          </Button>
        </section>
        <nav className="board-timeline" aria-label="六阶段进展">
          {TEXTILE_STAGES.map((stage, i) => {
            const samples = flow.samples.filter((s) => s.stage === stage),
              adopted = samples.filter((s) => s.adopted);
            return (
              <a
                key={stage}
                href={`#stage-${i}`}
                className={adopted.length ? "has-sample" : ""}
              >
                <i>{adopted.length ? <Check size={13} /> : i + 1}</i>
                <span>
                  {stage}
                  <small>
                    {adopted.length
                      ? `${adopted.length} 采用 · ${samples.length} 样本`
                      : samples.length
                        ? `${samples.length} 备选`
                        : "待记录"}
                  </small>
                </span>
                {i < 5 && <ArrowRight size={13} />}
              </a>
            );
          })}
        </nav>
        <section className="board-stage-grid">
          {TEXTILE_STAGES.map((stage, i) => {
            const samples = flow.samples.filter((s) => s.stage === stage),
              adopted = samples.filter((s) => s.adopted),
              alternatives = samples.filter((s) => !s.adopted);
            return (
              <section className="board-stage" id={`stage-${i}`} key={stage}>
                <header>
                  <span>{String(i + 1).padStart(2, "0")}</span>
                  <h2>{stage}</h2>
                  <span className="grow" />
                  <small>{samples.length} 个样本</small>
                </header>
                {adopted.map((s) => (
                  <StageCard
                    key={s.id}
                    flow={flow}
                    sample={s}
                    onOpen={() => setDetail(s.id)}
                  />
                ))}
                {!adopted.length && (
                  <div className="board-stage-empty">
                    <span>{stage}</span>
                    <b>{samples.length ? "尚无采用方案" : "等待样本记录"}</b>
                    <p>测量、光谱与配方未知时留空。</p>
                    {editor && (
                      <Link to={`/textile/${flow.id}/edit`}>
                        维护此阶段 <ArrowRight size={12} />
                      </Link>
                    )}
                  </div>
                )}
                {alternatives.length > 0 && (
                  <details className="board-alternatives">
                    <summary>查看 {alternatives.length} 个备选方案</summary>
                    {alternatives.map((s) => (
                      <StageCard
                        key={s.id}
                        flow={flow}
                        sample={s}
                        onOpen={() => setDetail(s.id)}
                      />
                    ))}
                  </details>
                )}
              </section>
            );
          })}
        </section>
        <footer className="board-history">
          <div>
            <History size={15} />
            <b>确认历史</b>
            <Select
              value={version ? String(version) : ""}
              onChange={(v) => {
                setParams(v ? { revision: v } : {});
              }}
              options={[
                { value: "", label: "最新确认版本" },
                ...versions.map((v) => ({
                  value: String(v.revision),
                  label: `V${v.revision} · ${time(v.publishedAt)}`,
                })),
              ]}
            />
          </div>
          <small>
            {draft
              ? "草稿预览"
              : version
                ? "历史版本保持不变"
                : `每30秒检查更新 · 最近检查 ${checkedAt}`}
          </small>
          {canExport && (
            <Button
              size="sm"
              variant="ghost"
              onClick={() =>
                download(
                  new Blob([JSON.stringify(flow, null, 2)], {
                    type: "application/json",
                  }),
                  `${safeFileName(flow.name)}-V${flow.revision}.json`,
                )
              }
            >
              下载完整记录
            </Button>
          )}
        </footer>
        <p className="board-disclaimer">
          屏幕色块用于识别。阶段样本采用情况与色差判定分别展示；未测、条件缺失或未设置限值时，不自动判定合格。
        </p>
      </div>
      {standardHistory && (
        <StandardHistory
          flow={flow}
          onClose={() => setStandardHistory(false)}
        />
      )}
      {selected && (
        <SampleDetails
          key={`${flow.id}-${selected.id}`}
          flow={flow}
          sample={selected}
          canExport={canExport}
          onClose={() => setDetail(null)}
          onQtx={() => void qtx([selected.id])}
        />
      )}
      {linking && (
        <LinkOrderDialog
          flowId={flow.id}
          context={context}
          onClose={() => setLinking(false)}
          onSaved={() => {
            setLinking(false);
            void reload();
          }}
        />
      )}
      {adding && context && (
        <BatchDialog
          order={context.order}
          line={{ ...context.line, batches: context.batches }}
          onClose={() => setAdding(false)}
          onCreated={(id) => {
            window.location.assign(`/textile/${id}/edit`);
          }}
        />
      )}
      {exportIds && (
        <Modal
          title="下载 QTX"
          onClose={() => setExportIds(null)}
          footer={
            <>
              <Button onClick={() => setExportIds(null)}>取消</Button>
              <Button
                variant="primary"
                loading={exporting}
                disabled={!exportIds.length}
                onClick={() => void qtx(exportIds)}
              >
                下载所选测量
              </Button>
            </>
          }
        >
          <p className="muted">
            导出当前{draft ? "草稿" : "确认版本"}
            中各样本选定的实测光谱。目标软件兼容性待实机验证。
          </p>
          {flow.samples.map((s) => (
            <div key={s.id} className="board-export-row">
              <Checkbox
                checked={exportIds.includes(s.id)}
                disabled={!activeMeasurement(s)?.spectrum.length}
                onChange={(checked) =>
                  setExportIds((ids) =>
                    checked
                      ? [...ids!, s.id]
                      : ids!.filter((id) => id !== s.id),
                  )
                }
              >
                {s.stage} · {s.name}
                {!activeMeasurement(s)?.spectrum.length
                  ? " · 缺少实测光谱"
                  : ""}
              </Checkbox>
            </div>
          ))}
        </Modal>
      )}
    </main>
  );
}
