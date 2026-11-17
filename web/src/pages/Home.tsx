import { useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  ChartColumn,
  Copy,
  Database,
  Ellipsis,
  Eye,
  FilePlus2,
  Pencil,
  Plus,
  Search,
  Trash2,
} from "lucide-react";
import type {
  DataSource,
  ReportSummary,
  ReportFull,
} from "../../../shared/types.ts";
import { AccountPermissionsDialog } from "./AccountPermissions.tsx";
import { api } from "../api.ts";
import { useListLoad } from "../list-load.ts";
import { useAuth } from "../auth.tsx";
import {
  Button,
  Checkbox,
  Dropdown,
  Empty,
  Field,
  IconButton,
  MenuDivider,
  MenuItem,
  Modal,
  Spinner,
  TextInput,
  confirmDialog,
  cx,
  toast,
} from "../ui.tsx";
import {
  DataSourceDialog,
  DataSourcesPanel,
  KindBadge,
  dsSummary,
} from "./DataSources.tsx";
import { UsersPanel } from "./Users.tsx";

export function fmtTime(iso: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  const diff = Date.now() - d.getTime();
  if (diff < 60_000) return "刚刚";
  if (diff < 3_600_000) return `${Math.floor(diff / 60_000)} 分钟前`;
  const pad = (n: number) => String(n).padStart(2, "0");
  const hm = `${pad(d.getHours())}:${pad(d.getMinutes())}`;
  const today = new Date();
  if (d.toDateString() === today.toDateString()) return `今天 ${hm}`;
  if (d.getFullYear() === today.getFullYear())
    return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`;
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const THUMB_COLORS = [
  "#2a78d6",
  "#1baf7a",
  "#eb6834",
  "#eda100",
  "#6250d6",
  "#e87ba4",
];

/** 每个看板一张固定的小插图（由 id 决定样子，不含任何数据） */
function Thumb({ id }: { id: string }) {
  const art = useMemo(() => {
    let h = 2166136261;
    for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619);
    const rnd = () => {
      h ^= h << 13;
      h ^= h >>> 17;
      h ^= h << 5;
      return ((h >>> 0) % 1000) / 1000;
    };
    const color = THUMB_COLORS[Math.floor(rnd() * THUMB_COLORS.length)]!;
    const second = THUMB_COLORS[Math.floor(rnd() * THUMB_COLORS.length)]!;
    const bars = Array.from({ length: 9 }, () => 14 + rnd() * 50);
    const line = Array.from(
      { length: 9 },
      (_v, i) => `${14 + i * 21.5},${22 + rnd() * 36}`,
    ).join(" ");
    return { color, second, bars, line };
  }, [id]);
  return (
    <svg
      viewBox="0 0 200 96"
      className="thumb"
      preserveAspectRatio="none"
      aria-hidden
    >
      {art.bars.map((b, i) => (
        <rect
          key={i}
          x={8 + i * 21.5}
          y={88 - b}
          width="12"
          height={b}
          rx="3"
          fill={art.color}
          opacity={0.22 + (i % 3) * 0.12}
        />
      ))}
      <polyline
        points={art.line}
        fill="none"
        stroke={art.second}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        opacity="0.85"
      />
    </svg>
  );
}

export function NewReportDialog({ onClose }: { onClose: () => void }) {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const { data: sources, loading: sourcesLoading, error: sourcesError, load: loadSources } = useListLoad<DataSource>();
  const [picked, setPicked] = useState("");
  const [creating, setCreating] = useState(false);
  const [newSource, setNewSource] = useState(false);
  const [template, setTemplate] = useState("");

  const load = async (select?: string) => {
    const list = await loadSources(api.dataSources);
    if (!list) return;
    setPicked((current) => {
      if (select && list.some((source) => source.id === select)) return select;
      if (list.some((source) => source.id === current)) return current;
      return list.find((source) => source.category !== "system")?.id || list[0]?.id || "";
    });
  };
  useEffect(() => void load(), []);

  const create = async () => {
    setCreating(true);
    try {
      const r = await api.createReport({
        name: name.trim() || "未命名看板",
        datasourceId: picked,
        template: picked === "builtin_textile" ? template || undefined : undefined,
      });
      nav(`/edit/${r.id}`);
    } catch (e: any) {
      toast(e.message, "error");
      setCreating(false);
    }
  };

  return (
    <Modal
      title="新建看板"
      onClose={onClose}
      width={560}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button
            variant="primary"
            onClick={create}
            loading={creating}
            disabled={!picked || sourcesLoading || !!sourcesError}
          >
            {picked === "builtin_textile" ? "创建并设计" : "下一步：选表"}
          </Button>
        </>
      }
    >
      <Field label="看板名称">
        <TextInput
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="未命名看板"
          autoFocus
        />
      </Field>
      {picked === "builtin_textile" && (
        <Field label="初始内容">
          <select className="input" aria-label="初始内容" value={template} onChange={(e) => setTemplate(e.target.value)}>
            <option value="">空白看板</option>
            <option value="textile-operations">纺织订单与色彩品质驾驶舱（靛蓝，可编辑）</option>
            <option value="color-flow">订单、颜色卡片、测量历史示例</option>
          </select>
          {template === "textile-operations" && <p className="muted" style={{ marginTop: 8, fontSize: 12 }}>
            包含工厂总览、订单明细、色样档案和测量历史。连接已有纺织数据，创建后可自由调整布局与配色。
          </p>}
        </Field>
      )}
      <div className="field">
        <div className="row">
          <span className="field-label grow">数据从哪里来</span>
          <Button
            size="sm"
            variant="ghost"
            icon={<Plus size={13} />}
            onClick={() => setNewSource(true)}
          >
            新建数据源
          </Button>
        </div>
        {sourcesError && (
          <div className="banner error" role="alert">
            <span className="grow">数据源加载失败：{sourcesError}{sources ? "。仍显示上次加载的列表，请重试后继续。" : ""}</span>
            <Button size="sm" loading={sourcesLoading} onClick={() => void load()}>重试</Button>
          </div>
        )}
        {!sources ? (sourcesLoading ? (
          <div className="page-loading">
            <Spinner />
          </div>
        ) : null) : !sources.length ? (
          <Empty icon={<Database size={22} />} title="还没有数据源">
            <Button
              variant="primary"
              icon={<Plus size={14} />}
              onClick={() => setNewSource(true)}
            >
              连接一个数据库
            </Button>
          </Empty>
        ) : (
          <div className="pick-list">
            {sources.map((d) => (
              <button
                key={d.id}
                type="button"
                className={cx("pick-item", picked === d.id && "active")}
                onClick={() => setPicked(d.id)}
              >
                <Database size={16} />
                <span className="grow">
                  <span className="pick-title">{d.name}</span>
                  <span className="pick-sub ellipsis">{dsSummary(d)}</span>
                </span>
                <KindBadge kind={d.kind} />
              </button>
            ))}
          </div>
        )}
      </div>
      {newSource && (
        <DataSourceDialog
          source={null}
          onClose={() => setNewSource(false)}
          onSaved={(d) => {
            setNewSource(false);
            void load(d.id);
          }}
        />
      )}
    </Modal>
  );
}

function ReportsPanel({ editor }: { editor: boolean }) {
  const nav = useNavigate();
  const destination = (r: ReportSummary) =>
    editor || r.permissions?.includes("design")
      ? `/edit/${r.id}`
      : `/view/${r.id}?review=1`;
  const { data: list, loading, error: loadError, load: loadReports } = useListLoad<ReportSummary>();
  const [creating, setCreating] = useState(false);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const visibleReports = (list ?? []).filter((report) => {
    const needle = query.trim().toLocaleLowerCase();
    const matchesText = !needle || `${report.name} ${report.datasourceName ?? ""}`.toLocaleLowerCase().includes(needle);
    const matchesStatus = status === "all" || (status === "published" ? !!report.publishedAt : status === "changes" ? !!report.publishedAt && report.dirty : !report.publishedAt);
    return matchesText && matchesStatus;
  });
  const [accessReport, setAccessReport] = useState<ReportFull | null>(null);
  const load = () => loadReports(async () => (await api.reports()).filter(
    (row) => editor || row.permissions?.some((action) => action === "design" || action === "publish"),
  ));
  useEffect(() => void load(), []);

  const remove = async (r: ReportSummary) => {
    if (
      !(await confirmDialog({
        title: `删除看板「${r.name}」？`,
        body: "看板和它的模型会一起删除，已发布的版本也会下线。不会动数据库里的数据。",
        okText: "删除",
        danger: true,
      }))
    )
      return;
    await api.deleteReport(r.id).catch((e) => toast(e.message, "error"));
    window.dispatchEvent(new Event("cc:publications"));
    void load();
  };
  const duplicate = async (r: ReportSummary) => {
    await api.duplicateReport(r.id).catch((e) => toast(e.message, "error"));
    void load();
  };

  return (
    <>
      <div className="page-head">
        <div>
          <h1>设计工作台</h1>
          <p>
            {editor
              ? "在这里设计和发布看板。观看已发布内容，请使用左侧的发布菜单。"
              : "这里是你有权设计或发布的看板。观看请使用左侧的发布菜单。"}
          </p>
        </div>
        {editor && (
          <Button
            variant="primary"
            icon={<FilePlus2 size={15} />}
            onClick={() => setCreating(true)}
          >
            新建看板
          </Button>
        )}
      </div>
      {list && list.length > 0 && (
        <div className="collection-toolbar">
          <label className="collection-search">
            <Search size={16} aria-hidden="true" />
            <input type="search" aria-label="搜索看板或数据源" placeholder="搜索看板或数据源" value={query} onChange={(e) => setQuery(e.target.value)} />
          </label>
          <select className="collection-filter" aria-label="发布状态" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="all">全部状态</option>
            <option value="published">已发布</option>
            <option value="changes">有未发布更改</option>
            <option value="draft">未发布</option>
          </select>
          <span className="collection-count" role="status">{visibleReports.length} / {list.length} 份看板</span>
        </div>
      )}
      {loadError && (
        <div className="banner error" role="alert">
          <span className="grow">看板列表加载失败：{loadError}{list ? "。仍显示上次加载的列表，内容可能已更新。" : ""}</span>
          <Button size="sm" loading={loading} onClick={() => void load()}>重试</Button>
        </div>
      )}
      {!list ? (loading ? (
        <div className="page-loading">
          <Spinner size={20} />
        </div>
      ) : null) : !list.length ? (
        <Empty
          icon={<ChartColumn size={24} />}
          title={editor ? "还没有看板" : "还没有发布给你的看板"}
        >
          {editor
            ? "点右上角「新建看板」，选一个数据源开始。"
            : "看板发布后会出现在这里。"}
        </Empty>
      ) : !visibleReports.length ? (
        <Empty icon={<Search size={24} />} title="没有匹配的看板">
          <p>换一个名称，或清除筛选后查看全部看板。</p>
          <Button onClick={() => { setQuery(""); setStatus("all"); }}>清除筛选</Button>
        </Empty>
      ) : (
        <div className="card-grid">
          {visibleReports.map((r) => (
            <div
              key={r.id}
              className="report-card"
              role="button"
              tabIndex={0}
              onClick={() => nav(destination(r))}
              onKeyDown={(e) => {
                if (e.target !== e.currentTarget) return;
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  nav(destination(r));
                }
              }}
            >
              <div className="report-thumb">
                <Thumb id={r.id} />
                {editor && (
                  <div
                    className="report-menu"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <Dropdown
                      align="right"
                      trigger={({ onClick }) => (
                        <IconButton label="更多" size="sm" onClick={onClick}>
                          <Ellipsis size={15} />
                        </IconButton>
                      )}
                    >
                      {(close) => (
                        <div className="menu">
                          <MenuItem
                            icon={<Pencil size={14} />}
                            onClick={() => nav(`/edit/${r.id}`)}
                          >
                            打开设计
                          </MenuItem>
                          <MenuItem
                            onClick={() => {
                              close();
                              void api
                                .report(r.id)
                                .then(setAccessReport, (e) =>
                                  toast(e.message, "error"),
                                );
                            }}
                          >
                            权限分配
                          </MenuItem>
                          <MenuItem
                            icon={<Eye size={14} />}
                            disabled={!r.publishedAt}
                            onClick={() => nav(`/view/${r.id}`)}
                          >
                            查看已发布版本
                          </MenuItem>
                          <MenuItem
                            icon={<Copy size={14} />}
                            onClick={() => {
                              close();
                              void duplicate(r);
                            }}
                          >
                            复制一份
                          </MenuItem>
                          <MenuDivider />
                          <MenuItem
                            danger
                            icon={<Trash2 size={14} />}
                            onClick={() => {
                              close();
                              void remove(r);
                            }}
                          >
                            删除
                          </MenuItem>
                        </div>
                      )}
                    </Dropdown>
                  </div>
                )}
              </div>
              <div className="report-info">
                <div className="report-name ellipsis" title={r.name}>
                  {r.name}
                </div>
                <div className="report-meta">
                  {editor ? (
                    <>
                      <span className="ellipsis">{r.datasourceName}</span>
                      <span>·</span>
                      <span>{fmtTime(r.updatedAt)}</span>
                    </>
                  ) : (
                    <span>发布于 {fmtTime(r.publishedAt)}</span>
                  )}
                </div>
                {editor && (
                  <div className="report-tags">
                    {r.publishedAt ? (
                      r.dirty ? (
                        <span className="tag amber">有未发布的更改</span>
                      ) : (
                        <span className="tag green">已发布</span>
                      )
                    ) : (
                      <span className="tag">未发布</span>
                    )}
                    <span className="tag">
                      {r.pageCount} 页 · {r.visualCount} 个视觉对象
                    </span>
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}
      {creating && <NewReportDialog onClose={() => setCreating(false)} />}
      {accessReport && (
        <AccountPermissionsDialog
          reportId={accessReport.id}
          onClose={() => setAccessReport(null)}
        />
      )}
    </>
  );
}

// 设计和系统配置只在工作台中出现，展示入口由发布菜单提供。
export function Home() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const requested = params.get("section");
  const admin = user?.role === "editor";
  return (
    <div className="home-main">
      <div className="home-content">
        {requested === "sources" && admin ? (
          <DataSourcesPanel />
        ) : requested === "users" && admin ? (
          <UsersPanel />
        ) : (
          <ReportsPanel editor={admin} />
        )}
      </div>
    </div>
  );
}
