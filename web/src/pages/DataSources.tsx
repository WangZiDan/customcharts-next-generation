import { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowLeft,
  CircleAlert,
  CircleCheck,
  Database,
  Pencil,
  Plug,
  Plus,
  Trash2,
} from "lucide-react";
import type {
  DataSource,
  DataSourceInput,
  DbTableInfo,
  DbColumnInfo,
  DbKind,
} from "../../../shared/types.ts";
import "../styles/next-data-hub.css";
import { selectedDataSource, sourceFiltersAfterSave } from "./data-source-selection.ts";
import { api } from "../api.ts";
import { createConnectionTester } from "../connection-test.ts";
import { useListLoad } from "../list-load.ts";
import { SystemDatasetDialog } from "./SystemDataset.tsx";
import {
  Button,
  Empty,
  Field,
  Modal,
  NumberInput,
  Segmented,
  Spinner,
  TextInput,
  Toggle,
  confirmDialog,
  toast,
} from "../ui.tsx";

export const KIND_LABEL: Record<DbKind, string> = {
  postgres: "PostgreSQL",
  mssql: "SQL Server",
  mysql: "MySQL",
  sqlite: "SQLite",
};
const DEFAULT_PORT: Record<DbKind, number> = {
  postgres: 5432,
  mssql: 1433,
  mysql: 3306,
  sqlite: 0,
};

export function KindBadge({ kind }: { kind: DbKind | null }) {
  if (!kind) return <span className="kind-badge">—</span>;
  return <span className={`kind-badge kind-${kind}`}>{KIND_LABEL[kind]}</span>;
}

export const dsSummary = (d: DataSource) =>
  d.category === "system"
    ? "保留的订单、批次、色样和测量历史"
    : d.kind === "sqlite"
      ? `只读文件：${d.database ?? "未配置"}`
    : d.mode === "env"
      ? `环境变量 ${d.envVar}`
      : `${d.host}${d.port ? `:${d.port}` : ""}${d.database ? ` / ${d.database}` : ""}`;

export function DataSourceDialog({
  source,
  onClose,
  onSaved,
}: {
  source: DataSource | null;
  onClose: () => void;
  onSaved: (d: DataSource) => void;
}) {
  const [form, setForm] = useState<DataSourceInput>(() =>
    source
      ? {
          name: source.name,
          kind: source.kind,
          mode: source.kind === "sqlite" ? "fields" : source.mode,
          host: source.host ?? "",
          port: source.port,
          database: source.database ?? "",
          user: source.user ?? "",
          envVar: source.envVar ?? "",
          ssl: !!source.ssl,
          trustServerCertificate: !!source.trustServerCertificate,
        }
      : {
          name: "",
          kind: "postgres",
          mode: "fields",
          host: "",
          port: 5432,
          database: "",
          user: "",
          password: "",
          envVar: "",
          ssl: false,
          trustServerCertificate: false,
        },
  );
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(
    null,
  );
  const tester = useMemo(() => createConnectionTester(setTesting, setResult), []);
  useEffect(() => () => tester.invalidate(), [tester]);
  const close = () => {
    tester.invalidate();
    onClose();
  };
  const set = (patch: Partial<DataSourceInput>) => {
    tester.reset();
    setForm((f) => ({ ...f, ...patch }));
  };
  const isSqlite = form.kind === "sqlite";
  const connectionValid = isSqlite
    ? !!form.database?.trim() && /\.(db|sqlite|sqlite3)$/i.test(form.database.trim())
    : form.mode === "env" ? !!form.envVar?.trim() : !!form.host?.trim();
  const valid = !!form.name.trim() && connectionValid;
  // SQLite never sends credentials or environment-variable connection settings.
  const payload = (): DataSourceInput => isSqlite
    ? { name: form.name, kind: "sqlite", mode: "fields", database: form.database?.trim() }
    : form;

  const test = () => tester.test(() => api.testDataSource(
    { ...payload(), name: form.name || "测试" },
    source?.id,
  ));

  const save = async () => {
    setSaving(true);
    try {
      const saved = source
        ? await api.updateDataSource(source.id, payload())
        : await api.createDataSource(payload());
      onSaved(saved);
    } catch (e: any) {
      setResult({ ok: false, text: e.message });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      title={source ? "编辑数据源" : "新建数据源"}
      onClose={close}
      width={560}
      footer={
        <>
          <Button
            onClick={test}
            loading={testing}
            disabled={!connectionValid || saving}
            icon={<Plug size={14} />}
          >
            测试连接
          </Button>
          <span className="grow" />
          <Button onClick={close}>取消</Button>
          <Button
            variant="primary"
            onClick={save}
            loading={saving}
            disabled={!valid || testing}
          >
            保存
          </Button>
        </>
      }
    >
      <Field label="数据库类型">
        <Segmented
          value={form.kind}
          onChange={(kind) =>
            set({
              kind,
              ...(kind === "sqlite" ? { mode: "fields" as const } : {}),
              port:
                !form.port || Object.values(DEFAULT_PORT).includes(form.port)
                  ? DEFAULT_PORT[kind]
                  : form.port,
            })
          }
          options={(["postgres", "mssql", "mysql", "sqlite"] as DbKind[]).map((k) => ({
            value: k,
            label: k === "sqlite" ? "SQLite（外部文件）" : KIND_LABEL[k],
          }))}
        />
      </Field>
      <Field label="名称" hint="给自己看的名字，比如「生产库（只读）」">
        <TextInput
          value={form.name}
          onChange={(e) => set({ name: e.target.value })}
          autoFocus
        />
      </Field>
      {!isSqlite && <Field label="连接信息从哪里来">
        <Segmented
          value={form.mode}
          onChange={(mode) => set({ mode })}
          options={[
            { value: "fields", label: "在这里填写" },
            { value: "env", label: "读服务器环境变量" },
          ]}
        />
      </Field>}
      {isSqlite ? (
        <Field
          label="SQLite 文件（只读）"
          hint="由服务器管理员将文件放入 CC_EXTERNAL_SQLITE_DIR 指定的目录。这里填写该目录内的相对文件名，支持 .db、.sqlite、.sqlite3；不要填写本机绝对路径或应用内部数据库。此操作不会上传文件，也不会创建或修改数据库。"
        >
          <TextInput
            value={form.database ?? ""}
            onChange={(e) => set({ database: e.target.value })}
            placeholder="例如 sales.sqlite"
            spellCheck={false}
          />
        </Field>
      ) : form.mode === "fields" ? (
        <div className="form-grid">
          <Field label="主机">
            <TextInput
              value={form.host ?? ""}
              onChange={(e) => set({ host: e.target.value })}
              placeholder="例如 127.0.0.1"
            />
          </Field>
          <Field label="端口">
            <NumberInput
              value={form.port}
              onChange={(v) => set({ port: v ?? DEFAULT_PORT[form.kind] })}
              min={1}
              max={65535}
            />
          </Field>
          <Field label="数据库">
            <TextInput
              value={form.database ?? ""}
              onChange={(e) => set({ database: e.target.value })}
            />
          </Field>
          <Field label="用户名">
            <TextInput
              value={form.user ?? ""}
              onChange={(e) => set({ user: e.target.value })}
              autoComplete="off"
            />
          </Field>
          <div className="span-2">
            <Field
              label="密码"
              hint={
                source?.hasPassword
                  ? "已保存过密码；留空表示不改。密码加密后保存。"
                  : "密码加密后保存，之后不会再显示。"
              }
            >
              <TextInput
                type="password"
                value={form.password ?? ""}
                onChange={(e) => set({ password: e.target.value })}
                autoComplete="new-password"
              />
            </Field>
          </div>
          <Field label="加密连接（SSL/TLS）" inline>
            <Toggle checked={!!form.ssl} onChange={(ssl) => set({ ssl })} />
          </Field>
          <Field label="信任服务器证书" inline>
            <Toggle
              checked={!!form.trustServerCertificate}
              onChange={(v) => set({ trustServerCertificate: v })}
            />
          </Field>
        </div>
      ) : (
        <Field
          label="环境变量名"
          hint="整条连接串放在运行本工具的服务器的环境变量里，这里只记变量名，连接串和密码不会进本工具的存储。支持 .NET 写法（Host=…;Username=…;Password=…）和 URL 写法。"
        >
          <TextInput
            value={form.envVar ?? ""}
            onChange={(e) => set({ envVar: e.target.value })}
            placeholder="例如 REPORT_DB_READONLY"
          />
        </Field>
      )}
      {result && (
        <div className={`banner ${result.ok ? "ok" : "error"}`} role="status">
          {result.ok ? <CircleCheck size={14} /> : <CircleAlert size={14} />}
          <span>{result.text}</span>
        </div>
      )}
    </Modal>
  );
}

type ConnectionProbe = { ok: boolean; message: string; checkedAt: string };

function StructureInspector({ source }: { source: DataSource }) {
  const [tables, setTables] = useState<DbTableInfo[] | null>(null);
  const [selected, setSelected] = useState<DbTableInfo | null>(null);
  const [columns, setColumns] = useState<DbColumnInfo[] | null>(null);
  const [error, setError] = useState("");
  const [columnError, setColumnError] = useState("");
  const [query, setQuery] = useState("");
  const [revision, setRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setTables(null); setSelected(null); setError("");
    api.tables(source.id).then(data => { if (active) { setTables(data); setSelected(data[0] ?? null); } }, e => { if (active) setError(e.message); });
    return () => { active = false; };
  }, [source.id, revision]);
  useEffect(() => {
    let active = true;
    setColumns(null); setColumnError("");
    if (selected) api.columns(source.id, [selected]).then(data => {
      if (active) setColumns(data.columns[`${selected.schema}.${selected.name}`] ?? []);
    }, e => { if (active) setColumnError(e.message); });
    return () => { active = false; };
  }, [source.id, selected]);
  const filtered = tables?.filter(t => `${t.schema}.${t.name} ${t.comment ?? ""}`.toLocaleLowerCase().includes(query.toLocaleLowerCase().trim()));
  return <section className="next-schema" aria-label="数据库结构">
    <div className="next-data-section-head"><h3>结构目录</h3><Button size="sm" onClick={() => setRevision(r => r + 1)}>刷新结构</Button></div>
    <p className="muted">按需读取表与字段元数据，不读取业务数据行。</p>
    {error ? <div className="banner error" role="alert">{error}</div> : !tables ? <Spinner /> : <>
      <TextInput aria-label="筛选数据库表" placeholder={`搜索 ${tables.length} 张表和视图`} value={query} onChange={e => setQuery(e.target.value)} />
      <div className="next-schema-table-list">{filtered?.map(t => <button type="button" className={selected === t ? "selected" : ""} key={`${t.schema}.${t.name}`} onClick={() => setSelected(t)} aria-pressed={selected === t}><span>{t.schema ? `${t.schema}.` : ""}{t.name}</span><small>{t.kind === "view" ? "视图" : "表"}</small></button>)}{!filtered?.length && <p className="muted">没有匹配的表或视图</p>}</div>
      {selected && <div className="next-schema-columns"><h4>{selected.name} <small>字段定义</small></h4>{columnError ? <div role="alert" className="banner error">{columnError}</div> : !columns ? <Spinner /> : <table><thead><tr><th>字段 / 类型</th><th>允许空值</th></tr></thead><tbody>{columns.map(c => <tr key={c.name}><td><strong>{c.label || c.name}</strong><small>{c.name} · {c.dbType}</small>{c.comment && <small>{c.comment}</small>}</td><td>{c.nullable ? "是" : "否"}</td></tr>)}</tbody></table>}</div>}
    </>}
  </section>;
}

export function DataSourcesPanel() {
  const { data: list, loading, error: loadError, load: loadList } = useListLoad<DataSource>();
  const [editing, setEditing] = useState<DataSource | "new" | null>(null);
  const [systemEditing, setSystemEditing] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState("");
  const [mobileDetail, setMobileDetail] = useState(false);
  const inventory = useRef<HTMLDivElement>(null);
  const detailHeading = useRef<HTMLHeadingElement>(null);
  const returnSource = useRef("");
  const openDetails = (id: string) => {
    returnSource.current = id;
    setSelectedId(id);
    setMobileDetail(true);
    if (matchMedia("(max-width: 850px)").matches) requestAnimationFrame(() => {
      detailHeading.current?.focus();
      detailHeading.current?.scrollIntoView({ block: "start" });
    });
  };
  const backToList = () => {
    setMobileDetail(false);
    requestAnimationFrame(() => {
      const button = Array.from(inventory.current?.querySelectorAll<HTMLButtonElement>("[data-source-id]") ?? [])
        .find(node => node.dataset.sourceId === returnSource.current);
      (button ?? inventory.current?.querySelector<HTMLInputElement>('input[aria-label="搜索连接"]'))?.focus();
    });
  };
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [testing, setTesting] = useState<string | null>(null);
  const [probes, setProbes] = useState<Record<string, ConnectionProbe>>({});
  const load = () => loadList(api.dataSources);
  useEffect(() => void load(), []);
  const sources = list?.filter(d => d.category !== "system") ?? [];
  const systems = list?.filter(d => d.category === "system") ?? [];
  const visible = sources.filter(d => (kind === "all" || d.kind === kind) && `${d.name} ${dsSummary(d)}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const selected = selectedDataSource(list ?? [], visible, selectedId);
  const probe = selected && probes[selected.id];
  const test = async (d: DataSource) => {
    setTesting(d.id);
    try {
      const message = d.category === "system" ? `数据集可用，${(await api.checkSystemDataset(d.id)).tableCount} 张表` : `连接成功：${(await api.testDataSource({ ...d, password: undefined }, d.id)).version}`;
      setProbes(p => ({ ...p, [d.id]: { ok: true, message, checkedAt: new Date().toLocaleString() } }));
    } catch (e: any) {
      setProbes(p => ({ ...p, [d.id]: { ok: false, message: e.message, checkedAt: new Date().toLocaleString() } }));
    } finally { setTesting(null); }
  };
  const remove = async (d: DataSource) => {
    if (!await confirmDialog({ title: `删除数据源「${d.name}」？`, body: "只删除保存的连接配置，不修改来源数据库。正在使用的数据源不能删除。", okText: "删除连接", danger: true })) return;
    try { await api.deleteDataSource(d.id); setSelectedId(""); backToList(); void load(); } catch (e: any) { toast(e.message, "error"); }
  };
  return <div className={`next-data-hub ${mobileDetail ? "next-data-detail-open" : ""}`}>
    <header className="next-data-heading"><div><span className="next-data-eyebrow">DATA CONNECTIONS</span><h1>连接中心</h1><p>让数据准备与分析分工清晰。先连接，再检查结构，最后进入建模。</p></div><Button variant="primary" icon={<Plus size={15} />} onClick={() => setEditing("new")}>添加连接</Button></header>
    {loadError && <div className="banner error" role="alert"><span className="grow">{loadError}{list ? " · 显示上次加载的结果" : ""}</span><Button loading={loading} onClick={() => void load()}>重试</Button></div>}
    {!list && loading ? <Spinner /> : <div className="next-data-layout">
      <div ref={inventory} className="next-data-inventory">
        <div className="next-data-section-head"><h2>数据库连接 <small>{sources.length}</small></h2><Button size="sm" loading={loading} onClick={() => void load()}>刷新列表</Button></div>
        <div className="next-data-toolbar"><TextInput aria-label="搜索连接" placeholder="搜索名称、地址或数据库" value={query} onChange={e => setQuery(e.target.value)} /><select className="input" aria-label="数据库类型" value={kind} onChange={e => setKind(e.target.value)}><option value="all">所有引擎</option>{Object.entries(KIND_LABEL).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></div>
        <div className="next-data-inventory-table"><table><thead><tr><th>连接名称</th><th>引擎</th><th>本次会话检查</th></tr></thead><tbody>{visible.map(d => <tr key={d.id} className={selected?.id === d.id ? "selected" : ""}><td><button type="button" data-source-id={d.id} aria-controls="connection-detail" onClick={() => openDetails(d.id)} aria-pressed={selected?.id === d.id}>{d.name}</button><small title={dsSummary(d)}>{dsSummary(d)}</small></td><td><KindBadge kind={d.kind} /></td><td><span className={`next-probe-dot ${probes[d.id] ? probes[d.id].ok ? "ok" : "failed" : ""}`} />{probes[d.id] ? probes[d.id].ok ? "通过" : "失败" : "未检查"}</td></tr>)}</tbody></table></div>
        {!visible.length && <Empty icon={<Database size={22} />} title={sources.length ? "没有匹配的连接" : "从第一个真实数据源开始"}>支持 SQL Server、MySQL、PostgreSQL 与外部只读 SQLite。</Empty>}
        <section className="next-system-inventory"><h2>内置数据集 <small>{systems.length}</small></h2><p className="muted">平台保留的数据集和默认模型配置，独立于外部连接。</p>{systems.map(d => <button type="button" key={d.id} className={selected?.id === d.id ? "selected" : ""} data-source-id={d.id} aria-controls="connection-detail" aria-pressed={selected?.id === d.id} onClick={() => openDetails(d.id)}><Database size={18} /><span><strong>{d.name}</strong><small>查看可用性 · 管理字段与默认模型</small></span><span aria-hidden="true">→</span></button>)}</section>
        <p className="next-data-footnote">连接管理仅供管理员使用。看板授权不会授予连接管理权限；连接检查不是持续健康监控。</p>
      </div>
      <aside id="connection-detail" className="next-data-inspector" aria-label="连接详情">
        <div className="next-data-back"><Button icon={<ArrowLeft size={16} aria-hidden="true" />} onClick={backToList}>返回连接列表</Button></div>
        {!selected ? <Empty title="连接详情">添加或选择一个可见连接以开始；可以调整名称或引擎筛选。</Empty> : <>
          <span className="next-data-eyebrow">CONNECTION INSPECTOR</span><h2 ref={detailHeading} tabIndex={-1}>{selected.name}</h2><p className="next-data-address">{dsSummary(selected)}</p>
          <div className="next-data-section-head">{selected.category === "system" ? <span>平台内置数据集</span> : <KindBadge kind={selected.kind} />}<span className="next-readonly">业务数据只读</span></div>
          <div className="next-data-inspector-actions"><Button icon={<Plug size={14} />} loading={testing === selected.id} disabled={!!testing} onClick={() => test(selected)}>检查连接</Button>{selected.category === "system" ? <Button variant="primary" onClick={() => setSystemEditing(selected.id)}>配置字段</Button> : <Button icon={<Pencil size={14} />} onClick={() => setEditing(selected)}>编辑配置</Button>}</div>
          <div className={`next-probe-result ${probe ? probe.ok ? "ok" : "failed" : ""}`} role="status">{probe ? <><strong>{probe.ok ? "最近检查通过" : "最近检查失败"}</strong><p>{probe.message}</p><small>{probe.checkedAt} · 仅本次会话</small></> : <p>尚未检查。点击「检查连接」验证当前可用性。</p>}</div>
          {selected.category !== "system" ? <><StructureInspector key={selected.id} source={selected} /><div className="next-data-danger"><Button size="sm" icon={<Trash2 size={14} />} onClick={() => remove(selected)}>删除连接配置</Button><small>不会删除或修改来源数据库。</small></div></> : <p className="muted">配置字段名称、说明、默认可见性和默认模型。已有看板继续使用自己的模型。</p>}
        </>}
      </aside>
    </div>}
    {editing && <DataSourceDialog source={editing === "new" ? null : editing} onClose={() => setEditing(null)} onSaved={saved => { setEditing(null); const filters = sourceFiltersAfterSave(saved, dsSummary(saved), query, kind); setQuery(filters.query); setKind(filters.kind); openDetails(saved.id); setProbes(p => { const next = { ...p }; delete next[saved.id]; return next; }); void load(); }} />}
    {systemEditing && <SystemDatasetDialog id={systemEditing} onClose={() => setSystemEditing(null)} onSaved={() => { setSystemEditing(null); void load(); toast("系统数据集配置已保存", "success"); }} />}
  </div>;
}
