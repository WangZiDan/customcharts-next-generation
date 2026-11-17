import { Fragment, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  ArrowRight,
  ChevronDown,
  ChevronRight,
  ClipboardList,
  Database,
  FlaskConical,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import {
  ORDER_KIND_LABEL,
  orderState,
  type FlowContext,
  type OrderLine,
  type OrderView,
  type TextileOrder,
} from "../../../shared/orders.ts";
import { textileId } from "../../../shared/textile.ts";
import type { DataSource } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { useAuth } from "../auth.tsx";
import {
  Button,
  Empty,
  Field,
  Modal,
  Select,
  Spinner,
  TextInput,
  toast,
} from "../ui.tsx";
import { orderApi } from "./orders-api.ts";
import "../styles/orders.css";

const newLine = (): OrderLine => ({
  id: textileId("line"),
  sourceKey: null,
  colorNumberId: null,
  lineNo: "",
  colorNo: "",
  colorName: "",
  material: "",
  quantity: null,
  unit: "",
  dueDate: null,
});
const blank = (): TextileOrder => ({
  id: textileId("order"),
  revision: 0,
  kind: "production",
  orderNo: "",
  customer: "",
  dueDate: null,
  source: null,
  relatedOrderId: null,
  relatedSourceKey: null,
  demo: false,
  updatedAt: new Date().toISOString(),
  lines: [newLine()],
});
export function OrderForm({
  order,
  all,
  onClose,
  onSaved,
}: {
  order: TextileOrder;
  all: TextileOrder[];
  onClose(): void;
  onSaved(order: TextileOrder): void;
}) {
  const [value, setValue] = useState(() => structuredClone(order));
  const [busy, setBusy] = useState(false);
  const patch = (id: string, p: Partial<OrderLine>) =>
    setValue((v) => ({
      ...v,
      lines: v.lines.map((l) => (l.id === id ? { ...l, ...p } : l)),
    }));
  const save = async () => {
    if (!value.orderNo.trim()) return toast("请输入订单号", "error");
    setBusy(true);
    try {
      const saved = await orderApi.save(value);
      onSaved(saved);
    } catch (e: any) {
      toast(e.message, "error");
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title={order.revision ? "订单与色号明细" : "新建订单"}
      width={1080}
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" loading={busy} onClick={() => void save()}>
            保存订单
          </Button>
        </>
      }
    >
      {value.source && (
        <p className="muted">
          业务库订单快照，重新读取会更新来源字段；已有批次与测色历史保留。
        </p>
      )}
      <div className="order-form-grid">
        <Field label="订单类型">
          <Select
            value={value.kind}
            disabled={!!value.source}
            onChange={(kind) =>
              setValue((v) => ({ ...v, kind: kind as TextileOrder["kind"] }))
            }
            options={[
              { value: "production", label: "生产订单" },
              { value: "sample", label: "打样单" },
              ...(value.kind === "unlinked"
                ? [{ value: "unlinked", label: "待关联任务" }]
                : []),
            ]}
          />
        </Field>
        <Field label="订单号">
          <TextInput
            aria-label="订单号"
            value={value.orderNo}
            onChange={(e) =>
              setValue((v) => ({ ...v, orderNo: e.target.value }))
            }
          />
        </Field>
        <Field label="客户">
          <TextInput
            aria-label="客户"
            value={value.customer}
            onChange={(e) =>
              setValue((v) => ({ ...v, customer: e.target.value }))
            }
          />
        </Field>
        <Field label="订单交期">
          <TextInput
            aria-label="订单交期"
            type="date"
            value={value.dueDate ?? ""}
            onChange={(e) =>
              setValue((v) => ({ ...v, dueDate: e.target.value || null }))
            }
          />
        </Field>
        <Field label="关联订单">
          <Select
            value={value.relatedOrderId ?? ""}
            onChange={(id) =>
              setValue((v) => ({ ...v, relatedOrderId: id || null }))
            }
            options={[
              { value: "", label: "未关联" },
              ...all
                .filter((o) => o.id !== value.id)
                .map((o) => ({
                  value: o.id,
                  label: `${ORDER_KIND_LABEL[o.kind]} · ${o.orderNo || "未提供单号"}`,
                })),
            ]}
          />
        </Field>
      </div>
      <div className="section-title">
        <b>色号子订单</b>
        <Button
          size="sm"
          icon={<Plus size={14} />}
          onClick={() =>
            setValue((v) => ({ ...v, lines: [...v.lines, newLine()] }))
          }
        >
          增加色号
        </Button>
      </div>
      <div className="order-table-wrap">
        <table className="order-table order-input-table">
          <thead>
            <tr>
              {[
                "行号",
                "色号",
                "颜色名称",
                "布种／面料",
                "数量",
                "单位",
                "交期",
                "",
              ].map((s, i) => (
                <th key={i}>{s}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {value.lines.map((l, i) => (
              <tr key={l.id}>
                <td>
                  <TextInput
                    aria-label={`明细${i + 1}行号`}
                    value={l.lineNo}
                    onChange={(e) => patch(l.id, { lineNo: e.target.value })}
                  />
                </td>
                <td>
                  <TextInput
                    aria-label={`明细${i + 1}色号`}
                    value={l.colorNo}
                    onChange={(e) => patch(l.id, { colorNo: e.target.value })}
                  />
                </td>
                <td>
                  <TextInput
                    aria-label={`明细${i + 1}颜色名称`}
                    value={l.colorName}
                    onChange={(e) => patch(l.id, { colorName: e.target.value })}
                  />
                </td>
                <td>
                  <TextInput
                    aria-label={`明细${i + 1}面料`}
                    value={l.material}
                    onChange={(e) => patch(l.id, { material: e.target.value })}
                  />
                </td>
                <td>
                  <TextInput
                    aria-label={`明细${i + 1}数量`}
                    type="number"
                    min="0"
                    value={l.quantity ?? ""}
                    onChange={(e) =>
                      patch(l.id, {
                        quantity:
                          e.target.value === "" ? null : Number(e.target.value),
                      })
                    }
                  />
                </td>
                <td>
                  <TextInput
                    aria-label={`明细${i + 1}单位`}
                    value={l.unit}
                    onChange={(e) => patch(l.id, { unit: e.target.value })}
                  />
                </td>
                <td>
                  <TextInput
                    aria-label={`明细${i + 1}交期`}
                    type="date"
                    value={l.dueDate ?? ""}
                    onChange={(e) =>
                      patch(l.id, { dueDate: e.target.value || null })
                    }
                  />
                </td>
                <td>
                  {!order.lines.some((o) => o.id === l.id) &&
                    value.lines.length > 1 && (
                      <Button
                        size="sm"
                        onClick={() =>
                          setValue((v) => ({
                            ...v,
                            lines: v.lines.filter((n) => n.id !== l.id),
                          }))
                        }
                      >
                        移除
                      </Button>
                    )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="muted">
        同色号的不同布种分别建行；数量和单位未知时留空。批次／缸次在明细下单独管理。
      </p>
    </Modal>
  );
}

export function BatchDialog({
  order,
  line,
  onClose,
  onCreated,
}: {
  order: TextileOrder;
  line: OrderLine & { batches?: OrderView["lines"][number]["batches"] };
  onClose(): void;
  onCreated(id: string): void;
}) {
  const [batch, setBatch] = useState(""),
    [purpose, setPurpose] = useState<"normal" | "repair">("normal"),
    [parent, setParent] = useState(""),
    [busy, setBusy] = useState(false);
  return (
    <Modal
      title="新增批次／缸次"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!batch.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                const f = await orderApi.batch(
                  order,
                  line.id,
                  batch,
                  purpose,
                  parent || null,
                );
                onCreated(f.id);
              } catch (e: any) {
                toast(e.message, "error");
              } finally {
                setBusy(false);
              }
            }}
          >
            创建并维护
          </Button>
        </>
      }
    >
      <p>
        {order.orderNo} / {line.colorNo || "未提供色号"} /{" "}
        {line.material || "未提供布种"}
      </p>
      <Field label="批次／缸次">
        <TextInput
          aria-label="批次／缸次"
          autoFocus
          value={batch}
          onChange={(e) => setBatch(e.target.value)}
          placeholder="例如：首缸、第二缸、返修一次"
        />
      </Field>
      <Field label="任务类型">
        <Select
          value={purpose}
          onChange={(v) => setPurpose(v as typeof purpose)}
          options={[
            { value: "normal", label: "正常生产／打样" },
            { value: "repair", label: "返修／重做" },
          ]}
        />
      </Field>
      <Field label="来源批次">
        <Select
          value={parent}
          onChange={setParent}
          options={[
            { value: "", label: "暂无明确关联" },
            ...(line.batches ?? []).map((b) => ({
              value: b.flowId,
              label: b.batch,
            })),
          ]}
        />
      </Field>
      <p className="muted">
        新批次单独保存测量和配方。来源关系只记录明确关联，不复制上游实测值。
      </p>
    </Modal>
  );
}

export function LinkOrderDialog({
  flowId,
  context,
  onClose,
  onSaved,
}: {
  flowId: string;
  context: FlowContext | null;
  onClose(): void;
  onSaved(): void;
}) {
  const [orders, setOrders] = useState<OrderView[]>([]),
    [orderId, setOrder] = useState(""),
    [lineId, setLine] = useState(""),
    [batch, setBatch] = useState(context?.link.batch ?? ""),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    orderApi.list().then(setOrders, (e) => toast(e.message, "error"));
  }, []);
  const order = orders.find((o) => o.id === orderId);
  return (
    <Modal
      title="关联订单明细"
      onClose={onClose}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button
            variant="primary"
            loading={busy}
            disabled={!lineId || !batch.trim()}
            onClick={async () => {
              setBusy(true);
              try {
                await orderApi.link(
                  flowId,
                  lineId,
                  batch,
                  context?.link.purpose ?? "normal",
                  null,
                );
                onSaved();
              } catch (e: any) {
                toast(e.message, "error");
              } finally {
                setBusy(false);
              }
            }}
          >
            确认关联
          </Button>
        </>
      }
    >
      <Field label="订单">
        <Select
          value={orderId}
          onChange={(id) => {
            setOrder(id);
            setLine("");
          }}
          options={[
            { value: "", label: "选择订单" },
            ...orders
              .filter((o) => o.kind !== "unlinked")
              .map((o) => ({
                value: o.id,
                label: `${o.orderNo} · ${o.customer || "客户未提供"}`,
              })),
          ]}
        />
      </Field>
      <Field label="色号子订单">
        <Select
          value={lineId}
          onChange={setLine}
          options={[
            { value: "", label: "选择明细" },
            ...(order?.lines ?? []).map((l) => ({
              value: l.id,
              label: `${l.lineNo || "—"} · ${l.colorNo || "色号未提供"} · ${l.material || "面料未提供"}`,
            })),
          ]}
        />
      </Field>
      <Field label="批次／缸次">
        <TextInput
          aria-label="关联批次名称"
          value={batch}
          onChange={(e) => setBatch(e.target.value)}
        />
      </Field>
      <p className="muted">
        需要先在订单中心创建或导入订单。已有后续批次时，请先核对来源关系再更换归属。
      </p>
    </Modal>
  );
}

function ImportOrder({
  onClose,
  onSaved,
}: {
  onClose(): void;
  onSaved(order: TextileOrder): void;
}) {
  const [sources, setSources] = useState<DataSource[]>([]),
    [ds, setDs] = useState(""),
    [kind, setKind] = useState("production"),
    [q, setQ] = useState(""),
    [items, setItems] = useState<
      Awaited<ReturnType<typeof orderApi.sources>>["items"]
    >([]),
    [next, setNext] = useState<string | null>(null),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  useEffect(() => {
    api.dataSources().then(
      (s) => {
        setSources(s);
        setDs(s[0]?.id ?? "");
      },
      (e) => setError(e.message),
    );
  }, []);
  const search = async (after = "") => {
    setBusy(true);
    setError("");
    try {
      const r = await orderApi.sources(ds, kind, q, after);
      setItems(r.items);
      setNext(r.next);
    } catch (e: any) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <Modal
      title="从业务库导入订单"
      width={820}
      onClose={onClose}
      footer={<Button onClick={onClose}>关闭</Button>}
    >
      <div className="order-form-grid">
        <Field label="数据源">
          <Select
            value={ds}
            onChange={(v) => {
              setDs(v);
              setItems([]);
              setNext(null);
            }}
            options={sources.map((s) => ({ value: s.id, label: s.name }))}
          />
        </Field>
        <Field label="订单类型">
          <Select
            value={kind}
            onChange={(v) => {
              setKind(v);
              setItems([]);
              setNext(null);
            }}
            options={[
              { value: "production", label: "生产订单" },
              { value: "sample", label: "打样单" },
            ]}
          />
        </Field>
      </div>
      <form
        className="order-filters"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
      >
        <TextInput
          aria-label="来源订单搜索"
          placeholder="搜索来源订单号"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Button type="submit" variant="primary" disabled={!ds} loading={busy}>
          查询
        </Button>
      </form>
      {error && (
        <p role="alert" className="order-error">
          {error}
        </p>
      )}
      <table className="order-table">
        <thead>
          <tr>
            <th>订单号</th>
            <th>客户</th>
            <th>交期</th>
            <th />
          </tr>
        </thead>
        <tbody>
          {items.map((o) => (
            <tr key={o.key}>
              <td>{o.orderNo || "未提供"}</td>
              <td>{o.customer || "导入后读取"}</td>
              <td>{o.dueDate ?? "未提供"}</td>
              <td>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={async () => {
                    setBusy(true);
                    try {
                      onSaved(await orderApi.import(ds, kind, o.key));
                    } catch (e: any) {
                      setError(e.message);
                    } finally {
                      setBusy(false);
                    }
                  }}
                >
                  导入／更新
                </Button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {next && (
        <Button size="sm" disabled={busy} onClick={() => void search(next)}>
          下一页
        </Button>
      )}
      <p className="muted">
        只读来源库，仅把所选订单及明细存入本工具。重复导入更新同一订单，保留批次和历史；阶段和生产卡关联由编辑者确认。
      </p>
    </Modal>
  );
}

export function OrderCenter() {
  const { user } = useAuth(),
    editor = user?.role === "editor",
    nav = useNavigate();
  const [params, setParams] = useSearchParams();
  const [orders, setOrders] = useState<OrderView[] | null>(null),
    [error, setError] = useState(""),
    [q, setQ] = useState(""),
    [kind, setKind] = useState("all"),
    [state, setState] = useState("all"),
    [page, setPage] = useState(0),
    [editing, setEditing] = useState<TextileOrder | null>(null),
    [importing, setImporting] = useState(false),
    [busy, setBusy] = useState(false),
    [adding, setAdding] = useState<{
      order: OrderView;
      line: OrderView["lines"][number];
    } | null>(null);
  const expanded = params.get("order");
  const expand = (id: string) => {
    const p = new URLSearchParams(params);
    p.set("section", "orders");
    p.get("order") === id ? p.delete("order") : p.set("order", id);
    setParams(p);
  };
  const reload = async () => {
    try {
      setOrders(await orderApi.list());
      setError("");
    } catch (e: any) {
      setError(e.message);
    }
  };
  useEffect(() => {
    void reload();
    const timer = setInterval(() => void reload(), 30000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => setPage(0), [q, kind, state]);
  const filtered = useMemo(
    () =>
      (orders ?? []).filter((o) => {
        const s = orderState(o),
          text = [
            o.orderNo,
            o.customer,
            ...o.lines.flatMap((l) => [l.colorNo, l.colorName, l.material]),
          ]
            .join(" ")
            .toLowerCase();
        return (
          (kind === "all" || o.kind === kind) &&
          (!q || text.includes(q.toLowerCase())) &&
          (state === "all" ||
            (state === "需关注"
              ? s.attention
              : state === "pending"
                ? ["待确认", "待关联"].includes(s.state)
                : s.state === state))
        );
      }),
    [orders, q, kind, state],
  );
  const saved = (o: TextileOrder) => {
    setEditing(null);
    setImporting(false);
    void reload();
    const p = new URLSearchParams(params);
    p.set("section", "orders");
    p.set("order", o.id);
    setParams(p);
    toast("订单已保存", "success");
  };
  return (
    <div className="orders-center">
      <div className="panel-heading">
        <div>
          <div className="order-eyebrow">TEXTILE WORKSPACE</div>
          <h1>订单中心</h1>
          <p className="muted">从订单到色号，再到每一缸的颜色与配方。</p>
        </div>
        <div className="row">
          <Button
            size="sm"
            icon={<RefreshCw size={14} />}
            onClick={() => void reload()}
          >
            刷新
          </Button>
          {editor && (
            <>
              <Button
                size="sm"
                icon={<FlaskConical size={14} />}
                loading={busy}
                onClick={async () => {
                  setBusy(true);
                  try {
                    saved(await orderApi.demo());
                  } catch (e: any) {
                    toast(e.message, "error");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                创建演示订单
              </Button>
              <Button
                size="sm"
                icon={<Database size={14} />}
                onClick={() => setImporting(true)}
              >
                导入订单
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon={<Plus size={14} />}
                onClick={() => setEditing(blank())}
              >
                新建订单
              </Button>
            </>
          )}
        </div>
      </div>
      <div className="order-kpis">
        {[
          { label: "全部订单", value: "all", count: orders?.length ?? 0 },
          {
            label: "进行中",
            value: "进行中",
            count:
              orders?.filter((o) => orderState(o).state === "进行中").length ??
              0,
          },
          {
            label: "需关注",
            value: "需关注",
            count: orders?.filter((o) => orderState(o).attention).length ?? 0,
          },
          {
            label: "待确认／关联",
            value: "pending",
            count:
              orders?.filter((o) =>
                ["待确认", "待关联"].includes(orderState(o).state),
              ).length ?? 0,
          },
        ].map((k) => (
          <button
            key={k.label}
            className={state === k.value ? "active" : ""}
            onClick={() => {
              setState(k.value);
              setKind("all");
            }}
          >
            <span>{k.label}</span>
            <strong>{k.count}</strong>
          </button>
        ))}
      </div>
      <div className="order-filters">
        <Search size={16} />
        <TextInput
          aria-label="搜索订单"
          placeholder="搜索订单、客户、色号或面料"
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <Select
          value={kind}
          onChange={setKind}
          options={[
            { value: "all", label: "全部类型" },
            ...Object.entries(ORDER_KIND_LABEL).map(([value, label]) => ({
              value,
              label,
            })),
          ]}
        />
        <Select
          value={state}
          onChange={setState}
          options={[
            "all",
            "进行中",
            "需关注",
            "pending",
            "待确认",
            "待关联",
            "有成品样",
          ].map((s) => ({
            value: s,
            label:
              s === "all" ? "全部状态" : s === "pending" ? "待确认／关联" : s,
          }))}
        />
        <span className="muted">{filtered.length} 个订单</span>
      </div>
      {error && (
        <p role="alert" className="order-error">
          {error}
          <Button size="sm" onClick={() => void reload()}>
            重试
          </Button>
        </p>
      )}
      {!orders ? (
        <Spinner />
      ) : !filtered.length ? (
        <Empty
          icon={<ClipboardList size={24} />}
          title={
            q || kind !== "all" || state !== "all"
              ? "没有符合条件的订单"
              : "还没有订单"
          }
        >
          <p>
            {editor
              ? "新建订单、导入业务库订单，或创建演示订单开始查看。"
              : "发布给你的订单看板会显示在这里。"}
          </p>
        </Empty>
      ) : (
        <div className="order-table-wrap">
          <table className="order-table order-parent-table">
            <thead>
              <tr>
                <th>订单／类型</th>
                <th>客户</th>
                <th>色号明细</th>
                <th>交期</th>
                <th>进度</th>
                <th>关注事项</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {filtered.slice(page * 20, (page + 1) * 20).map((o) => {
                const s = orderState(o),
                  batches = o.lines.flatMap((l) => l.batches),
                  done = o.lines.filter(
                    (l) =>
                      l.batches.length &&
                      l.batches.every(
                        (b) => b.confirmed && b.hasFinishedSample,
                      ),
                  ).length;
                return (
                  <Fragment key={o.id}>
                    <tr className={expanded === o.id ? "expanded" : ""}>
                      <td>
                        <button
                          className="order-expand"
                          aria-expanded={expanded === o.id}
                          onClick={() => expand(o.id)}
                        >
                          {expanded === o.id ? (
                            <ChevronDown size={16} />
                          ) : (
                            <ChevronRight size={16} />
                          )}
                          <span>
                            <b>{o.orderNo || "未提供单号"}</b>
                            <small>
                              {ORDER_KIND_LABEL[o.kind]}
                              {o.demo ? " · 演示数据" : ""}
                            </small>
                          </span>
                        </button>
                      </td>
                      <td>{o.customer || "未提供"}</td>
                      <td>
                        <b>{o.lines.length}</b> 个色号明细
                      </td>
                      <td>{o.dueDate ?? "未提供"}</td>
                      <td>
                        <span className="order-status">{s.state}</span>
                        <small className="order-cell-note">
                          {done}/{o.lines.length} 明细已有成品样 ·{" "}
                          {batches.length} 批次
                        </small>
                      </td>
                      <td>
                        {s.overdue && (
                          <span className="tag amber">交期待核对</span>
                        )}
                        {batches.some((b) => b.attention) && (
                          <span className="tag red">色差超限</span>
                        )}
                        {batches.some((b) => b.purpose === "repair") && (
                          <span className="tag amber">含返修</span>
                        )}
                        {!s.attention && <span className="muted">—</span>}
                      </td>
                      <td>
                        {editor && (
                          <Button
                            size="sm"
                            variant="ghost"
                            onClick={() => setEditing(o)}
                          >
                            维护
                          </Button>
                        )}
                      </td>
                    </tr>
                    {expanded === o.id && (
                      <tr className="order-child-container">
                        <td colSpan={7}>
                          <div className="order-child-heading">
                            <b>色号子订单</b>
                            <span className="muted">按明细和布种独立追踪</span>
                            <span className="grow" />
                            {o.relatedOrderId && (
                              <button
                                className="textile-text-button"
                                onClick={() => expand(o.relatedOrderId!)}
                              >
                                查看关联订单
                              </button>
                            )}
                            {o.source && editor && (
                              <Button
                                size="sm"
                                icon={<RefreshCw size={12} />}
                                onClick={async () => {
                                  try {
                                    saved(
                                      await orderApi.import(
                                        o.source!.datasourceId,
                                        o.source!.kind,
                                        o.source!.key,
                                      ),
                                    );
                                  } catch (e: any) {
                                    toast(e.message, "error");
                                  }
                                }}
                              >
                                重新读取来源
                              </Button>
                            )}
                          </div>
                          <table className="order-table order-child-table">
                            <thead>
                              <tr>
                                <th>行号</th>
                                <th>色号／颜色</th>
                                <th>布种／面料</th>
                                <th>订单数量</th>
                                <th>明细交期</th>
                                <th>批次与当前阶段</th>
                                <th>详情</th>
                              </tr>
                            </thead>
                            <tbody>
                              {o.lines.map((l) => (
                                <tr key={l.id}>
                                  <td>{l.lineNo || "—"}</td>
                                  <td>
                                    <div className="order-color-cell">
                                      <i
                                        style={{
                                          background:
                                            l.batches.find((b) => b.color)
                                              ?.color ?? "#e8edef",
                                        }}
                                      />
                                      <span>
                                        <b>{l.colorNo || "未提供色号"}</b>
                                        <small>
                                          {l.colorName || "颜色名称未提供"}
                                        </small>
                                        {l.sourceMissing && (
                                          <span className="tag amber">
                                            来源明细待核对
                                          </span>
                                        )}
                                      </span>
                                    </div>
                                  </td>
                                  <td>{l.material || "未提供"}</td>
                                  <td>
                                    {l.quantity ?? "—"} {l.unit || ""}
                                  </td>
                                  <td>{l.dueDate ?? o.dueDate ?? "未提供"}</td>
                                  <td>
                                    {l.batches.length ? (
                                      l.batches.map((b) => (
                                        <Link
                                          className="order-batch-tag"
                                          key={b.flowId}
                                          to={`/textile/${b.flowId}`}
                                        >
                                          {b.batch} ·{" "}
                                          {b.confirmed ? b.stage : "待确认"}
                                          {b.attention ? " · 超差" : ""}
                                        </Link>
                                      ))
                                    ) : (
                                      <span className="muted">
                                        待关联／建立批次
                                      </span>
                                    )}
                                  </td>
                                  <td>
                                    <div className="row">
                                      {l.batches.length > 0 && (
                                        <Link
                                          className="btn btn-primary btn-sm"
                                          to={`/textile/${l.batches[0]!.flowId}`}
                                        >
                                          详情 <ArrowRight size={12} />
                                        </Link>
                                      )}
                                      {editor && (
                                        <Button
                                          size="sm"
                                          onClick={() =>
                                            setAdding({ order: o, line: l })
                                          }
                                        >
                                          新增批次
                                        </Button>
                                      )}
                                    </div>
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      {filtered.length > 20 && (
        <div className="order-pagination">
          <Button
            size="sm"
            disabled={page === 0}
            onClick={() => setPage((p) => p - 1)}
          >
            上一页
          </Button>
          <span>
            {Math.min(page + 1, Math.ceil(filtered.length / 20))} /{" "}
            {Math.ceil(filtered.length / 20)}
          </span>
          <Button
            size="sm"
            disabled={(page + 1) * 20 >= filtered.length}
            onClick={() => setPage((p) => p + 1)}
          >
            下一页
          </Button>
        </div>
      )}
      <p className="order-footnote">
        每30秒检查最新确认进展。“有成品样”表示已记录成品实测，不代表全部质量项目通过；不同单位的数量不合计。
      </p>
      {editing && (
        <OrderForm
          order={editing}
          all={orders ?? []}
          onClose={() => setEditing(null)}
          onSaved={saved}
        />
      )}
      {importing && (
        <ImportOrder onClose={() => setImporting(false)} onSaved={saved} />
      )}
      {adding && (
        <BatchDialog
          {...adding}
          onClose={() => setAdding(null)}
          onCreated={(id) => nav(`/textile/${id}/edit`)}
        />
      )}
    </div>
  );
}

export function DashboardCatalog() {
  const [orders, setOrders] = useState<OrderView[] | null>(null),
    [error, setError] = useState("");
  useEffect(() => {
    orderApi.list().then(setOrders, (e) => setError(e.message));
  }, []);
  const items = orders?.flatMap((o) =>
    o.lines.flatMap((l) =>
      l.batches.filter((b) => b.confirmed).map((b) => ({ o, l, b })),
    ),
  );
  return (
    <section className="dashboard-catalog">
      <div className="panel-heading">
        <div>
          <h1>颜色看板</h1>
          <p className="muted">
            已确认发布的订单色号，直接查看每一批的颜色进展。
          </p>
        </div>
        <Link className="btn btn-default" to="/?section=orders">
          进入订单中心 <ArrowRight size={14} />
        </Link>
      </div>
      {error ? (
        <p role="alert">{error}</p>
      ) : !items ? (
        <Spinner />
      ) : !items.length ? (
        <p className="muted">暂无已确认看板，请从订单中心建立色号任务。</p>
      ) : (
        <div className="dashboard-catalog-grid">
          {items.map(({ o, l, b }) => (
            <Link
              key={b.flowId}
              className="dashboard-tile"
              to={`/textile/${b.flowId}`}
            >
              <div
                className="dashboard-tile-color"
                style={{ background: b.color ?? "#dce7e7" }}
              />
              <div>
                <small>
                  {o.orderNo} · {b.batch}
                  {o.demo ? " · 演示" : ""}
                </small>
                <h3>
                  {l.colorNo || "未提供色号"} {l.colorName}
                </h3>
                <p>
                  {b.stage} <span>· {b.quality}</span>
                </p>
                <span className="muted">{o.customer || "客户未提供"}</span>
              </div>
              <ArrowRight size={16} />
            </Link>
          ))}
        </div>
      )}
    </section>
  );
}
