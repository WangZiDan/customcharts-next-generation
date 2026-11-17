import { createContext, useCallback, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { Link, Navigate, Outlet, useLocation, useSearchParams } from "react-router-dom";
import { ArrowUpRight, BookOpen, ChartNoAxesCombined, ChevronRight, Compass, Database, LayoutDashboard, Menu, Plus, RefreshCw, Search, ShieldCheck, X } from "lucide-react";
import type { PublicationIndex } from "../../../shared/publications.ts";
import { publishedHref } from "../../../shared/publications.ts";
import { api } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { Button, Spinner } from "../ui.tsx";
import { AccountMenu } from "./AccountMenu.tsx";
import { WorkspaceThemeControl } from "../workspace/WorkspaceTheme.tsx";
import "../styles/portal.css";
import "../next/next-product.css";

const PublicationContext = createContext<{ index: PublicationIndex | null; error: string; refresh(): Promise<void> }>({ index: null, error: "", refresh: async () => {} });
export const usePublications = () => useContext(PublicationContext);

export function PortalShell() {
  const { user } = useAuth();
  const location = useLocation();
  const [params] = useSearchParams();
  const [index, setIndex] = useState<PublicationIndex | null>(null), [error, setError] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const side = useRef<HTMLElement>(null);
  const generation = useRef(0);
  const [mobile, setMobile] = useState(() => matchMedia("(max-width: 760px)").matches);
  const refresh = useCallback(async () => {
    const seq = ++generation.current;
    try { const data = await api.publications(); if (seq === generation.current) { setIndex(data); setError(""); } }
    catch(e) { if (seq === generation.current) setError(e instanceof Error ? e.message : "目录暂时不可用"); }
  }, []);
  useEffect(() => { void refresh(); const poll = setInterval(() => void refresh(), 30000); const on = () => void refresh(); window.addEventListener("cc:publications", on); return () => { generation.current++; clearInterval(poll); window.removeEventListener("cc:publications", on); }; }, [user?.id, refresh]);
  useEffect(() => setMobileOpen(false), [location.pathname, location.search]);
  useEffect(() => { const m = matchMedia("(max-width: 760px)"); const change = () => { setMobile(m.matches); setMobileOpen(false); }; m.addEventListener("change", change); return () => m.removeEventListener("change", change); }, []);
  useEffect(() => {
    if (!mobileOpen) return;
    side.current?.querySelector<HTMLElement>("a")?.focus();
    const key = (e: KeyboardEvent) => {
      if(e.key === "Escape") { setMobileOpen(false); toggle.current?.focus(); }
      if(e.key === "Tab") {
        const items = side.current?.querySelectorAll<HTMLElement>('a[href],button:not([disabled]),select,input');
        if (!items?.length) return;
        const first = items[0]!, last = items[items.length - 1]!;
        if(e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
        if(!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
      }
    };
    window.addEventListener("keydown", key); return () => window.removeEventListener("keydown", key);
  }, [mobileOpen]);
  const section = params.get("section");
  const canWork = user?.role === "editor" || !!index?.canWork;
  const isWorkspace = location.pathname === "/workspace";
  const title = location.pathname.startsWith("/view/") ? "分析视图" : isWorkspace ? section === "sources" ? "数据连接" : section === "users" ? "访问与协作" : section === "catalog" ? "数据图谱" : "设计资产" : "探索空间";
  const links = [
    { label: "探索", en: "Explore", to: "/", icon: Compass, active: location.pathname === "/" },
    ...(canWork ? [{ label: "设计空间", en: "Studio", to: "/workspace", icon: LayoutDashboard, active: isWorkspace && !section }, { label: "数据图谱", en: "Catalog", to: "/workspace?section=catalog", icon: BookOpen, active: section === "catalog" }] : []),
    ...(user?.role === "editor" ? [
      { label: "数据连接", en: "Data", to: "/workspace?section=sources", icon: Database, active: section === "sources" },
      { label: "访问与协作", en: "Access", to: "/workspace?section=users", icon: ShieldCheck, active: section === "users" },
    ] : []),
  ];
  return <PublicationContext.Provider value={{ index, error, refresh }}>
    <div className="next-shell">
      {mobileOpen && <button className="next-scrim" aria-label="关闭导航" onClick={() => setMobileOpen(false)} />}
      <aside ref={side} className={`next-rail ${mobileOpen ? "is-open" : ""}`} inert={mobile && !mobileOpen} aria-label="主导航">
        <Link className="next-brand" to="/"><span className="next-mark"><ChartNoAxesCombined size={23} /></span><span>CustomCharts<small>NEXT / 数据决策空间</small></span></Link>
        <div className="next-space"><span className="next-space-avatar">{user?.displayName?.slice(0,1) || "C"}</span><span>{user?.displayName || "我的空间"}<small>{user?.role === "editor" ? "管理员工作空间" : "授权协作空间"}</small></span></div>
        <nav className="next-primary-nav">{links.map(({icon:Icon,...l}) => <Link key={l.to} to={l.to} aria-current={l.active ? "page" : undefined} className={l.active ? "active" : ""}><Icon size={18} /><span>{l.label}</span><small>{l.en}</small></Link>)}</nav>
        <div className="next-rail-label">已发布视图 <span>{index?.menus.length ?? "—"}</span></div>
        <nav className="next-published-nav" aria-label="已发布看板">
          {!index && !error && <Spinner />}
          {index?.menus.map(m => <Link key={m.reportId} to={publishedHref(m.reportId,m.startPageId)} aria-current={location.pathname === `/view/${m.reportId}` ? "page" : undefined}><ChartNoAxesCombined size={16}/><span>{m.name}</span><ChevronRight size={13}/></Link>)}
          {index?.menus.length === 0 && <p>发布后的授权看板会出现在这里。</p>}
          {error && <div className="next-inline-error" role="alert">目录暂时不可用<Button size="sm" onClick={() => void refresh()}>重试</Button></div>}
        </nav>
        <div className="next-rail-footer"><WorkspaceThemeControl/><AccountMenu/></div>
      </aside>
      <div className="next-stage" inert={mobile && mobileOpen}>
        <header className="next-topbar">
          <button ref={toggle} className="next-mobile-menu" aria-label="打开主导航" aria-expanded={mobileOpen} onClick={() => setMobileOpen(true)}><Menu size={20}/></button>
          <div className="next-breadcrumb">工作空间 <ChevronRight size={13}/><strong>{title}</strong></div>
          <span className="next-topnote"><span/>权限内实时分析</span>
          <Link className="next-help-link" to="/">探索首页 <ArrowUpRight size={13}/></Link>
        </header>
        <main className="next-content"><Outlet/></main>
      </div>
    </div>
  </PublicationContext.Provider>;
}

export function PortalHome() {
  const { index, error, refresh } = usePublications();
  const { user } = useAuth();
  const [params] = useSearchParams();
  const [query, setQuery] = useState("");
  const section = params.get("section");
  if (section && ["reports","sources","users"].includes(section) && index?.canWork)
    return <Navigate to={section === "reports" ? "/workspace" : `/workspace?section=${section}`} replace/>;
  const menus = (index?.menus ?? []).filter(m => `${m.name} ${m.pages.map(p=>p.name).join(" ")}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const preferred = index?.menus.find(m => m.reportId === user?.homeReportId) ?? index?.menus[0];
  return <div className="next-page next-explore">
    <div className="next-eyebrow">YOUR ANALYTICS, CONNECTED</div>
    <section className="next-hero"><div><h1>从数据，<br/><span>找到下一步。</span></h1><p>从已发布的分析视图出发，观察变化、追踪原因，<br className="next-desktop-only"/>把每一次发现带回业务。</p><div className="next-hero-actions">{preferred && <Link className="btn btn-primary" to={publishedHref(preferred.reportId,preferred.startPageId)}>打开我的默认看板 <ArrowUpRight size={16}/></Link>}{index?.canWork && <Link className="btn" to="/workspace">进入设计空间 <Plus size={15}/></Link>}</div></div><aside className="next-hero-aside"><BookOpen size={28}/><span>你的分析目录</span><strong>{index ? index.menus.length : "—"}<small>个可访问看板</small></strong><p>只显示已发布且获授权的内容。<br/>数据来自各看板绑定的实际数据源。</p></aside></section>
    <section className="next-library"><div className="next-section-head"><div><span className="next-eyebrow">EXPLORE LIBRARY</span><h2>已发布的分析视图</h2></div><div className="next-search"><Search size={17}/><input aria-label="搜索已发布看板" placeholder="搜索看板或页面…" value={query} onChange={e=>setQuery(e.target.value)}/>{query && <button aria-label="清除搜索" onClick={()=>setQuery("")}><X size={14}/></button>}</div></div>
      {error && <div role="alert" className="next-error">目录加载失败：{error}<Button onClick={()=>void refresh()}>重新加载</Button></div>}
      {!index && !error && <div className="next-empty"><Spinner/><p>正在读取可访问的分析目录…</p></div>}
      {index && !menus.length && <div className="next-empty"><Compass size={32}/><h3>{query ? "没有匹配的分析视图" : "第一个发现，从一个看板开始"}</h3><p>{query ? "试试其他名称，或清除搜索。" : index.canWork ? "在设计空间连接数据、构建看板并发布，之后即可在此查看。" : "管理员发布并授权后，你可以在这里查看分析内容。"}</p>{query ? <Button onClick={()=>setQuery("")}>清除搜索</Button> : index.canWork ? <Link className="btn" to="/workspace">前往设计空间</Link> : null}</div>}
      <div className="next-explore-grid">{menus.map((m,i)=><article className="next-explore-card" key={m.reportId}><div className="next-card-kicker"><span className="next-card-index">{String(i+1).padStart(2,"0")}</span><span className="next-pill">已发布</span></div><Link className="next-card-title" to={publishedHref(m.reportId,m.startPageId)}><h3>{m.name}</h3><ArrowUpRight size={21}/></Link><div className="next-page-chips">{m.pages.slice(0,3).map(p=><Link to={publishedHref(m.reportId,p.id)} key={p.id}>{p.name}</Link>)}{m.pages.length>3&&<span>+{m.pages.length-3} 页</span>}</div><footer><span>{m.pages.length} 个分析页面</span><span>{new Date(m.publishedAt).toLocaleDateString("zh-CN")}</span></footer></article>)}</div>
    </section>
    <div className="next-bottom-note"><RefreshCw size={13}/>目录定时更新；查询、导出和交互均遵循当前账号权限。</div>
  </div>;
}
export function WorkspaceOnly({ children }: { children: ReactNode }) {
  const { index, error, refresh } = usePublications();
  if(!index) return <div className="next-empty">{error ? <><p>{error}</p><Button onClick={()=>void refresh()}>重试</Button></> : <Spinner/>}</div>;
  return index.canWork ? children : <Navigate to="/" replace/>;
}
