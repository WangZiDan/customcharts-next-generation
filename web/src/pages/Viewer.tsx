import { composeViewerFilters } from '../../../shared/navigation-filter-range.ts';
import { readParameterTransfer, validateParameterTransfer } from '../visuals/parameter-transfer.ts';
// 查看端只改变呈现方式，不写入已发布的看板设计。
import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
  ArrowLeft, Check, ChevronDown, CircleAlert, Maximize2, Minimize2,
  Minus, MoreHorizontal, MoveHorizontal, PanelLeft, Pencil, Plus, RefreshCw, Scan,
} from "lucide-react";
import type { PublishedReport, FilterDef } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { mobilePageReason } from "../canvas/mobile-layout.ts";
import { ReportCanvas } from "../canvas/ReportCanvas.tsx";
import { ExportMenu } from "../export/ExportMenu.tsx";
import { Button, IconButton, Spinner, toast } from "../ui.tsx";
import { clearDataCache } from "../visuals/host.tsx";
import { fmtTime } from "./Home.tsx";
import "../styles/precision-viewer.css";
import "../styles/next-reader.css";
import { usePublications } from "./Portal.tsx";
import { ReaderRail } from "./ReaderRail.tsx";
import { activeButtonFilters, applyButtonFilters, removeButtonFilter, type ButtonFilterState } from "./button-filter-state.ts";
import { replaceReaderFilter, withoutPageFilters } from "./reader-state.ts";

type Zoom = "fit" | "page" | number;
const ZOOM_STEPS = [0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 2.5, 3];
const MOBILE_READER_QUERY = "(max-width: 600px)";
const DESKTOP_READER_QUERY = "(min-width: 1024px)";

export function Viewer({devicePreview = false}: {devicePreview?:boolean} = {}) {
  const { id } = useParams();
  const nav = useNavigate();
  const needsParameter = !devicePreview && window.history?.state?.usr?.requiresParameter === true;
  const incomingParameter = id && needsParameter ? readParameterTransfer(id) : undefined;
  const [params, setParams] = useSearchParams();
  const review = devicePreview || params.get("review") === "1";
  const intentKey = `${id}:${review}:${needsParameter ? incomingParameter?.token??"missing" : "ordinary"}`;
  const requestedPage = params.get("page");
  const [publishing, setPublishing] = useState(false);
  const [compactReading, setCompactReading] = useState(false);
  const [{ smallScreen, desktopScreen }, setViewport] = useState(() => ({
    smallScreen: window.matchMedia(MOBILE_READER_QUERY).matches,
    desktopScreen: window.matchMedia(DESKTOP_READER_QUERY).matches,
  }));
  const desktopReader = !review && desktopScreen;
  useEffect(() => {
    const mobile = window.matchMedia(MOBILE_READER_QUERY);
    const desktop = window.matchMedia(DESKTOP_READER_QUERY);
    const update = () => setViewport({ smallScreen: mobile.matches, desktopScreen: desktop.matches });
    mobile.addEventListener("change", update);
    desktop.addEventListener("change", update);
    return () => {
      mobile.removeEventListener("change", update);
      desktop.removeEventListener("change", update);
    };
  }, []);
  const { user } = useAuth();
  const { index, recordRecent } = usePublications();
  const [report, setReport] = useState<PublishedReport | null>(null);
  const [error, setError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  // 自动刷新失败但仍保留着上次的内容时的提示
  const [stale, setStale] = useState("");
  const [loadedIntent,setLoadedIntent]=useState("");
  const refreshNow = useRef<() => void>(() => {});
  const recorded = useRef('');
  const [pageId, setPageId] = useState("");
  const [token, setToken] = useState(0);
  const [zoom, setZoom] = useState<Zoom>("fit");
  const [scale, setScale] = useState(1);
  const [full, setFull] = useState(false);
  const [windowFull, setWindowFull] = useState(false);
  const stage = useRef<HTMLDivElement>(null);
  const fullscreenButton = useRef<HTMLButtonElement>(null);
  const fullWanted = useRef(false);
  const nativeFull = useRef(false);
  const beforeFull = useRef<{ zoom: Zoom; x: number; y: number } | null>(null);
  const restoreFrame = useRef(0);
  const [pageContext, setPageContext] = useState<Record<string, FilterDef[]>>({});
  const [buttonFilters, setButtonFilters] = useState<Record<string,ButtonFilterState[]>>({});
  const [readerFilters, setReaderFilters] = useState<Record<string, FilterDef[]>>({});
  const [railOpen, setRailOpen] = useState(false);
  const railToggle = useRef<HTMLButtonElement>(null);
  const railClose = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (railOpen) railClose.current?.focus({ preventScroll: true });
  }, [railOpen]);
  const closeRail = () => { setRailOpen(false); railToggle.current?.focus(); };

  useEffect(() => {
    const key = `${user?.id}:${report?.id}`;
    if (!review && report && recorded.current !== key && index?.menus.some(m => m.reportId === report.id)) {
      recorded.current = key;
      recordRecent(report.id);
    }
  }, [report, index, review, user?.id, recordRecent]);

  const restoreView = useCallback(() => {
    fullWanted.current = false;
    nativeFull.current = false;
    setFull(false);
    setWindowFull(false);
    const saved = beforeFull.current;
    beforeFull.current = null;
    if (saved) {
      setZoom(saved.zoom);
      // Allow the viewport observer to recalculate fit before restoring scroll.
      cancelAnimationFrame(restoreFrame.current);
      restoreFrame.current = requestAnimationFrame(() => {
        restoreFrame.current = requestAnimationFrame(() => {
          const canvas = stage.current?.querySelector(".canvas-wrap");
          canvas?.scrollTo(saved.x, saved.y);
          fullscreenButton.current?.focus({ preventScroll: true });
        });
      });
    }
  }, []);

  const exitFull = useCallback(() => {
    fullWanted.current = false;
    if (stage.current && document.fullscreenElement === stage.current) {
      void document.exitFullscreen().catch(() => toast("暂时无法退出全屏，请按 Esc", "error"));
    }
    restoreView();
  }, [restoreView]);

  useEffect(() => {
    const onChange = () => {
      if (stage.current && document.fullscreenElement === stage.current) {
        nativeFull.current = true;
        setWindowFull(false);
        // A delayed native request must not reopen a view the user already left.
        if (!fullWanted.current) void document.exitFullscreen().catch(() => {});
      } else if (nativeFull.current) {
        restoreView();
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && fullWanted.current) exitFull();
    };
    document.addEventListener("fullscreenchange", onChange);
    window.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("fullscreenchange", onChange);
      window.removeEventListener("keydown", onKey);
      cancelAnimationFrame(restoreFrame.current);
    };
  }, [exitFull, restoreView]);

  useEffect(() => {
    if (!full) return;
    const onTab = (event: KeyboardEvent) => {
      if (event.key !== "Tab" || !stage.current) return;
      const controls = Array.from(stage.current.querySelectorAll<HTMLElement>(
        'a[href], button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]',
      )).filter((el) => el.tabIndex >= 0 && el.getClientRects().length > 0 && !el.closest('[inert]'));
      const first = controls[0], last = controls[controls.length - 1];
      if (!first || !last) return;
      if (event.shiftKey && (document.activeElement === first || !stage.current.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || !stage.current.contains(document.activeElement))) {
        event.preventDefault(); first.focus();
      }
    };
    window.addEventListener("keydown", onTab);
    return () => window.removeEventListener("keydown", onTab);
  }, [full]);

  const toggleFull = () => {
    if (fullWanted.current) { exitFull(); return; }
    const target = stage.current;
    if (!target) return;
    const canvas = target.querySelector(".canvas-wrap");
    beforeFull.current = { zoom, x: canvas?.scrollLeft ?? 0, y: canvas?.scrollTop ?? 0 };
    fullWanted.current = true;
    setFull(true);
    setWindowFull(true);
    // The same mounted canvas also fills embedded browsers that deny native fullscreen.
    if (document.fullscreenEnabled && target.requestFullscreen) {
      void target.requestFullscreen().catch(() => {
        if (fullWanted.current) setWindowFull(true);
      });
    }
  };

  useEffect(() => {
    if (!report || report.id !== id || loadedIntent!==intentKey || (needsParameter&&!incomingParameter?.resolved)) return;
    setPageId(
      (needsParameter ? incomingParameter?.pageId : undefined) ??
      report.doc.pages.find((page) => page.id === requestedPage)?.id ??
      report.doc.pages.find((page) => page.id === report.publicationMenu?.startPageId)?.id ??
      report.doc.pages[0]?.id ?? "",
    );
  }, [requestedPage, report?.id, report?.doc.pages]);

  const selectPage = (nextId: string) => {
    if(needsParameter){if(nextId!==incomingParameter?.pageId)toast("参数仅适用于受理页，请返回来源重新打开");return;}
    setPageId(nextId);
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.set("page", nextId);
      return next;
    });
  };

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    let inFlight = false;
    let hasReport = false;
    restoreView();
    setZoom("fit");
    setReport(null);
    setLoadedIntent("");
    recorded.current = "";
    setRailOpen(false);
    setPageId("");
    setError("");
    setStale("");
    setPageContext({});
    setReaderFilters({});
    setButtonFilters({});
    clearDataCache();
    const run = async () => {
      // Initial load, polling and local retries share one request lifecycle.
      if (cancelled || inFlight) return;
      inFlight = true;
      setRefreshing(true);
      try {
        if(needsParameter){if(review)throw new Error("参数上下文不能用于草稿");await validateParameterTransfer(id);}
        const r = await (review ? api.review(id) : api.published(id));
        const incoming=needsParameter?readParameterTransfer(id):undefined;
        if(needsParameter&&(!incoming?.resolved||!r.doc.pages.some(p=>p.id===incoming.pageId)))throw new Error("受理页或参数上下文不可用，请从来源重新打开");
        if (cancelled) return;
        hasReport = true;
        setReport(r);
        setLoadedIntent(intentKey);
        setError("");
        setStale("");
        setPageId((current) => incoming?.pageId ?? (r.doc.pages.some((p) => p.id === current) ? current : (
          r.doc.pages.find((p) => p.id === requestedPage)?.id ??
          r.doc.pages.find((p) => p.id === r.publicationMenu?.startPageId)?.id ??
          r.doc.pages[0]?.id ?? ""
        )));
        document.title = `${!review && r.publicationMenu ? r.publicationMenu.name : r.name} · CustomCharts`;
        clearDataCache();
        setToken((n) => n + 1);
      } catch (e: unknown) {
        if (cancelled) return;
        const failure = e as { status?: number; message?: string } | null;
        const message = failure?.message || "加载失败，请稍后重试";
        // 登录失效、权限被收回、看板下线：必须停止展示。其余（断网、服务暂时出错）保留上次内容。
        const status = failure?.status;
        if (needsParameter || status === 401 || status === 403 || status === 404) {
          hasReport = false;
          exitFull();
          setError(message);
          setReport(null);
          setStale("");
          clearDataCache();
        } else if (hasReport) {
          setStale(message);
        } else {
          setError(message);
        }
      } finally {
        inFlight = false;
        if (!cancelled) setRefreshing(false);
      }
    };
    refreshNow.current = () => { void run(); };
    void run();
    const timer = setInterval(() => { void run(); }, 30000);
    return () => {
      cancelled = true;
      refreshNow.current = () => {};
      clearInterval(timer);
      clearDataCache();
      document.title = "CustomCharts";
    };
  }, [id, review, user?.id, exitFull, restoreView, intentKey, needsParameter]);

  if (error) return (
    <div className="viewer-error" role="alert">
      <CircleAlert size={26} /><h1>暂时无法打开看板</h1><p>{error}</p>
      <Button onClick={() => refreshNow.current()} loading={refreshing} aria-busy={refreshing}>{refreshing ? "正在重试…" : "重试打开看板"}</Button>
      {!devicePreview && <Button onClick={() => nav("/")}>返回展示首页</Button>}
    </div>
  );
  if (!report || report.id!==id || loadedIntent!==intentKey || (needsParameter&&!incomingParameter?.resolved)) return <div className="boot"><Spinner size={22} /></div>;
  const page = report.doc.pages.find((p) => p.id === pageId) ?? report.doc.pages[0];
  const buttonConditions = review ? [] : activeButtonFilters(page,report.model,buttonFilters[page?.id ?? ""] ?? []);
  const readerConditions = [...(readerFilters[page?.id ?? ""] ?? []).map(filter=>({filter,source:"我的页面筛选"})),...buttonConditions];
  const viewerFilters = composeViewerFilters(report.doc.filters ?? [], pageContext[page?.id ?? ''] ?? [], readerConditions.map(c=>c.filter));
  const removeCondition = (filterId:string) => { if(page) {
    setReaderFilters(old=>({...old,[page.id]:(old[page.id]??[]).filter(filter=>filter.id!==filterId)}));
    setButtonFilters(old=>({...old,[page.id]:removeButtonFilter(old[page.id]??[],filterId)}));
  } };
  const reportName = !review && report.publicationMenu ? report.publicationMenu.name : report.name;
  const percentage = Math.round(scale * 100);
  const stepZoom = (direction: -1 | 1) => {
    const next = direction > 0
      ? ZOOM_STEPS.find((value) => value > scale + 0.005) ?? 3
      : [...ZOOM_STEPS].reverse().find((value) => value < scale - 0.005) ?? 0.25;
    setZoom(next);
  };

  return (
    <div className={`viewer viewer-workspace next-reader${desktopReader ? " desktop-reader" : ""} ${smallScreen && (!review || devicePreview) && compactReading && page && !mobilePageReason(page) ? "mobile-reader-active" : ""}`}>
      <div ref={stage} className={`viewer-stage ${full ? "is-fullscreen" : ""}`} data-overlay-root={full ? "" : undefined} role={full ? "dialog" : "region"} aria-modal={full || undefined} aria-label={`${reportName}看板`}>
        {stale && <div className="viewer-stale" role="status">
          <CircleAlert size={14} aria-hidden="true" />
          <span>数据刷新失败，当前显示的是上次成功加载的内容（{stale}）。系统会继续自动重试。</span>
          <button type="button" onClick={() => refreshNow.current()} disabled={refreshing} aria-busy={refreshing}>{refreshing ? "正在重试…" : "立即重试"}</button>
        </div>}
        <div className="viewer-toolbar" aria-label="看板显示工具">
      <div className="viewer-header">
        <div className="viewer-heading">
          {review && !devicePreview && <IconButton label="返回设计工作台" onClick={() => nav("/workspace")}><ArrowLeft size={18} /></IconButton>}
          <div className="viewer-heading-copy">
            <div className="viewer-title-row">
              <h1 title={reportName}>{reportName}</h1>
              <span className={`viewer-status ${review ? "is-review" : ""}`}>{review ? <Pencil size={12} /> : <Check size={12} />}{review ? "设计预览" : "已发布"}</span>
            </div>
            <span className="viewer-meta">{review ? "设计更新于" : "发布于"} {fmtTime(report.publishedAt)}</span>
          </div>
        </div>
        <div className="viewer-actions">
          <IconButton label="刷新数据" onClick={() => { clearDataCache(); setToken((t) => t + 1); }}><RefreshCw size={16} /></IconButton>
          {report.allowExport && !review && !needsParameter && <ExportMenu
            mode="published" reportId={report.id} name={report.name} model={report.model} doc={report.doc} page={page}
            renderTrigger={(onClick, busy) => <IconButton label="更多操作" onClick={onClick} disabled={busy}><MoreHorizontal size={18} /></IconButton>}
          />}
          {review && !devicePreview && (user?.role === "editor" || report.permissions?.includes("design")) && (
            <Button icon={<Pencil size={14} />} onClick={() => nav(`/edit/${report.id}`)}>编辑设计</Button>
          )}
          {review && !devicePreview && report.permissions?.includes("publish") && (
            <Button variant="primary" loading={publishing} onClick={async () => {
              setPublishing(true);
              try {
                await api.publish(report.id, { visibility: "users", viewerIds: [], allowExport: false });
                window.dispatchEvent(new Event("cc:publications"));
                toast("看板已发布", "success");
                nav(`/view/${report.id}`);
              } catch (e: any) { toast(e.message, "error"); }
              finally { setPublishing(false); }
            }}>发布此设计</Button>
          )}
        </div>
      </div>

          <div className="viewer-page-switch">
            <button ref={railToggle} type="button" className="reader-navigation-toggle" aria-expanded={railOpen} aria-controls="reader-navigation" onClick={() => setRailOpen(open => !open)}><PanelLeft size={15} /><span>目录与筛选{readerConditions.length ? ` · ${readerConditions.length}` : ""}</span></button>
            {report.doc.pages.length > 1 ? <label className="viewer-page-select">
              <select aria-label="当前看板页面" value={page?.id ?? ""} onChange={(e) => selectPage(e.target.value)}>
                {report.doc.pages.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select><ChevronDown size={14} aria-hidden="true" />
            </label> : <span className="viewer-current-page" title={page?.name}>{page?.name ?? "看板"}</span>}
            <span className="viewer-page-count">{Math.max(0, report.doc.pages.findIndex((p) => p.id === page?.id)) + 1} / {report.doc.pages.length}</span>
          </div>
          <div className="viewer-display-controls">
            <button type="button" className="viewer-mode" aria-pressed={zoom === "fit"} onClick={() => setZoom("fit")} title="看板铺满可用宽度，长内容向下滚动"><MoveHorizontal size={15} /><span>适应宽度</span></button>
            <div className="viewer-zoom-controls" role="group" aria-label="看板缩放">
              <IconButton label="缩小看板" disabled={scale <= 0.25} onClick={() => stepZoom(-1)}><Minus size={14} /></IconButton>
              <select aria-label="看板缩放比例" value={typeof zoom === "number" ? String(zoom) : "auto"} onChange={(e) => { if (e.target.value !== "auto") setZoom(Number(e.target.value)); }}>
                {typeof zoom !== "number" && <option value="auto">{percentage}%</option>}
                {ZOOM_STEPS.map((value) => <option key={value} value={value}>{Math.round(value * 100)}%</option>)}
              </select>
              <IconButton label="放大看板" disabled={scale >= 3} onClick={() => stepZoom(1)}><Plus size={14} /></IconButton>
            </div>
            <button type="button" className="viewer-mode" aria-pressed={zoom === "page"} onClick={() => setZoom("page")} title="完整显示整张看板"><Scan size={15} /><span>完整显示</span></button>
            <span className="viewer-tool-divider" />
            <button ref={fullscreenButton} type="button" className={`viewer-fullscreen ${full ? "active" : ""}`} onClick={toggleFull} aria-label={full ? "退出全屏" : "全屏查看看板"} title={full ? "退出全屏（Esc）" : "仅看板区域全屏"}>
              {full ? <Minimize2 size={15} /> : <Maximize2 size={15} />}<span>{full ? "退出全屏" : "全屏查看"}</span>
            </button>
            {full && windowFull && <span className="viewer-window-full">窗口内全屏</span>}
          </div>
        </div>
        <div className={`reader-body ${railOpen ? "reader-rail-open" : ""}`}>
          <div id="reader-navigation" className="reader-navigation" hidden={!railOpen} onKeyDown={e => { if (e.key === 'Escape') { e.stopPropagation(); closeRail(); } }}>
            <button ref={railClose} className="reader-close" onClick={closeRail}>关闭目录与筛选</button>
            <ReaderRail report={report} pageId={page?.id ?? ""} userId={devicePreview ? undefined : user?.id} review={review}
              selectPage={next => { selectPage(next); closeRail(); }}
              filters={readerConditions.map(item=>item.filter)} filterSources={Object.fromEntries(readerConditions.map(item=>[item.filter.id,item.source]))}
              addFilter={filter => { if (page) setReaderFilters(old => ({ ...old, [page.id]: replaceReaderFilter(old[page.id] ?? [], filter) })); }}
              removeFilter={removeCondition}
              resetFilters={() => { if (page) { setReaderFilters(old => ({ ...old, [page.id]: [] })); setButtonFilters(old=>({...old,[page.id]:[]})); } }}
              context={pageContext[page?.id ?? ""] ?? []}
              clearContext={() => { if (page) setPageContext(old => ({ ...old, [page.id]: [] })); }} />
          </div>
          <div className="reader-document">
        {smallScreen && (!review || devicePreview) && page && <div className="mobile-reading-control">
          <button type="button" aria-pressed={compactReading && !mobilePageReason(page)} disabled={!!mobilePageReason(page)} onClick={() => setCompactReading(value => !value)}>{compactReading && !mobilePageReason(page) ? "恢复原始画布" : "手机单列阅读"}</button>
          <span role="status">{mobilePageReason(page) ?? (compactReading ? "单列阅读 · 不改变已保存布局" : "可切换为易读的单列布局")}</span>
        </div>}
        {review && <div className="viewer-context">{devicePreview ? "设备预览：仅已保存版本，不保存、发布或执行按钮动作。" : "正在预览已保存的设计，发布后才会更新展示页面。"}</div>}
        {page && !!pageContext[page.id]?.length && <div className="viewer-context"><span>正在查看上一页所选记录</span><Button size="sm" variant="ghost" onClick={() => setPageContext((p) => ({ ...p, [page.id]: [] }))}>清除跳转筛选</Button></div>}
        {needsParameter && <div className="viewer-context" role="status">跨看板单键上下文已验证；仅受理页生效，固定筛选与权限仍生效。临时上下文5分钟有效，刷新丢失时须从来源重新打开；当前模式不导出。</div>}
        {page ? <ReportCanvas
          desktopReader={desktopReader} compactReading={smallScreen && compactReading && (!review || devicePreview)} filterBar zoom={zoom} onScale={setScale} key={page.id} mode={review ? "draft" : "published"}
          readOnlyPreview={devicePreview} reportId={report.id} page={page} pageIds={report.doc.pages.map(p => p.id)} model={report.model} themeDef={report.doc.theme}
          navigationContext={needsParameter?incomingParameter?.token:undefined}
          parameterFilters={[...(pageContext[page.id]??[]),...(readerFilters[page.id]??[]),...buttonConditions.map(c=>c.filter)]}
          reportFilters={viewerFilters.filters} navigationFilterRange={viewerFilters.range} refreshToken={token}
          readerConditions={readerConditions} onRemoveReaderCondition={removeCondition}
          onApplyPageFilter={review ? undefined : (visualId,filters)=>setButtonFilters(old=>({...old,[page.id]:applyButtonFilters(page,report.model,old[page.id]??[],visualId,filters)}))}
          onResetPageFilters={review ? undefined : () => {
            setPageContext(old => withoutPageFilters(old, page.id));
            setReaderFilters(old => withoutPageFilters(old, page.id));
            setButtonFilters(old=>{const next={...old};delete next[page.id];return next;});
          }}
          onGotoReport={review ? undefined : (target,parameter) => nav(`/view/${encodeURIComponent(target)}`,{state:parameter?{requiresParameter:true}:null})}
          onGotoPage={(nextId, filters) => {
            if (report.doc.pages.some((p) => p.id === nextId)) {
              setPageContext((old) => ({ ...old, [nextId]: filters ?? [] }));
              selectPage(nextId);
            }
          }} canExport={!devicePreview && report.allowExport && !needsParameter}
        /> : <div className="viewer-error"><h2>看板还没有可显示的页面</h2><p>请联系看板设计者添加并发布页面。</p></div>}
          </div>
        </div>
      </div>
    </div>
  );
}
