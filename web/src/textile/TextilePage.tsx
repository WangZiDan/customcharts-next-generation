import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Link,
  useNavigate,
  useParams,
  useSearchParams,
} from "react-router-dom";
import {
  Background,
  Controls,
  MarkerType,
  ReactFlow,
  type Edge,
  type ReactFlowInstance,
} from "@xyflow/react";
import "@xyflow/react/dist/style.css";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Download,
  FlaskConical,
  Maximize,
  Palette,
  Plus,
  Save,
  Send,
} from "lucide-react";
import type { User } from "../../../shared/types.ts";
import {
  activeMeasurement,
  activeRecipe,
  activeStandard,
  TEXTILE_STAGES,
  type ColorMeasurement,
  type RecipeVersion,
  type TextileFlow,
  type TextileSample,
  type TextileSummary,
} from "../../../shared/textile.ts";
import { measurementColor } from "../../../shared/textile-color.ts";
import { buildXlsx } from "../../../shared/xlsx.ts";
import { api } from "../api.ts";
import { Logo, useAuth } from "../auth.tsx";
import {
  Button,
  Checkbox,
  Field,
  IconButton,
  Modal,
  Select,
  Spinner,
  TextInput,
  confirmDialog,
  cx,
  toast,
} from "../ui.tsx";
import { download, safeFileName } from "../export/download.ts";
import {
  ColorCard,
  FlowActionsCtx,
  LabMetrics,
  MeasurementConditions,
  SpectralPlot,
  type SampleAction,
  type SampleNode,
} from "./ColorCard.tsx";
import {
  MeasurementDialog,
  RecipeDialog,
  SampleDialog,
  SourcePicker,
} from "./Forms.tsx";
import { textileApi, type SourceColor } from "./api.ts";
import "../styles/textile.css";

const NODE_TYPES = { sample: ColorCard };

export function TextileList() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [items, setItems] = useState<TextileSummary[] | null>(null);
  const [creating, setCreating] = useState(false);
  const [busy, setBusy] = useState(false);
  const [name, setName] = useState("");
  const [colorNumber, setColorNumber] = useState("");
  const [orderNo, setOrderNo] = useState("");
  useEffect(() => {
    textileApi.list().then(setItems, (e) => {
      toast(e.message, "error");
      setItems([]);
    });
  }, []);
  const create = async (demo: boolean) => {
    setBusy(true);
    try {
      const flow = await textileApi.create({
        demo,
        name,
        colorNumber,
        orderNo,
      });
      nav(`/textile/${flow.id}`);
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <>
      <div className="panel-heading">
        <div>
          <h1>颜色流程</h1>
          <p className="muted">
            把色样、实测光谱和配方，沿打样到成品的每一步串起来。
          </p>
        </div>
        <div className="row">
          {user?.role === "editor" && (
            <>
              <Button
                icon={<FlaskConical size={15} />}
                loading={busy}
                onClick={() => void create(true)}
              >
                查看演示流程
              </Button>
              <Button
                variant="primary"
                icon={<Plus size={15} />}
                onClick={() => setCreating(true)}
              >
                新建颜色流程
              </Button>
            </>
          )}
        </div>
      </div>
      {!items ? (
        <div className="page-loading">
          <Spinner />
        </div>
      ) : !items.length ? (
        <div className="textile-list-empty">
          <Palette size={34} />
          <h2>从一个色号，开始一条流程</h2>
          <p>
            小样、复样、生产头缸方、出缸样、后整理样和成品样，都有自己的颜色与记录。
          </p>
        </div>
      ) : (
        <div className="textile-flow-list">
          {items.map((f) => (
            <button
              key={f.id}
              className="textile-flow-entry"
              onClick={() => nav(`/textile/${f.id}`)}
            >
              <div className="textile-flow-thumb">
                {[
                  "#398a92",
                  "#32818a",
                  "#307c87",
                  "#287989",
                  "#328591",
                  "#2c7d88",
                ].map((c, i) => (
                  <i key={i} style={{ background: c }} />
                ))}
              </div>
              <div>
                <h3>{f.name}</h3>
                <p>
                  {f.colorNumber || "未提供色号"} ·{" "}
                  {f.orderNo || "未提供任务号"}
                </p>
                <div className="row">
                  <span className="tag">{f.sampleCount} 个样本</span>
                  {f.demo && <span className="tag amber">演示数据</span>}
                  <span className={cx("tag", f.publishedAt && "green")}>
                    {f.publishedAt ? "已发布" : "草稿"}
                  </span>
                </div>
              </div>
              <ArrowRight size={18} />
            </button>
          ))}
        </div>
      )}
      {creating && (
        <Modal
          title="新建颜色流程"
          onClose={() => setCreating(false)}
          footer={
            <>
              <Button onClick={() => setCreating(false)}>取消</Button>
              <Button
                variant="primary"
                loading={busy}
                onClick={() => void create(false)}
              >
                创建
              </Button>
            </>
          }
        >
          <Field label="流程名称">
            <TextInput
              aria-label="流程名称"
              value={name}
              placeholder="如：湖蓝色 · 生产追踪"
              onChange={(e) => setName(e.target.value)}
            />
          </Field>
          <Field label="色号">
            <TextInput
              aria-label="色号"
              value={colorNumber}
              onChange={(e) => setColorNumber(e.target.value)}
            />
          </Field>
          <Field label="订单／任务号">
            <TextInput
              aria-label="订单任务号"
              value={orderNo}
              onChange={(e) => setOrderNo(e.target.value)}
            />
          </Field>
        </Modal>
      )}
    </>
  );
}

function PublishFlow({
  flow,
  onClose,
  onPublish,
}: {
  flow: TextileFlow;
  onClose(): void;
  onPublish(
    allowExport: boolean,
    visibility: "all" | "users",
    viewerIds: string[],
  ): Promise<void>;
}) {
  const [allow, setAllow] = useState(flow.allowExport);
  const [visibility, setVisibility] = useState(flow.visibility);
  const [viewers, setViewers] = useState(flow.viewerIds);
  const [users, setUsers] = useState<User[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api.users().then(
      (u) => setUsers(u.filter((x) => x.role === "viewer" && !x.disabled)),
      (e) => toast(e.message, "error"),
    );
  }, []);
  return (
    <Modal
      title="确认并更新看板"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button
            variant="primary"
            loading={busy}
            onClick={async () => {
              setBusy(true);
              try {
                await onPublish(allow, visibility, viewers);
                onClose();
              } catch {
                // 调用方已经展示具体错误，保持对话框供用户重试。
              } finally {
                setBusy(false);
              }
            }}
          >
            确认更新
          </Button>
        </>
      }
    >
      <p>
        确认后，详情看板自动显示这一版的样本、测量和配方，并保留确认历史。保存草稿不会改变查看者看到的内容。
      </p>
      <Field label="谁可以看">
        <Select
          value={visibility}
          onChange={setVisibility}
          options={[
            { value: "all", label: "所有查看者" },
            { value: "users", label: "指定查看者" },
          ]}
        />
      </Field>
      {visibility === "users" && (
        <div className="viewer-list">
          {users.map((u) => (
            <Checkbox
              key={u.id}
              checked={viewers.includes(u.id)}
              onChange={(v) =>
                setViewers(
                  v ? [...viewers, u.id] : viewers.filter((id) => id !== u.id),
                )
              }
            >
              {u.displayName}
            </Checkbox>
          ))}
          {!users.length && <p className="muted">还没有查看者账号。</p>}
        </div>
      )}
      <Checkbox checked={allow} onChange={setAllow}>
        允许查看者下载 QTX、配方和测量数据
      </Checkbox>
    </Modal>
  );
}

export function TextilePage() {
  const { id } = useParams();
  const [params] = useSearchParams();
  const { user } = useAuth();
  const nav = useNavigate();
  const editable =
    user?.role === "editor" && params.get("mode") !== "published";
  const [flow, setFlow] = useState<TextileFlow | null>(null);
  const [error, setError] = useState("");
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [addSample, setAddSample] = useState<{ parent?: TextileSample } | null>(
    null,
  );
  const [measure, setMeasure] = useState<{
    sampleId: string | null;
    source?: SourceColor;
  } | null>(null);
  const [recipeId, setRecipeId] = useState<string | null>(null);
  const [detailId, setDetailId] = useState<string | null>(null);
  const [sourceTarget, setSourceTarget] = useState<{
    sampleId: string | null;
  } | null>(null);
  const [publish, setPublish] = useState(false);
  const [downloadIds, setDownloadIds] = useState<string[] | null>(null);
  const [downloading, setDownloading] = useState(false);
  const [sourceRecipes, setSourceRecipes] = useState<{
    sampleId: string;
    items: RecipeVersion[];
  } | null>(null);
  const latest = useRef(flow);
  latest.current = flow;
  const graph = useRef<ReactFlowInstance<SampleNode, Edge> | null>(null);
  useEffect(() => {
    let cancelled = false;
    setFlow(null);
    setError("");
    textileApi.get(id!, !editable).then(
      (f) => {
        if (!cancelled) {
          setFlow(f);
          setDirty(false);
        }
      },
      (e) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [id, editable]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) {
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);
  const update = useCallback(
    (fn: (f: TextileFlow) => void) => {
      if (!editable) return;
      setFlow((f) => {
        if (!f) return f;
        const next = structuredClone(f);
        fn(next);
        return next;
      });
      setDirty(true);
    },
    [editable],
  );
  const save = async (): Promise<TextileFlow> => {
    const sent = latest.current!;
    if (!dirty) return sent;
    setSaving(true);
    try {
      const result = await textileApi.save(sent);
      if (latest.current === sent) {
        setFlow(result);
        setDirty(false);
      } else {
        setFlow((current) =>
          current
            ? {
                ...current,
                revision: result.revision,
                updatedAt: result.updatedAt,
              }
            : result,
        );
      }
      return result;
    } catch (e: any) {
      toast(e.message, "error");
      throw e;
    } finally {
      setSaving(false);
    }
  };
  const canExport = editable || !!flow?.allowExport;
  const qtx = async (ids: string[]) => {
    setDownloading(true);
    try {
      const current = editable ? await save() : latest.current!;
      await textileApi.qtx(current, ids, !editable);
      setDownloadIds(null);
      toast("QTX 已下载；接收软件兼容性尚待验证", "success");
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setDownloading(false);
    }
  };
  const action = (sampleId: string, kind: SampleAction) => {
    const sample = latest.current!.samples.find((s) => s.id === sampleId)!;
    if (kind === "sourceRecipe") {
      const source = activeMeasurement(sample)?.source;
      if (!source) return;
      void textileApi.sourceRecipes(source.datasourceId, source.key).then(
        (items) => {
          if (!items.length)
            toast("该色样没有可直接关联的配方明细，可手工录入", "info");
          else setSourceRecipes({ sampleId, items });
        },
        (e) => toast(e.message, "error"),
      );
      return;
    }
    if (kind === "measurement") setMeasure({ sampleId });
    else if (kind === "source") setSourceTarget({ sampleId });
    else if (kind === "recipe") setRecipeId(sampleId);
    else if (kind === "details") setDetailId(sampleId);
    else if (kind === "downstream") setAddSample({ parent: sample });
    else if (kind === "adopt")
      update((f) => {
        f.samples.find((s) => s.id === sampleId)!.adopted = !sample.adopted;
      });
    else if (kind === "qtx") void qtx([sampleId]);
  };
  const nodes = useMemo<SampleNode[]>(() => {
    const order = new Map<string, number>();
    for (const stage of TEXTILE_STAGES) {
      flow?.samples
        .filter((s) => s.stage === stage)
        .sort((a, b) => Number(b.adopted) - Number(a.adopted))
        .forEach((s, i) => order.set(s.id, i));
    }
    return (
      flow?.samples.map((s) => ({
        id: s.id,
        type: "sample",
        position: {
          x: TEXTILE_STAGES.indexOf(s.stage) * 352,
          y: (order.get(s.id) ?? 0) * 630,
        },
        data: { sampleId: s.id },
        draggable: false,
      })) ?? []
    );
  }, [flow?.samples]);
  const edges = useMemo<Edge[]>(
    () =>
      flow?.samples
        .filter((s) => s.parentId)
        .map((s) => ({
          id: `${s.parentId}-${s.id}`,
          source: s.parentId!,
          target: s.id,
          type: "smoothstep",
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: s.adopted ? "#4b8791" : "#a7b3b7",
          },
          style: {
            stroke: s.adopted ? "#4b8791" : "#a7b3b7",
            strokeWidth: s.adopted ? 2 : 1.5,
            strokeDasharray: s.adopted ? undefined : "5 4",
          },
          label: s.adopted ? "沿用" : "备选分支",
          labelStyle: { fontSize: 10, fill: "#6e858c" },
          labelBgStyle: { fill: "#f4f7f7" },
        })) ?? [],
    [flow?.samples],
  );
  if (error)
    return (
      <div className="boot">
        <span>{error}</span>
        <Button onClick={() => nav("/?section=colors")}>返回颜色流程</Button>
      </div>
    );
  if (!flow)
    return (
      <div className="boot">
        <Spinner size={24} />
      </div>
    );
  const standard = activeStandard(flow);
  const selectedRecipe = recipeId
    ? activeRecipe(flow.samples.find((s) => s.id === recipeId)!)
    : null;
  const detail = flow.samples.find((s) => s.id === detailId);
  const publishNow = async (
    allow: boolean,
    visibility: "all" | "users",
    viewers: string[],
  ) => {
    try {
      const saved = await save();
      const result = await textileApi.publish(
        saved,
        allow,
        visibility,
        viewers,
      );
      setFlow({
        ...result,
        allowExport: allow,
        visibility,
        viewerIds: viewers,
      });
      toast("已确认，看板已更新", "success");
    } catch (e: any) {
      toast(e.message, "error");
      throw e;
    }
  };
  const exportRecipe = async (sample: TextileSample) => {
    try {
      const r = activeRecipe(sample);
      if (!r) return;
      download(
        await buildXlsx({
          name: "配方",
          headerRows: 1,
          rows: [
            ["原料", "用量", "单位"],
            ...r.items.map((i) => [i.name, i.amount, i.unit]),
          ],
        }),
        `${safeFileName(sample.name)}-配方.xlsx`,
      );
    } catch (e: any) {
      toast(e.message, "error");
    }
  };
  return (
    <FlowActionsCtx.Provider
      value={{
        flow,
        editable,
        canExport,
        action,
        selectMeasurement: (sampleId, measurementId) =>
          update((f) => {
            f.samples.find((s) => s.id === sampleId)!.activeMeasurementId =
              measurementId;
          }),
        selectRecipe: (sampleId, recipeId) =>
          update((f) => {
            f.samples.find((s) => s.id === sampleId)!.activeRecipeId = recipeId;
          }),
      }}
    >
      <main className="textile-workspace">
        <header className="textile-topbar">
          <Link
            to="/?section=colors"
            onClick={async (e) => {
              if (!dirty) return;
              e.preventDefault();
              if (
                !(await confirmDialog({
                  title: "离开前保存？",
                  body: "当前有未保存的修改。确认后保存并返回列表。",
                  okText: "保存并返回",
                }))
              )
                return;
              try {
                await save();
                nav("/?section=colors");
              } catch {}
            }}
          >
            <ArrowLeft size={17} />
            <Logo size={24} />
          </Link>
          <div className="textile-title">
            <b>{flow.name}</b>
            <small>
              {flow.colorNumber || "未提供色号"}
              <span> / </span>
              {flow.orderNo || "未提供任务号"}
            </small>
          </div>
          {flow.demo && <span className="tag amber">演示数据 · 非实测</span>}
          <span className="grow" />
          {editable && (
            <>
              <span className={cx("textile-save-status", dirty && "dirty")}>
                {saving ? "保存中…" : dirty ? "未保存" : "已保存"}
              </span>
              <Button
                size="sm"
                icon={<Save size={14} />}
                disabled={!dirty || saving}
                onClick={() => void save().catch(() => {})}
              >
                保存
              </Button>
              <Button
                size="sm"
                icon={<Send size={14} />}
                onClick={() => setPublish(true)}
              >
                确认并更新看板
              </Button>
              {
                <Link
                  className="btn btn-default btn-sm"
                  to={`/textile/${flow.id}`}
                  onClick={async (e) => {
                    if (!dirty) return;
                    e.preventDefault();
                    if (
                      !(await confirmDialog({
                        title: "离开前保存？",
                        body: "保存当前修改为草稿后返回看板，确认版本不会改变。",
                        okText: "保存并返回",
                      }))
                    )
                      return;
                    try {
                      await save();
                      nav(`/textile/${flow.id}`);
                    } catch {}
                  }}
                >
                  返回详情看板
                </Link>
              }
            </>
          )}
          {canExport && (
            <Button
              size="sm"
              icon={<Download size={14} />}
              loading={downloading}
              onClick={() =>
                setDownloadIds(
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
        <section className="textile-standard">
          <div
            className="target-color-chip"
            style={{ background: measurementColor(standard) ?? "#e5eaec" }}
          />
          <div className="target-label">
            <small>客户标准样 / 目标色</small>
            <b>{standard?.name || "尚未设置目标色"}</b>
            <span>
              {standard?.conditions.illuminant || "光源未提供"} ·{" "}
              {standard?.conditions.observer || "观察者未提供"}
            </span>
          </div>
          <LabMetrics measurement={standard} />
          {flow.standards.length > 0 && (
            <Select
              value={flow.activeStandardId ?? ""}
              onChange={(v) =>
                update((f) => {
                  f.activeStandardId = v;
                })
              }
              options={flow.standards.map((m, i) => ({
                value: m.id,
                label: `目标色 V${i + 1}`,
              }))}
              disabled={!editable}
            />
          )}
          <span className="grow" />
          <label className="textile-tolerance">
            ΔE00 合格线
            <input
              aria-label="色差合格线"
              type="number"
              min="0"
              step="0.1"
              value={flow.tolerance ?? ""}
              placeholder="未设置"
              disabled={!editable}
              onChange={(e) =>
                update((f) => {
                  f.tolerance =
                    e.target.value === "" ? null : Number(e.target.value);
                })
              }
            />
          </label>
          {editable && (
            <>
              <Button size="sm" onClick={() => setMeasure({ sampleId: null })}>
                {standard ? "新增标准版本" : "设置目标色"}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setSourceTarget({ sampleId: null })}
              >
                从业务库读取
              </Button>
            </>
          )}
        </section>
        <nav className="textile-stage-nav">
          {TEXTILE_STAGES.map((stage, i) => (
            <button
              key={stage}
              onClick={() => {
                const stageNodes = nodes.filter(
                  (n) =>
                    flow.samples.find((s) => s.id === n.id)?.stage === stage,
                );
                if (stageNodes.length)
                  void graph.current?.fitView({
                    nodes: stageNodes,
                    padding: 0.2,
                    maxZoom: 1,
                    duration: 350,
                  });
              }}
            >
              <i>{i + 1}</i>
              {stage}
              <span>
                {flow.samples.filter((s) => s.stage === stage).length}
              </span>
              {i < 5 && <ArrowRight size={13} />}
            </button>
          ))}
          <span className="grow" />
          <IconButton
            label="适应全部流程"
            size="sm"
            onClick={() =>
              void graph.current?.fitView({ padding: 0.08, duration: 350 })
            }
          >
            <Maximize size={15} />
          </IconButton>
          {editable && (
            <Button
              size="sm"
              icon={<Plus size={14} />}
              onClick={() => setAddSample({})}
            >
              新增样本
            </Button>
          )}
        </nav>
        <section className="textile-board">
          <ReactFlow<SampleNode, Edge>
            nodes={nodes}
            edges={edges}
            nodeTypes={NODE_TYPES}
            onInit={(instance) => {
              graph.current = instance;
            }}
            defaultViewport={{ x: 30, y: 20, zoom: 0.78 }}
            minZoom={0.2}
            maxZoom={1.6}
            nodesDraggable={false}
            nodesConnectable={false}
            deleteKeyCode={null}
            proOptions={{ hideAttribution: true }}
          >
            <Background color="#dce5e8" gap={24} />
            <Controls showInteractive={false} />
          </ReactFlow>
          {!flow.samples.length && (
            <div className="textile-board-empty">
              <Palette size={36} />
              <h2>让颜色的每一步，都有迹可循</h2>
              <p>先设置目标色，再从小样开始添加卡片。</p>
              {editable && (
                <Button
                  variant="primary"
                  icon={<Plus size={15} />}
                  onClick={() => setAddSample({})}
                >
                  添加第一张卡片
                </Button>
              )}
            </div>
          )}
          <div className="textile-board-caption">
            拖动画布查看后续阶段 · 滚轮缩放 · 实线为采用路径，虚线为备选分支
          </div>
        </section>
      </main>
      {addSample && (
        <SampleDialog
          flow={flow}
          parent={addSample.parent}
          onClose={() => setAddSample(null)}
          onSave={(s) =>
            update((f) => {
              f.samples.push(s);
            })
          }
        />
      )}
      {measure && (
        <MeasurementDialog
          title={measure.sampleId ? "新增测量记录" : "新增目标色版本"}
          initial={measure.source?.measurement}
          rawReflectance={measure.source?.rawReflectance}
          wavelengthStart={measure.source?.wavelengthStart}
          onClose={() => setMeasure(null)}
          onSave={(m) =>
            update((f) => {
              if (measure.sampleId) {
                const s = f.samples.find((x) => x.id === measure.sampleId)!;
                m.recipeVersionId = s.activeRecipeId;
                s.measurements.push(m);
                s.activeMeasurementId = m.id;
              } else {
                f.standards.push(m);
                f.activeStandardId = m.id;
              }
            })
          }
        />
      )}
      {sourceTarget && (
        <SourcePicker
          onClose={() => setSourceTarget(null)}
          onPick={(source) =>
            setMeasure({ sampleId: sourceTarget.sampleId, source })
          }
        />
      )}
      {sourceRecipes && (
        <Modal
          title="选择业务库配方"
          width={700}
          onClose={() => setSourceRecipes(null)}
        >
          {sourceRecipes.items.map((r) => (
            <div className="measurement-history" key={r.id}>
              <div className="row">
                <b>{r.name}</b>
                <span className="grow" />
                <Button
                  onClick={() => {
                    update((f) => {
                      const s = f.samples.find(
                        (x) => x.id === sourceRecipes.sampleId,
                      )!;
                      s.recipes.push(r);
                      s.activeRecipeId = r.id;
                    });
                    setSourceRecipes(null);
                  }}
                >
                  保存为配方版本
                </Button>
              </div>
              <table className="card-recipe-table">
                <tbody>
                  {r.items.map((i) => (
                    <tr key={i.id}>
                      <td>{i.name}</td>
                      <td>{i.amount ?? "—"}</td>
                      <td>{i.unit || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ))}
        </Modal>
      )}
      {recipeId && (
        <RecipeDialog
          initial={selectedRecipe}
          onClose={() => setRecipeId(null)}
          onSave={(r) =>
            update((f) => {
              const s = f.samples.find((x) => x.id === recipeId)!;
              s.recipes.push(r);
              s.activeRecipeId = r.id;
            })
          }
        />
      )}
      {publish && (
        <PublishFlow
          flow={flow}
          onClose={() => setPublish(false)}
          onPublish={publishNow}
        />
      )}
      {detail && (
        <Modal
          title={`${detail.name} · 全部记录`}
          width={900}
          onClose={() => setDetailId(null)}
          footer={
            <>
              <span className="grow" />
              {canExport && (
                <>
                  <Button onClick={() => void exportRecipe(detail)}>
                    下载当前配方 Excel
                  </Button>
                  <Button
                    onClick={() =>
                      download(
                        new Blob([JSON.stringify(detail, null, 2)], {
                          type: "application/json",
                        }),
                        `${safeFileName(detail.name)}-完整记录.json`,
                      )
                    }
                  >
                    下载完整测量 JSON
                  </Button>
                </>
              )}
              <Button onClick={() => setDetailId(null)}>关闭</Button>
            </>
          }
        >
          {editable && (
            <Field label="样本名称">
              <TextInput
                aria-label="修改样本名称"
                value={detail.name}
                onChange={(e) =>
                  update((f) => {
                    f.samples.find((s) => s.id === detail.id)!.name =
                      e.target.value;
                  })
                }
              />
            </Field>
          )}
          <h3>测量历史 · {detail.measurements.length} 条</h3>
          {!detail.measurements.length && (
            <p className="muted">尚未实测。参考色不作为实测记录。</p>
          )}
          {detail.measurements.map((m) => (
            <div className="measurement-history" key={m.id}>
              <div className="row">
                <b>{m.name}</b>
                <span className="grow" />
                <span className="muted">
                  {m.measuredAt
                    ? new Date(m.measuredAt).toLocaleString()
                    : "测量时间未提供"}
                  {m.id === detail.activeMeasurementId ? " · 当前采用" : ""}
                </span>
              </div>
              <LabMetrics measurement={m} />
              <SpectralPlot points={m.spectrum} standard={standard?.spectrum} />
              <MeasurementConditions measurement={m} />
            </div>
          ))}
          <h3>配方历史 · {detail.recipes.length} 个版本</h3>
          {detail.recipes.map((r) => (
            <div className="measurement-history" key={r.id}>
              <b>
                {r.name}
                {r.id === detail.activeRecipeId ? " · 当前采用" : ""}
              </b>
              <table className="card-recipe-table">
                <thead>
                  <tr>
                    <th>原料名称</th>
                    <th>用量</th>
                    <th>单位</th>
                  </tr>
                </thead>
                <tbody>
                  {r.items.map((i) => (
                    <tr key={i.id}>
                      <td>{i.name}</td>
                      <td>{i.amount ?? "—"}</td>
                      <td>{i.unit || "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="muted">{r.note}</p>
            </div>
          ))}
        </Modal>
      )}
      {downloadIds && (
        <Modal
          title="下载光谱 QTX"
          onClose={() => setDownloadIds(null)}
          footer={
            <>
              <Button onClick={() => setDownloadIds(null)}>取消</Button>
              <Button
                variant="primary"
                disabled={!downloadIds.length}
                loading={downloading}
                onClick={() => void qtx(downloadIds)}
              >
                下载 QTX
              </Button>
            </>
          }
        >
          <p>选择当前采用的测量记录。没有实测光谱的方案不会导出。</p>
          <div className="qtx-sample-list">
            {flow.samples.map((s) => {
              const m = activeMeasurement(s);
              return (
                <Checkbox
                  key={s.id}
                  checked={downloadIds.includes(s.id)}
                  onChange={(on) => {
                    if (!m?.spectrum.length) return;
                    setDownloadIds(
                      on
                        ? [...downloadIds, s.id]
                        : downloadIds.filter((id) => id !== s.id),
                    );
                  }}
                >
                  {s.stage} · {s.name}
                  {!m?.spectrum.length ? "（无实测光谱）" : ""}
                </Checkbox>
              );
            })}
          </div>
          <p className="muted">
            软件兼容待验证。QTX 内使用样本编号作为 ASCII
            名称；测量时间未提供时使用记录创建时间。完整条件可从记录详情下载
            JSON。
          </p>
        </Modal>
      )}
    </FlowActionsCtx.Provider>
  );
}
