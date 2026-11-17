import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowUpRight, Boxes, CircleAlert, Database, GitFork, Search, Sigma } from "lucide-react";
import { Link } from "react-router-dom";
import type { LibraryModel } from "../../../shared/data-library.ts";
import { call } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { Button, Spinner } from "../ui.tsx";
import { MetricComposer } from "./MetricComposer.tsx";
import "./data-library.css";

type Library = { models: LibraryModel[]; limited: boolean };
const key = (s: string) => s.normalize("NFKC").toLocaleLowerCase().trim();
const plural = new Intl.NumberFormat("zh-CN");

export function DataLibrary() {
  const auth = useAuth();
  const [state, setState] = useState<Library | null>(null);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(true);
  const [request, setRequest] = useState(0);
  const [query, setQuery] = useState("");
  const [mode, setMode] = useState<"models" | "measures">("models");
  const [selection, setSelection] = useState("");
  const [compose, setCompose] = useState(false);
  const [saved, setSaved] = useState<{ modelId: string; id: string } | null>(null);
  const savedPanel = useRef<HTMLElement>(null);
  const focusedSaved = useRef("");
  useEffect(() => {
    setState(null);
    setSelection("");
    setCompose(false);
    setSaved(null);
    focusedSaved.current = "";
  }, [auth.user?.id]);
  useEffect(() => {
    let active = true;
    setPending(true);
    setError("");
    void call<Library>("GET", "/api/data-library").then(
      next => { if (active) setState(next); },
      e => { if (active) { setState(null); setError(e instanceof Error ? e.message : "暂时无法加载数据图谱"); } },
    ).finally(() => { if (active) setPending(false); });
    return () => { active = false; };
  }, [auth.user?.id, request]);
  const models = state?.models ?? [];
  const normalized = key(query);
  const matches = (value: string) => key(value).includes(normalized);
  const modelMatches = useMemo(() => models.filter(m => !normalized ||
    matches([m.name, m.sourceName ?? "", ...m.tables.map(t => t.name), ...m.measures.map(v => v.name)].join(" "))),
    [models, normalized]);
  const metricMatches = useMemo(() => models.flatMap(m => m.measures.filter(v => !normalized || matches(`${m.name} ${v.name} ${v.table}`)).map(v => ({ ...v, model: m }))),
    [models, normalized]);
  const savedModel = models.find(m => m.id === saved?.modelId);
  const savedMetric = savedModel?.measures.find(m => m.id === saved?.id);
  const remainingMetrics = metricMatches.filter(m => m.model.id !== saved?.modelId || m.id !== saved?.id);
  useEffect(() => {
    if (!pending && savedMetric && focusedSaved.current !== savedMetric.id) {
      savedPanel.current?.focus();
      focusedSaved.current = savedMetric.id;
    }
  }, [pending, savedMetric]);
  const active = modelMatches.find(m => m.id === selection) ?? modelMatches[0];
  return <main className="next-library">
    <header className="next-library-hero">
      <div><div className="next-library-kicker"><GitFork size={15} /> 语义层 · DATA CATALOG</div>
        <h1>数据图谱</h1>
        <p>找到看板使用的数据表与指标口径，从目录进入真实模型修改。这里不会复制数据，也不会改变发布版。</p>
      </div>
      <div className="next-library-summary"><span><strong>{state ? plural.format(models.length) : "—"}</strong>可设计模型</span><span><strong>{state ? plural.format(models.reduce((n,m)=> n+m.measures.length,0)) : "—"}</strong>已配置指标</span></div>
    </header>
    <div className="next-library-bar">
      <div className="next-library-switch" aria-label="目录视图">
        <button type="button" aria-pressed={mode === "models"} onClick={() => setMode("models")}><Boxes size={16} /> 模型</button>
        <button type="button" aria-pressed={mode === "measures"} onClick={() => setMode("measures")}><Sigma size={16} /> 指标</button>
      </div>
      {auth.user?.role === "editor" && models.some(m=>m.tables.some(t=>t.fields.length)) && <Button variant="primary" onClick={()=>setCompose(true)}>新建指标</Button>}
      <label className="next-library-search"><Search size={17} /><input value={query} onChange={e=>setQuery(e.target.value)} placeholder="搜索看板、表或指标" aria-label="搜索数据图谱" /></label>
    </div>
    {!pending && !error && savedMetric && savedModel && <section ref={savedPanel} tabIndex={-1} className="next-library-saved" aria-label="刚保存的草稿指标">
      <div className="next-library-saved-heading"><p role="status">已保存到草稿模型 · 已定位新指标</p><Button onClick={()=>setSaved(null)}>收起保存结果</Button></div>
      <div className="next-library-metrics"><article><span><Sigma size={17}/> {savedMetric.table}</span><h2>{savedMetric.name}</h2><code>{savedMetric.expression}</code><Link to={`/edit/${encodeURIComponent(savedModel.id)}?design=model`}>打开模型：{savedModel.name} <ArrowUpRight size={14}/></Link></article></div>
      <p>已发布页面未改变。{query ? "已保留搜索条件；新指标在此单独展示。" : "继续搜索其他指标，或打开模型查看口径。"}</p>
    </section>}
    {state?.limited && <p className="next-library-notice">仅展示最近更新的 100 个授权模型。请在设计空间打开其他模型。</p>}
    {pending ? <div className="next-library-state" role="status"><Spinner/> 正在加载授权目录</div> : error ? <div className="next-library-state" role="alert"><CircleAlert size={20}/> {error}<Button onClick={() => setRequest(v=>v+1)}>重试</Button></div> :
      mode === "models" && active ? <div className="next-library-split">
        <nav className="next-library-models" aria-label="模型列表">{modelMatches.map(m=><button key={m.id} type="button" aria-pressed={m.id===active.id} onClick={()=>setSelection(m.id)}><Database size={17}/><span><strong>{m.name}</strong><small>{m.tables.length} 张表 · {m.measures.length} 项指标</small></span></button>)}</nav>
        <article className="next-library-detail">
          <header><div><small>{active.isPublished ? "含已发布版本" : "未发布"}{active.sourceName ? ` · ${active.sourceName}` : ""}</small><h2>{active.name}</h2></div><Link to={`/edit/${encodeURIComponent(active.id)}?design=model`}>打开模型 <ArrowUpRight size={15}/></Link></header>
          <div className="next-library-tables">{active.tables.map(t => <details className="next-library-table" key={t.id}><summary><span>{t.name}</span><small>{t.kind==="view"?"视图":"表"} · {t.totalFields} 个字段</small></summary>
            {t.description&&<p>{t.description}</p>}
            <ul>{t.fields.map(f=><li key={f.id}><span>{f.name}</span><small>{f.type}</small></li>)}</ul>
          </details>)}</div>
          {!active.tables.length && <p className="next-library-notice">该模型尚未加载表。打开模型后可选择数据表。</p>}
          <h3><GitFork size={17}/> 表间关系 <span>{active.relationships.length}</span></h3>
          {active.relationships.length ? <ul className="next-library-edges">{active.relationships.map(e=><li key={e.id}>{e.from}<span aria-hidden="true">→</span>{e.to}<small>{e.active ? "已启用" : "已停用"}</small></li>)}</ul> : <p className="next-library-notice">暂无可展示的关系。</p>}
        </article>
      </div> : mode === "measures" && remainingMetrics.length ? <div className="next-library-metrics">{remainingMetrics.map(m=><article key={`${m.model.id}:${m.id}`}><span><Sigma size={17}/> {m.table}</span><h2>{m.name}</h2><code>{m.expression}</code><Link to={`/edit/${encodeURIComponent(m.model.id)}?design=model`}>{m.model.name} <ArrowUpRight size={14}/></Link></article>)}</div> :
      mode === "measures" && savedMetric ? <div className="next-library-state next-library-remaining">{normalized ? "当前搜索下没有其他指标；新保存的草稿已在上方定位。" : "没有其他可见指标。"}</div> :
      <div className="next-library-state"><Boxes size={24}/><strong>{normalized ? "未找到匹配结果" : mode === "models" ? "暂无可浏览的设计模型" : "尚未配置可见指标"}</strong><p>{normalized ? "试试更短的看板、表或指标名称。" : "从设计空间打开已获授权的看板，在模型中查看或配置字段和指标。"}</p><Link to="/workspace">进入设计空间 <ArrowUpRight size={14}/></Link></div>}
    {compose && <MetricComposer models={models} initial={active?.id ?? ""} onClose={()=>setCompose(false)} onSaved={result=>{setSaved(result);setSelection(result.modelId);setCompose(false);setMode("measures");setRequest(n=>n+1);}}/>}
  </main>;
}
