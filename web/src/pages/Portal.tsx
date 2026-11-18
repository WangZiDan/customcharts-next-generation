import { createContext, useCallback, useContext, useEffect, useRef, useState, type MouseEvent, type ReactNode } from "react";
import { Link, Navigate, Outlet, useLocation, useMatch, useSearchParams } from "react-router-dom";
import { ArrowUpRight, BookOpen, ChartNoAxesCombined, ChevronDown, ChevronRight, Clock3, Compass, Database, LayoutDashboard, Menu, Plus, RefreshCw, Search, ShieldCheck, Star, X } from "lucide-react";
import type { PublicationIndex } from "../../../shared/publications.ts";
import { publishedHref } from "../../../shared/publications.ts";
import { api } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { Button, Spinner } from "../ui.tsx";
import { AccountMenu } from "./AccountMenu.tsx";
import { WorkspaceThemeControl } from "../workspace/WorkspaceTheme.tsx";
import { addRecent, dashboardOrder, defaultDashboard, parsePreferences, preferenceKey, reconcilePreferences, searchCatalog, type PortalPreferences } from './portal-preferences.ts';
import "../styles/portal.css";
import "../next/next-product.css";
import "../styles/portal-navigation.css";
import "../styles/ui-foundation.css";
import { searchFocusIndex } from "./search-keyboard.ts";

const PublicationContext = createContext<{ index: PublicationIndex | null; error: string; refresh(): Promise<void>; recordRecent(id: string): void }>({ index: null, error: "", refresh: async () => {}, recordRecent: () => {} });
export const usePublications = () => useContext(PublicationContext);

export function PortalShell() {
  const { user } = useAuth();
  return <AccountPortal key={user?.id} />;
}
function AccountPortal() {
  const { user } = useAuth();
  const location = useLocation();
  const currentReportId = useMatch("/view/:id")?.params.id;
  const [params] = useSearchParams();
  const [index, setIndex] = useState<PublicationIndex | null>(null), [error, setError] = useState("");
  const storageKey = user ? preferenceKey(user.id) : null;
  const [prefs, setPrefs] = useState<PortalPreferences>(() => {
    try { return parsePreferences(storageKey ? localStorage.getItem(storageKey) : null); } catch { return parsePreferences(null); }
  });
  const [storageError, setStorageError] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const [query, setQuery] = useState('');
  const searchInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    if (!storageKey) return;
    try { localStorage.setItem(storageKey, JSON.stringify(prefs)); setStorageError(''); }
    catch { setStorageError('浏览器无法保存偏好；本次会话仍可使用。'); }
  }, [prefs, storageKey]);
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k' && !document.querySelector('.viewer-stage.is-fullscreen') && !searchInput.current?.closest('[inert]')) {
        event.preventDefault(); setSearchOpen(true); searchInput.current?.focus();
      }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, []);
  const recordRecent = useCallback((id: string) => {
    if (index?.menus.some(m => m.reportId === id)) setPrefs(old => ({ ...old, recent: addRecent(old.recent, id) }));
  }, [index]);
  const [mobileOpen, setMobileOpen] = useState(false);
  const toggle = useRef<HTMLButtonElement>(null);
  const side = useRef<HTMLElement>(null);
  const generation = useRef(0);
  const [mobile, setMobile] = useState(() => matchMedia("(max-width: 760px)").matches);
  const refresh = useCallback(async () => {
    const seq = ++generation.current;
    try { const data = await api.publications(); if (seq === generation.current) { setIndex(data); setPrefs(old => reconcilePreferences(old, data.menus)); setError(""); } }
    catch(e) { if (seq === generation.current) { setIndex(null); setError(e instanceof Error ? e.message : "目录暂时不可用"); } }
  }, []);
  useEffect(() => { void refresh(); const poll = setInterval(() => void refresh(), 30000); const on = () => void refresh(); window.addEventListener("cc:publications", on); return () => { generation.current++; clearInterval(poll); window.removeEventListener("cc:publications", on); }; }, [user?.id, refresh]);
  useEffect(() => { setMobileOpen(false); setSearchOpen(false); setQuery(""); }, [location.pathname, location.search]);
  useEffect(() => { const m = matchMedia("(max-width: 760px)"); const change = () => { setMobile(m.matches); setMobileOpen(false); }; m.addEventListener("change", change); return () => m.removeEventListener("change", change); }, []);
  useEffect(() => {
    if (!mobileOpen) return;
    const rail = side.current;
    const initial = rail?.querySelector<HTMLElement>('.next-published-nav a[aria-current]')
      ?? rail?.querySelector<HTMLElement>('.next-published-nav a')
      ?? rail?.querySelector<HTMLElement>('.next-drawer-close');
    initial?.focus();
    const key = (e: KeyboardEvent) => {
      if(e.key === "Escape") { setMobileOpen(false); requestAnimationFrame(() => toggle.current?.focus()); }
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
    { label: "探索", to: "/", icon: Compass, active: location.pathname === "/" },
    ...(canWork ? [{ label: "设计空间", to: "/workspace", icon: LayoutDashboard, active: isWorkspace && !section }, { label: "数据图谱", to: "/workspace?section=catalog", icon: BookOpen, active: isWorkspace && section === "catalog" }] : []),
    ...(user?.role === "editor" ? [
      { label: "数据连接", to: "/workspace?section=sources", icon: Database, active: isWorkspace && section === "sources" },
      { label: "访问与协作", to: "/workspace?section=users", icon: ShieldCheck, active: isWorkspace && section === "users" },
    ] : []),
  ];
  const menus = index?.menus ?? [];
  const preferred = defaultDashboard(menus, user?.homeReportId);
  const dashboards = dashboardOrder(menus, prefs, preferred?.reportId, currentReportId);
  const results = searchCatalog(menus, query);
  const closeMobile = () => { setMobileOpen(false); requestAnimationFrame(() => toggle.current?.focus()); };
  const onNavLink = (event: MouseEvent<HTMLAnchorElement>) => {
    if (mobileOpen && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) closeMobile();
  };
  const toggleStar = (id: string, button: HTMLButtonElement) => {
    setPrefs(old => ({
      ...old,
      starred: old.starred.includes(id) ? old.starred.filter(saved => saved !== id) : addRecent(old.starred, id),
    }));
    // A keyed row can move in the DOM when its favorite changes.
    if (document.activeElement === button) requestAnimationFrame(() => {
      if (button.isConnected && document.activeElement === document.body) button.focus();
      if (button.matches(':focus-visible')) button.scrollIntoView({ block: 'nearest' });
    });
  };
  return <PublicationContext.Provider value={{ index, error, refresh, recordRecent }}>
    <div className={`next-shell ${prefs.collapsed ? "nav-collapsed" : ""} ${prefs.compact ? "density-compact" : ""}`}>
      <a className="workspace-skip-link" href="#workspace-content" inert={mobile && mobileOpen} onClick={e => { e.preventDefault(); document.getElementById("workspace-content")?.focus(); }}>跳到工作区</a>
      {mobileOpen && <button className="next-scrim" aria-label="关闭导航" onClick={closeMobile} />}
      <aside id="global-navigation" ref={side} className={`next-rail ${mobileOpen ? "is-open" : ""}`} inert={mobile && !mobileOpen} aria-label="主导航">
        <div className="next-rail-head">
          <Link className="next-brand" to="/" onClick={onNavLink}><span className="next-mark"><ChartNoAxesCombined size={23}/></span><span>CustomCharts</span></Link>
          {mobile && <button className="next-drawer-close" onClick={closeMobile} aria-label="关闭主导航"><X size={18}/></button>}
        </div>
        <h2 className="next-rail-label">已发布看板 {index && <span>{dashboards.length}<span className="sr-only"> 个看板</span></span>}</h2>
        <nav className="next-published-nav" aria-label="已发布看板">
          {!index && !error && <p role="status"><Spinner/> 正在加载看板…</p>}
          {dashboards.length > 0 && <ul className="next-report-list">{dashboards.map(menu => {
            const { reportId, name, startPageId } = menu;
            const starred = prefs.starred.includes(reportId);
            const recent = prefs.recent.includes(reportId);
            const isDefault = preferred?.reportId === reportId;
            const description = [isDefault && "默认看板", recent && "最近打开"].filter(Boolean).join("，");
            const Icon = recent ? Clock3 : LayoutDashboard;
            return <li className="next-report-link" key={reportId}>
              <Link to={publishedHref(reportId, startPageId)} onClick={onNavLink}
                aria-current={reportId === currentReportId ? "page" : undefined}
                aria-description={description || undefined} title={description ? `${name} · ${description}` : name}>
                <Icon size={16} aria-hidden="true"/><span>{name}</span>
                {isDefault && <small aria-hidden="true">默认</small>}
              </Link>
              <button type="button" aria-label={`${starred ? "取消收藏" : "收藏"} ${name}`} aria-pressed={starred}
                onClick={event => toggleStar(reportId, event.currentTarget)}><Star size={15} aria-hidden="true"/></button>
            </li>;
          })}</ul>}
          {index && !dashboards.length && <p>暂无可访问的已发布看板。</p>}
          {error && <div className="next-inline-error" role="alert">目录暂时不可用<Button size="sm" onClick={() => void refresh()}>重试</Button></div>}
        </nav>
        <nav className="next-primary-nav" aria-label="工作空间">{links.map(({icon:Icon,...l}) => <Link key={l.to} to={l.to} onClick={onNavLink} aria-current={l.active ? "page" : undefined} className={l.active ? "active" : ""}><Icon size={18} aria-hidden="true"/><span>{l.label}</span></Link>)}</nav>
        <div className="next-rail-footer"><label className="next-density">显示密度<select aria-label="显示密度" value={prefs.compact ? 'compact' : 'comfortable'} onChange={e => setPrefs(old => ({ ...old, compact: e.target.value === 'compact' }))}><option value="compact">紧凑</option><option value="comfortable">舒适</option></select></label><small role="status">{storageError || '收藏、最近打开和显示偏好仅保存在此账号、此浏览器。'}</small><WorkspaceThemeControl/><AccountMenu/></div>
      </aside>
      <div className="next-stage" inert={mobile && mobileOpen}>
        <header className="next-topbar">
          <button ref={toggle} className="next-mobile-menu" aria-label={mobile ? "打开主导航" : prefs.collapsed ? "展开主导航" : "收起主导航"} aria-controls="global-navigation" aria-expanded={mobile ? mobileOpen : !prefs.collapsed} onClick={() => mobile ? setMobileOpen(true) : setPrefs(old => ({ ...old, collapsed: !old.collapsed }))}><Menu size={20}/></button>
          <div className="next-breadcrumb">工作空间 <ChevronRight size={13}/><strong>{title}</strong></div>
          <div className="next-global-search" onBlur={e => { if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSearchOpen(false); }} onKeyDown={e => {
            if (e.key === 'Escape') { e.stopPropagation(); searchInput.current?.focus(); setSearchOpen(false); return; }
            if (!searchOpen || e.nativeEvent.isComposing || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
            const targets = Array.from(e.currentTarget.querySelectorAll<HTMLAnchorElement>('#global-search-results a[href]'));
            const current = targets.indexOf(document.activeElement as HTMLAnchorElement);
            if (document.activeElement !== searchInput.current && current < 0) return;
            const next = searchFocusIndex(e.key, current, targets.length);
            if (next !== null) { e.preventDefault(); (next === -1 ? searchInput.current : targets[next])?.focus(); }
          }}>
            <div className="next-search"><Search size={16}/><input ref={searchInput} aria-label="全局搜索已发布看板" aria-describedby="global-search-help" placeholder="搜索看板 / 页面 · Ctrl K" value={query} onFocus={() => setSearchOpen(true)} onChange={e => { setQuery(e.target.value); setSearchOpen(true); }}/><button type="button" aria-label={searchOpen ? "收起搜索结果" : "显示搜索结果"} aria-expanded={searchOpen} aria-controls={searchOpen ? "global-search-results" : undefined} onClick={() => setSearchOpen(open => !open)}><ChevronDown size={16} aria-hidden="true"/></button></div>
            <span id="global-search-help" className="sr-only">输入看板或页面名称。上下方向键浏览结果，Enter 打开，Escape 关闭。Ctrl 或 Command 加 K 聚焦搜索。</span>
            {searchOpen && <nav id="global-search-results" className="next-search-results" aria-label="搜索结果">
              {!index ? <p>{error ? '目录暂时不可用，请重试。' : '正在加载授权目录…'}</p> : <>{results.slice(0, 20).map(m => <Link key={m.reportId} to={publishedHref(m.reportId, m.startPageId)}>{m.name}<small>{m.pages.length} 页</small></Link>)}{results.length === 0 && <p>没有匹配的已发布看板</p>}</>}
              {results.length > 20 && <p>显示前 20 个结果，请输入更多关键词。</p>}
              {error && <button onClick={() => void refresh()}>重试目录</button>}
              <button onClick={() => { searchInput.current?.focus(); setSearchOpen(false); }}>关闭搜索</button>
            </nav>}
          </div>
        </header>
        <main id="workspace-content" tabIndex={-1} aria-label={title} className="next-content"><Outlet/></main>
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
  const preferred = defaultDashboard(index?.menus ?? [], user?.homeReportId);
  return <div className="next-page next-explore">
    <section className="next-explore-intro"><div><h1>探索看板</h1><p>已发布且获授权的分析视图</p></div><div className="next-hero-actions">{preferred && <Link className="btn btn-primary" to={publishedHref(preferred.reportId,preferred.startPageId)}>打开默认看板 <ArrowUpRight size={16}/></Link>}{index?.canWork && <Link className="btn" to="/workspace">设计空间 <Plus size={15}/></Link>}</div></section>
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
