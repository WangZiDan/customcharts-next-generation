import { SlicerBindingDialog } from "./SlicerBindingDialog.tsx";
import { useVisualDeletion } from "./VisualDeletion.tsx";
import { DevicePreview } from "./DevicePreview.tsx";
import { requestedStudioView } from "./studio-structure.ts";
import { StudioOutline } from "./StudioOutline.tsx";
import { usePortalPreferences } from "../workspace/PortalPreferences.tsx";
import "../styles/next-studio.css";
import { SmartAnalysis } from "./SmartAnalysis.tsx";
// 编辑器外壳：顶栏、左侧视图切换（看板 / 数据 / 模型）、页签、自动保存、快捷键、发布。
import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";
import { flushSync } from "react-dom";
import { Link, useNavigate, useParams } from "react-router-dom";
import {
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignHorizontalSpaceAround,
  AlignStartHorizontal,
  AlignStartVertical,
  AlignVerticalSpaceAround,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  ChartColumn,
  Check,
  CircleAlert,
  Copy,
  Database,
  ExternalLink,
  LayoutGrid,
  ListFilter,
  Minus,
  Network,
  Paintbrush,
  Plus,
  Redo2,
  RefreshCw,
  Send,
  Sheet,
  Trash2,
  Undo2,
  Workflow,
} from "lucide-react";
import type { LinkDef, Visual, VisualType } from "../../../shared/types.ts";
import { api, ApiError } from "../api.ts";
import { AccountPermissionsDialog } from "../pages/AccountPermissions.tsx";
import { publishedHref } from "../../../shared/publications.ts";
import { Logo, useAuth } from "../auth.tsx";
import {
  ReportCanvas,
  type CanvasEdit,
  type CanvasContext,
} from "../canvas/ReportCanvas.tsx";
import { fmtTime } from "../pages/Home.tsx";
import { KindBadge } from "../pages/DataSources.tsx";
import { ExportMenu } from "../export/ExportMenu.tsx";
import {
  Button,
  Checkbox,
  CommitInput,
  Dropdown,
  Field,
  IconButton,
  MenuDivider,
  MenuItem,
  Modal,
  NumberInput,
  Select,
  Segmented,
  Spinner,
  TextInput,
  confirmDialog,
  cx,
  toast,
} from "../ui.tsx";
import { setPath } from "../visuals/format.ts";
import { clearDataCache } from "../visuals/host.tsx";
import { FieldsPane } from "./FieldsPane.tsx";
import { CanvasMenu } from "./CanvasMenu.tsx";
import { paintedFormat, withoutMissingFields } from "./actions.ts";
import { FiltersPane } from "./FiltersPane.tsx";
import { DataView, GetDataDialog } from "./GetData.tsx";
import { updateComponentPreference } from "./component-preferences.ts";
import { ComponentLibrary } from "./ComponentLibrary.tsx";
import type { StyleTemplate } from "./style-templates.ts";
import { VizPane } from "./VizPane.tsx";
import {
  addField,
  addLink,
  addLinkedCard,
  addPage,
  addVisual,
  addLibraryComponent,
  alignVisuals,
  groupSelection,
  ungroupSelection,
  autoLayoutFlow,
  columnOf,
  currentPage,
  distributeVisuals,
  duplicatePage,
  isMeasureLike,
  moveVisuals,
  setVisualPositionLock,
  pasteVisuals,
  removeLink,
  removePage,
  reorderVisuals,
  selectedVisuals,
  updateVisual,
  useEditor,
  type AlignMode,
  type EditorView,
} from "./store.ts";

import { groupOf, hasGroups } from "./visual-groups.ts";
import "../styles/precision-editor.css";

// 模型视图用到的连线图库比较大，切到模型视图时才加载
const ModelView = lazy(() =>
  import("./ModelView.tsx").then((m) => ({ default: m.ModelView })),
);

// ------------------------------------------------------------ 自动保存
let saveTimer: ReturnType<typeof setTimeout> | null = null;
let saving: { reportId: string; result: Promise<boolean> } | null = null;

const conflictHint = "服务器上的草稿版本已变化。本页保留当前修改，请保持本页打开，在新标签页核对最新草稿。";
const saveLabels = {
  saved: "已保存", saving: "保存中…", unsaved: "有改动", error: "保存未确认", conflict: "版本冲突",
};

function cancelScheduledSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = null;
}

/** 同一看板的保存、重试和发布前检查共用正在进行的写入。 */
async function saveNow(): Promise<boolean> {
  cancelScheduledSave();
  const s = useEditor.getState();
  if (!s.loaded || s.saveState === "conflict") return false;
  if (s.saveState === "saved") return true;
  if (saving) {
    if (saving.reportId === s.reportId) return saving.result;
    await saving.result;
    return useEditor.getState().reportId === s.reportId && saveNow();
  }

  const result = saveChanges(s.reportId);
  saving = { reportId: s.reportId, result };
  try {
    return await result;
  } finally {
    saving = null;
  }
}

async function saveChanges(reportId: string): Promise<boolean> {
  for (;;) {
    const s = useEditor.getState();
    const sent = { model: s.model, doc: s.doc, name: s.name, revision: s.revision };
    s.set({ saveState: "saving" });
    let result;
    try {
      result = await api.saveReport(reportId, sent);
      if (!Number.isSafeInteger(result?.revision)) throw new Error("Missing save revision");
    } catch (error) {
      const now = useEditor.getState();
      if (now.loaded && now.reportId === reportId && now.revision === sent.revision) {
        cancelScheduledSave();
        now.set({ saveState: error instanceof ApiError && error.status === 409 ? "conflict" : "error" });
      }
      return false;
    }
    const now = useEditor.getState();
    if (!now.loaded || now.reportId !== reportId || now.revision !== sent.revision) return false;
    const clean = now.model === sent.model && now.doc === sent.doc && now.name === sent.name;
    now.set({ saveState: clean ? "saved" : "unsaved", dirty: result.dirty, revision: result.revision });
    if (clean) return true;
    // 这一轮直接发送期间的新编辑，吸收它的防抖定时器。
    cancelScheduledSave();
  }
}

function scheduleSave(): void {
  if (saveTimer) clearTimeout(saveTimer);
  saveTimer = setTimeout(() => void saveNow(), 700);
}

// ------------------------------------------------------------ 发布
function PublishDialog({ onClose }: { onClose: () => void }) {
  const navigate = useNavigate();
  const { user } = useAuth();
  const s = useEditor();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState("");
  const [permissionsOpen, setPermissionsOpen] = useState(false);
  const [menuName, setMenuName] = useState(s.publicationMenu?.name || s.name);
  const [startPageId, setStartPageId] = useState(
    s.doc.pages.some((page) => page.id === s.publicationMenu?.startPageId)
      ? s.publicationMenu!.startPageId
      : (s.doc.pages[0]?.id ?? ""),
  );
  const [menuOrder, setMenuOrder] = useState(s.publicationMenu?.order ?? 0);
  const apply = (r: Awaited<ReturnType<typeof api.publish>>) =>
    s.set({
      publishedAt: r.publishedAt,
      visibility: r.visibility,
      viewerIds: r.viewerIds,
      allowExport: r.allowExport,
      dirty: r.dirty,
      publicationMenu: r.publicationMenu,
    });
  const publish = async () => {
    setBusy(true);
    setFailure("");
    try {
      // 保存没成功就不发布，否则上线的会是服务端的旧稿
      if (!(await saveNow())) {
        setFailure("保存结果未确认，尚未发布。请检查连接后重试。");
        return;
      }
      apply(
        await api.publish(s.reportId, {
          visibility: s.visibility,
          viewerIds: s.viewerIds,
          allowExport: s.allowExport,
          menu: { name: menuName, startPageId, order: menuOrder },
        }),
      );
      toast("已发布到菜单，获得查看权限的账号即可打开", "success");
      onClose();
      navigate(publishedHref(s.reportId, startPageId));
    } catch (e: any) {
      setFailure(`发布失败：${e.message}`);
    } finally {
      setBusy(false);
    }
  };
  const unpublish = async () => {
    if (
      !(await confirmDialog({
        title: "取消发布？",
        body: "发布菜单会下线，其他账号将无法打开这份看板。已保存的设计和账号权限会保留。",
        okText: "取消发布",
        danger: true,
      }))
    )
      return;
    try {
      apply(await api.unpublish(s.reportId));
      onClose();
    } catch (e: any) {
      toast(e.message, "error");
    }
  };
  return (
    <>
      {!permissionsOpen && (
        <Modal
          title="发布到用户菜单"
          onClose={onClose}
          footer={
            <>
              {s.publishedAt && (
                <Button variant="ghost" onClick={unpublish}>
                  取消发布
                </Button>
              )}
              <span className="grow" />
              <Button onClick={onClose}>关闭</Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={!menuName.trim() || !startPageId || s.saveState === "conflict"}
                onClick={publish}
              >
                {failure && s.saveState !== "conflict" ? "重试" : s.publishedAt ? "更新发布菜单" : "发布到菜单"}
              </Button>
            </>
          }
        >
          <p>
            发布后，获得查看权限的账号会在左侧看到这个菜单，点击直接进入展示页面。内部页面会作为子菜单出现。
          </p>
          <Field label="菜单名称">
            <TextInput
              aria-label="菜单名称"
              value={menuName}
              maxLength={120}
              onChange={(event) => setMenuName(event.target.value)}
            />
          </Field>
          <Field label="默认打开页面">
            <Select
              value={startPageId}
              onChange={setStartPageId}
              options={s.doc.pages.map((page) => ({
                value: page.id,
                label: page.name,
              }))}
            />
          </Field>
          <Field label="菜单排序" hint="数字越小越靠前">
            <NumberInput
              value={menuOrder}
              onChange={(value) => setMenuOrder(Math.round(value ?? 0))}
              min={-100000}
              max={100000}
            />
          </Field>
          <p className="muted">
            {s.publishedAt
              ? `上次发布于 ${fmtTime(s.publishedAt)}，本次发布前仍显示上次的设计。`
              : "未发布的设计不会出现在用户菜单中。"}
          </p>
          <p>
            只有勾选「查看」权限的账号才能看到此菜单。设计入口单独保留在工作台。
          </p>
          {(failure || s.saveState === "conflict") && (
            <p className="inline-error" role="alert">
              {s.saveState === "conflict" ? conflictHint : failure}
            </p>
          )}
          {user?.role === "editor" && (
            <Button onClick={() => setPermissionsOpen(true)}>
              打开账号权限清单
            </Button>
          )}
        </Modal>
      )}
      {permissionsOpen && (
        <AccountPermissionsDialog
          reportId={s.reportId}
          onClose={() => setPermissionsOpen(false)}
        />
      )}
    </>
  );
}

// ------------------------------------------------------------ 看板视图
let clipboard: { visuals: Visual[]; links: LinkDef[] } | null = null;

function PageTabs() {
  const pages = useEditor((s) => s.doc.pages);
  const pageId = useEditor((s) => s.pageId);
  const set = useEditor((s) => s.set);
  const change = useEditor((s) => s.change);
  const [renaming, setRenaming] = useState<string | null>(null);
  return (
    <div className="page-tabs">
      {pages.map((p) => (
        <div
          key={p.id}
          className={cx("page-tab", p.id === pageId && "active")}
          onClick={() => set({ pageId: p.id, selectedId: null })}
          onDoubleClick={() => setRenaming(p.id)}
        >
          {renaming === p.id ? (
            <input
              autoFocus
              defaultValue={p.name}
              onBlur={(e) => {
                const v = e.target.value.trim();
                if (v)
                  change(
                    (d) =>
                      void (d.doc.pages.find((x) => x.id === p.id)!.name = v),
                  );
                setRenaming(null);
              }}
              onKeyDown={(e) => {
                if (e.key === "Enter") (e.target as HTMLInputElement).blur();
                if (e.key === "Escape") setRenaming(null);
              }}
            />
          ) : (
            <span className="ellipsis" title="双击改名">
              {p.name}
            </span>
          )}
          {p.id === pageId && renaming !== p.id && (
            <span onClick={(e) => e.stopPropagation()}>
              <Dropdown
                trigger={({ onClick }) => (
                  <button
                    type="button"
                    className="page-tab-more"
                    onClick={onClick}
                    aria-label="页面操作"
                  >
                    ⋯
                  </button>
                )}
              >
                {(close) => (
                  <div className="menu">
                    <MenuItem
                      onClick={() => {
                        close();
                        setRenaming(p.id);
                      }}
                    >
                      重命名
                    </MenuItem>
                    <MenuItem
                      icon={<Copy size={14} />}
                      onClick={() => {
                        close();
                        duplicatePage(p.id);
                      }}
                    >
                      复制这一页
                    </MenuItem>
                    <MenuItem
                      danger
                      icon={<Trash2 size={14} />}
                      disabled={pages.length <= 1}
                      onClick={async () => {
                        close();
                        if (
                          p.visuals.length &&
                          !(await confirmDialog({
                            title: `删除「${p.name}」？`,
                            body: `这一页上的 ${p.visuals.length} 个视觉对象会一起删除。可以用撤销恢复。`,
                            okText: "删除",
                            danger: true,
                          }))
                        )
                          return;
                        removePage(p.id);
                      }}
                    >
                      删除这一页
                    </MenuItem>
                  </div>
                )}
              </Dropdown>
            </span>
          )}
        </div>
      ))}
      <IconButton label="新建页面" size="sm" onClick={addPage}>
        <Plus size={15} />
      </IconButton>
    </div>
  );
}

// ------------------------------------------------------------ 选中的一组对象：复制、删除
function linksAmong(ids: Set<string>): LinkDef[] {
  return (currentPage(useEditor.getState())?.links ?? []).filter(
    (l) => ids.has(l.from.id) && ids.has(l.to.id),
  );
}

function copySelection(): boolean {
  const vs = selectedVisuals(useEditor.getState());
  if (!vs.length) return false;
  clipboard = {
    visuals: structuredClone(vs),
    links: structuredClone(linksAmong(new Set(vs.map((v) => v.id)))),
  };
  return true;
}

function duplicateSelection(): void {
  const vs = selectedVisuals(useEditor.getState());
  if (vs.length) pasteVisuals(vs, linksAmong(new Set(vs.map((v) => v.id))));
}

// ------------------------------------------------------------ 「排列」菜单：对齐、等距、层级、整理流程
const ALIGNS: { mode: AlignMode; label: string; icon: React.ReactNode }[] = [
  { mode: "left", label: "左对齐", icon: <AlignStartVertical size={15} /> },
  {
    mode: "hcenter",
    label: "水平居中",
    icon: <AlignCenterVertical size={15} />,
  },
  { mode: "right", label: "右对齐", icon: <AlignEndVertical size={15} /> },
  { mode: "top", label: "顶对齐", icon: <AlignStartHorizontal size={15} /> },
  {
    mode: "vcenter",
    label: "垂直居中",
    icon: <AlignCenterHorizontal size={15} />,
  },
  { mode: "bottom", label: "底对齐", icon: <AlignEndHorizontal size={15} /> },
];

function ArrangeMenu({ close }: { close: () => void }) {
  const count = useEditor((s) => s.selectedIds.length);
  const grouped = useEditor(s => hasGroups(selectedVisuals(s)));
  const run = (fn: () => void) => () => {
    close();
    fn();
  };
  const layout = (dir: "LR" | "TB") =>
    run(() => {
      const res = autoLayoutFlow(dir);
      if (!res)
        toast(
          "无法整理：需要有效连线，且参与整理的对象不能锁定位置或属于组合。请先解锁/解组，或选择其他对象。",
          "info",
        );
      else if (res === "grown") {
        const p = currentPage(useEditor.getState());
        toast(
          `流程比页面大，已把页面加大到 ${p?.width} × ${p?.height}。不想要可以按 Ctrl+Z 撤销。`,
          "info",
        );
      }
    });
  return (
    <div className="menu arrange-menu">
      <div className="menu-title">
        对齐{grouped ? <span>请先解组，避免改变组内相对位置</span> : count < 2 && <span>先选中两个以上的对象</span>}
      </div>
      <div className="menu-grid">
        {ALIGNS.map((a) => (
          <IconButton
            key={a.mode}
            label={a.label}
            disabled={count < 2 || grouped}
            onClick={run(() => alignVisuals(a.mode))}
          >
            {a.icon}
          </IconButton>
        ))}
      </div>
      <MenuItem
        icon={<AlignHorizontalSpaceAround size={14} />}
        disabled={count < 3 || grouped}
        onClick={run(() => distributeVisuals("h"))}
        hint={grouped ? "请先解组" : count < 3 ? "选三个以上" : undefined}
      >
        横向等距
      </MenuItem>
      <MenuItem
        icon={<AlignVerticalSpaceAround size={14} />}
        disabled={count < 3 || grouped}
        onClick={run(() => distributeVisuals("v"))}
        hint={grouped ? "请先解组" : count < 3 ? "选三个以上" : undefined}
      >
        纵向等距
      </MenuItem>
      <MenuDivider />
      <MenuItem
        icon={<ArrowUpToLine size={14} />}
        disabled={!count}
        onClick={run(() => reorderVisuals("front"))}
      >
        置顶
      </MenuItem>
      <MenuItem
        icon={<ArrowUp size={14} />}
        disabled={!count}
        onClick={run(() => reorderVisuals("forward"))}
      >
        上移一层
      </MenuItem>
      <MenuItem
        icon={<ArrowDown size={14} />}
        disabled={!count}
        onClick={run(() => reorderVisuals("backward"))}
      >
        下移一层
      </MenuItem>
      <MenuItem
        icon={<ArrowDownToLine size={14} />}
        disabled={!count}
        onClick={run(() => reorderVisuals("back"))}
      >
        置底
      </MenuItem>
      <MenuDivider />
      <MenuItem icon={<Workflow size={14} />} onClick={layout("LR")}>
        整理流程：从左到右
      </MenuItem>
      <MenuItem
        icon={<Workflow size={14} style={{ transform: "rotate(90deg)" }} />}
        onClick={layout("TB")}
      >
        整理流程：从上到下
      </MenuItem>
    </div>
  );
}

function revealInViewport(viewport: HTMLElement, target: HTMLElement, rightEdge = Infinity) {
  const view = viewport.getBoundingClientRect();
  const rect = target.getBoundingClientRect();
  const offset = (start: number, size: number, available: number) =>
    start >= -0.5 && start + size <= available + 0.5
      ? 0
      : start - Math.max(0, (available - size) / 2);
  const left = view.left + viewport.clientLeft;
  const width = Math.max(0, Math.min(viewport.clientWidth, rightEdge - left));
  viewport.scrollBy({
    left: offset(rect.left - left, rect.width, width),
    top: offset(rect.top - view.top - viewport.clientTop, rect.height, viewport.clientHeight),
    behavior: "instant",
  });
}

function ReportView({deleteSelection}: {deleteSelection: () => void}) {
  const { user } = useAuth();
  const navigate = useNavigate();
  const reportId = useEditor((s) => s.reportId);
  const model = useEditor((s) => s.model);
  const doc = useEditor((s) => s.doc);
  const page = useEditor(currentPage);
  const selectedIds = useEditor((s) => s.selectedIds);
  const selectedLinkId = useEditor((s) => s.selectedLinkId);
  const refreshToken = useEditor((s) => s.refreshToken);
  const showFilters = useEditor((s) => s.showFilters);
  const set = useEditor((s) => s.set);
  const [dock, setDock] = useState<"data" | "build" | "format" | null>(() => typeof window !== "undefined" && window.innerWidth <= 620 ? null : "data");
  const [outline, setOutline] = useState(() => typeof window === "undefined" || window.innerWidth > 1180);
  const [leftTab, setLeftTab] = useState<"library" | "outline">("library");
  const inspectorTab = useEditor(s => s.rightTab);
  useEffect(() => { setDock(mode => mode === "build" || mode === "format" ? inspectorTab : mode); }, [inspectorTab]);
  const setDockMode = (next: "data" | "build" | "format") => {
    setDock(next);
    if (window.innerWidth <= 900) setOutline(false);
    if (next !== "data") set({ rightTab: next });
  };
  const libraryDock = useRef<HTMLElement>(null);
  const inspector = useRef<HTMLElement>(null);
  const reportMain = useRef<HTMLDivElement>(null);
  const libraryToggle = useRef<HTMLButtonElement>(null);

  function revealLayer(pageId: string, visualId: string) {
    const state = useEditor.getState();
    const destination = state.doc.pages.find(p => p.id === pageId);
    if (state.reportId !== reportId || !destination?.visuals.some(v => v.id === visualId)) return;

    const overlay = window.innerWidth <= 900;
    const returnFocus = overlay && libraryDock.current?.contains(document.activeElement);
    // Resolve the frame after the new page and its dock layout have committed.
    flushSync(() => {
      state.set({ pageId, selectedIds: [visualId] });
      if (overlay) setOutline(false);
      if (window.innerWidth <= 620) setDock(null);
    });
    const toggle = libraryToggle.current;
    if (returnFocus && toggle?.parentElement) {
      toggle.focus({ preventScroll: true });
      revealInViewport(toggle.parentElement, toggle);
    }
    if (useEditor.getState().pageId === pageId) revealSelectedFrame(visualId);
  }

  function revealSelectedFrame(visualId: string) {
    const main = reportMain.current;
    const viewport = main?.querySelector<HTMLElement>(".canvas-wrap");
    const frame = viewport?.querySelector<HTMLElement>(`.canvas-page > [data-visual="${CSS.escape(visualId)}"].selected`);
    if (!viewport || !frame) return;
    // On phones the inspector covers the right side of the canvas while fields are being bound.
    const panel = inspector.current;
    const rightEdge = panel && !panel.hidden ? panel.getBoundingClientRect().left : undefined;
    revealInViewport(viewport, frame, rightEdge);
    // An open filters pane can also clip the canvas inside the narrow work area.
    const area = main?.parentElement;
    if (area && area.scrollWidth > area.clientWidth) revealInViewport(area, frame);
  }

  function insertComponent(type: VisualType, template?: StyleTemplate, at?: { x: number; y: number }) {
    const narrow = window.innerWidth <= 900;
    const focusInspector = narrow && !at && libraryDock.current?.contains(document.activeElement);
    const insert = () => {
      const id = addLibraryComponent(type, at, template);
      if (id && (narrow || dock !== null)) setDockMode("build");
      return id;
    };
    // A library activation needs the new frame and the final dock geometry in this event.
    const inserted = at ? insert() : flushSync(insert);
    if (!inserted) return;
    updateComponentPreference(user?.id, "insert", type);
    if (at) return;
    if (focusInspector) {
      const target = inspector.current?.querySelector<HTMLSelectElement>(".well-field-select:not(:disabled)")
        ?? inspector.current?.querySelector<HTMLSelectElement>(".component-type-select select");
      target?.focus({ preventScroll: true });
      const pane = target?.closest<HTMLElement>(".pane-scroll");
      if (pane && target) revealInViewport(pane, target);
    }
    revealSelectedFrame(inserted);
  }
  function toggleLibrary(event: React.MouseEvent<HTMLButtonElement>) {
    if (window.innerWidth > 900) {
      setOutline(!outline);
      return;
    }
    flushSync(() => { setOutline(!outline); setDock(null); });
    if (!outline && event.detail === 0) libraryDock.current?.querySelector<HTMLInputElement>(".studio-library-body:not([hidden]) input")?.focus();
  }
  const [zoom, setZoom] = useState<number | "fit">("fit");
  const [scale, setScale] = useState(1);
  const [menu, setMenu] = useState<CanvasContext | null>(null);
  const [brush, setBrush] = useState<{
    source: Visual;
    continuous: boolean;
  } | null>(null);
  const closeMenu = useCallback(() => setMenu(null), []);
  const beginBrush = (continuous: boolean) => {
    const [source] = selectedVisuals(useEditor.getState());
    if (source) {
      setBrush({ source: structuredClone(source), continuous });
      setMenu(null);
    }
  };
  useEffect(() => {
    setBrush(null);
    setMenu(null);
  }, [page?.id]);
  useEffect(() => {
    const escape = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setBrush(null);
        setMenu(null);
      }
    };
    window.addEventListener("keydown", escape);
    return () => window.removeEventListener("keydown", escape);
  }, []);
  const count = selectedIds.length;

  const edit = useRef<CanvasEdit>(null!);
  edit.current = {
    selectedIds,
    selectedLinkId,
    onSelect: (ids) => {
      const cur = useEditor.getState().selectedIds;
      if (ids.length !== cur.length || ids.some((id, i) => id !== cur[i]))
        set({ selectedIds: ids });
    },
    onSelectLink: (id) =>
      useEditor.getState().selectedLinkId !== id && set({ selectedLinkId: id }),
    onMove: (changes, key) => moveVisuals(changes, key),
    onDrop(payload, target) {
      if (payload.kind === "component") {
        insertComponent(payload.type, undefined, target);
        return;
      }
      if (payload.kind === "item") return;
      if (target.visualId) {
        addField(target.visualId, payload);
        set({ selectedId: target.visualId });
        return;
      }
      // 拖到空白处：数值字段出柱形图，其他字段出表格
      const s = useEditor.getState();
      let measureLike = payload.kind === "measure";
      if (payload.kind === "column") {
        const hit = columnOf(s.model, payload);
        measureLike = !!hit && isMeasureLike(s.model, hit.table, hit.column);
      }
      addVisual(
        measureLike ? "columnClustered" : "table",
        { x: target.x, y: target.y },
        payload,
      );
    },
    onSort: (v, itemId) =>
      updateVisual(v.id, (d) => {
        // 数值列第一次点按从大到小，其他列按从小到大；再点一次反过来，第三次取消
        const item = Object.values(d.wells)
          .flat()
          .find((i) => i.id === itemId);
        const numeric =
          item?.kind === "measure" || (!!item?.agg && item.agg !== "none");
        const first = numeric ? "desc" : "asc";
        if (d.sort?.itemId !== itemId) d.sort = { itemId, dir: first };
        else if (d.sort.dir === first)
          d.sort.dir = first === "asc" ? "desc" : "asc";
        else d.sort = undefined;
      }),
    onSlicer: (v, st) =>
      updateVisual(
        v.id,
        (d) => (d.slicer = st.values?.length || st.range ? st : undefined),
        `slicer:${v.id}`,
      ),
    reportSeries: (id, series) => {
      const cur = useEditor.getState().seriesInfo[id];
      if (JSON.stringify(cur ?? []) !== JSON.stringify(series))
        useEditor.setState((s) => ({
          seriesInfo: { ...s.seriesInfo, [id]: series },
        }));
    },
    onLink: (from, to) => void addLink(from, to),
    onLinkToNew: (from, at) => addLinkedCard(from, at),
    onEditText: (v, text) =>
      updateVisual(v.id, (d) => {
        setPath(d.format, "flow.title.text", text);
        // 标题被关掉的卡片，双击写了字就把标题打开，不然写了也看不见
        if (text && d.format?.flow?.title?.show === false)
          setPath(d.format, "flow.title.show", true);
      }),
    onContextMenu: setMenu,
    painting: !!brush,
    onPaint: (id) => {
      if (!id) return setBrush(null);
      const target = currentPage(useEditor.getState())?.visuals.find(
        (v) => v.id === id,
      );
      if (brush && target && target.id !== brush.source.id) {
        const format = paintedFormat(brush.source, target);
        updateVisual(id, (v) => {
          v.format = format;
        });
        if (!brush.continuous) setBrush(null);
      }
    },
    goto: (target) =>
      target === "model"
        ? set({ view: "model" })
        : navigate("/?section=sources"),
    fixMissing: (v) => {
      const fixed = withoutMissingFields(v, useEditor.getState().model);
      updateVisual(v.id, (d) => {
        d.wells = fixed.wells;
        d.filters = fixed.filters;
        d.sort = fixed.sort;
        d.topN = fixed.topN;
      });
    },
  };
  // 传给画布的对象保持同一个引用，内部总是调用最新的实现
  const stableEdit = useRef<CanvasEdit | null>(null);
  if (!stableEdit.current) {
    stableEdit.current = {
      get selectedIds() {
        return edit.current.selectedIds;
      },
      get selectedLinkId() {
        return edit.current.selectedLinkId;
      },
      onSelect: (ids) => edit.current.onSelect(ids),
      onSelectLink: (id) => edit.current.onSelectLink(id),
      onMove: (c, k) => edit.current.onMove(c, k),
      onDrop: (p, t) => edit.current.onDrop(p, t),
      onSort: (v, i) => edit.current.onSort(v, i),
      onSlicer: (v, s) => edit.current.onSlicer(v, s),
      reportSeries: (id, s) => edit.current.reportSeries(id, s),
      onLink: (a, b) => edit.current.onLink(a, b),
      onLinkToNew: (a, at) => edit.current.onLinkToNew(a, at),
      onEditText: (v, t) => edit.current.onEditText(v, t),
      get painting() {
        return edit.current.painting;
      },
      onPaint: (id) => edit.current.onPaint(id),
      onContextMenu: (e) => edit.current.onContextMenu(e),
      goto: (t) => edit.current.goto(t),
      fixMissing: (v) => edit.current.fixMissing(v),
    };
  }
  const canvasEdit: CanvasEdit = {
    ...stableEdit.current!,
    selectedIds,
    selectedLinkId,
  };
  const gotoPage = useCallback((id: string) => {
    const s = useEditor.getState();
    if (s.doc.pages.some((p) => p.id === id))
      s.set({ pageId: id, selectedIds: [] });
  }, []);

  if (!page) return null;
  const pct = Math.round(scale * 100);
  const step = (dir: 1 | -1) =>
    setZoom(
      Math.max(0.25, Math.min(3, Math.round((scale + dir * 0.1) * 10) / 10)),
    );

  return (
    <div className="report-view studio-report">
      <aside id="studio-library-dock" ref={libraryDock} className="studio-library-dock" hidden={!outline} aria-label="组件与图层">
        <div className="studio-library-tabs" role="group" aria-label="组件与图层切换">
          <button type="button" aria-pressed={leftTab === "library"} onClick={() => setLeftTab("library")}>组件库</button>
          <button type="button" aria-pressed={leftTab === "outline"} onClick={() => setLeftTab("outline")}>页面与图层</button>
        </div>
        <div className="studio-library-body" hidden={leftTab !== "library"}><ComponentLibrary key={user?.id ?? "anonymous"} userId={user?.id} onInsert={insertComponent}/></div>
        <div className="studio-library-body" hidden={leftTab !== "outline"}><StudioOutline onReveal={revealLayer} /></div>
      </aside>
      <div className="report-main" ref={reportMain} data-inspector-gutter={dock !== null && zoom !== "fit"}>
        <div className="ribbon">
          <button ref={libraryToggle} type="button" className="studio-compact-toggle" aria-expanded={outline} aria-controls="studio-library-dock" onClick={toggleLibrary}>组件与图层</button>
          <span className="ribbon-sep" />
          <button type="button" className="position-lock-toggle" disabled={selectedIds.length < 2 || !!page && selectedIds.every(id => groupOf(page.visuals,id) === groupOf(page.visuals,selectedIds[0]!)) && !!groupOf(page.visuals,selectedIds[0]!)} onClick={groupSelection} title="将所选组件作为一组选择和移动，不改变数据和布局">组合</button>
          <button type="button" className="position-lock-toggle" disabled={!page || !selectedIds.some(id=>groupOf(page.visuals,id))} onClick={ungroupSelection} title="解除所选组合，保留组件和位置">取消组合</button>
          <button type="button" className="position-lock-toggle" disabled={!selectedIds.length} aria-pressed={!!selectedIds.length && selectedIds.every(id => page?.visuals.find(v => v.id === id)?.positionLocked === true)} onClick={() => {
            const allLocked = selectedIds.every(id => page?.visuals.find(v => v.id === id)?.positionLocked === true);
            setVisualPositionLock(selectedIds, !allLocked);
          }} title="只锁定位置和尺寸；内容、样式、层级及删除仍可编辑。混合选择含锁定项时不会移动或对齐。">{selectedIds.length && selectedIds.every(id => page?.visuals.find(v => v.id === id)?.positionLocked === true) ? '解锁位置' : '锁定位置'}</button>
          <Dropdown
            trigger={({ onClick }) => (
              <Button
                size="sm"
                variant="ghost"
                icon={<LayoutGrid size={15} />}
                onClick={onClick}
              >
                排列
              </Button>
            )}
          >
            {(close) => <ArrangeMenu close={close} />}
          </Dropdown>
          <IconButton
            label="复制一份（Ctrl+D）"
            disabled={!count}
            onClick={duplicateSelection}
          >
            <Copy size={15} />
          </IconButton>
          <IconButton
            label={brush ? "格式刷已开启（Esc 退出）" : "格式刷（双击连续刷）"}
            active={!!brush}
            disabled={count !== 1}
            onClick={() => beginBrush(false)}
            onDoubleClick={() => beginBrush(true)}
          >
            <Paintbrush size={15} />
          </IconButton>
          {brush && (
            <span className="brush-hint">
              {brush.continuous ? "连续格式刷" : "格式刷"}：点击目标，Esc 退出
            </span>
          )}
          <IconButton
            data-delete-selection=""
            label="删除（Delete）"
            disabled={!count && !selectedLinkId}
            onClick={deleteSelection}
          >
            <Trash2 size={15} />
          </IconButton>
          <span className="grow" />
          <IconButton
            label="筛选器"
            active={showFilters}
            onClick={() => set({ showFilters: !showFilters })}
          >
            <ListFilter size={15} />
          </IconButton>
          <span className="ribbon-sep" />
          <IconButton label="缩小" size="sm" onClick={() => step(-1)}>
            <Minus size={14} />
          </IconButton>
          <button
            type="button"
            className={cx("zoom-label", zoom === "fit" && "fit")}
            onClick={() => setZoom("fit")}
            title="点击恢复为适应窗口"
          >
            {zoom === "fit" ? `适应 ${pct}%` : `${pct}%`}
          </button>
          <IconButton label="放大" size="sm" onClick={() => step(1)}>
            <Plus size={14} />
          </IconButton>
        </div>
        <ReportCanvas
          mode="draft"
          reportId={reportId}
          page={page}
          pageIds={doc.pages.map(p => p.id)}
          model={model}
          themeDef={doc.theme}
          reportFilters={doc.filters}
          refreshToken={refreshToken}
          edit={canvasEdit}
          zoom={zoom}
          onScale={setScale}
          onGotoPage={gotoPage}
          canExport
        />
        {menu && (
          <CanvasMenu at={menu} close={closeMenu}>
            {menu.kind !== "link" && (
              <>
                <MenuItem
                  disabled={!count}
                  hint="Ctrl+C"
                  onClick={() => {
                    copySelection();
                    closeMenu();
                  }}
                >
                  复制
                </MenuItem>
                <MenuItem
                  disabled={!clipboard}
                  hint="Ctrl+V"
                  onClick={() => {
                    closeMenu();
                    if (!clipboard) return;
                    const ids = pasteVisuals(
                      clipboard.visuals,
                      clipboard.links,
                      0,
                    );
                    if (menu.kind === "blank" && ids.length) {
                      const p = currentPage(useEditor.getState())!;
                      const copies = p.visuals.filter((v) =>
                        ids.includes(v.id),
                      );
                      const left = Math.min(...copies.map((v) => v.x));
                      const top = Math.min(...copies.map((v) => v.y));
                      const dx = Math.max(
                        -left,
                        Math.min(
                          menu.at.x - left,
                          p.width - Math.max(...copies.map((v) => v.x + v.w)),
                        ),
                      );
                      const dy = Math.max(
                        -top,
                        Math.min(
                          menu.at.y - top,
                          p.height - Math.max(...copies.map((v) => v.y + v.h)),
                        ),
                      );
                      moveVisuals(
                        copies.map((v) => ({ ...v, x: v.x + dx, y: v.y + dy })),
                        "context-paste",
                      );
                    }
                  }}
                >
                  粘贴到这里
                </MenuItem>
                {menu.kind === "visual" && (
                  <>
                    <MenuItem
                      onClick={() => {
                        duplicateSelection();
                        closeMenu();
                      }}
                    >
                      复制一份
                    </MenuItem>
                    <MenuItem
                      disabled={count !== 1}
                      onClick={() => beginBrush(false)}
                    >
                      格式刷
                    </MenuItem>
                  </>
                )}
                {menu.kind === "visual" &&
                  page.visuals.some(
                    (v) =>
                      v.id === menu.id &&
                      (v.type === "table" || v.type === "matrix"),
                  ) && (
                    <MenuItem
                      onClick={() => {
                        const button =
                          document.querySelector<HTMLButtonElement>(
                            `[data-visual="${CSS.escape(menu.id!)}"] button[aria-label="导出 Excel"]`,
                          );
                        closeMenu();
                        if (button) button.click();
                        else toast("等待表格数据加载完成后再导出", "info");
                      }}
                    >
                      导出 Excel
                    </MenuItem>
                  )}
              </>
            )}
            {menu.kind !== "blank" && (
              <MenuItem
                danger
                onClick={() => {
                  deleteSelection();
                  closeMenu();
                }}
              >
                删除
              </MenuItem>
            )}
            {menu.kind === "visual" && (
              <>
                <MenuDivider />
                <ArrangeMenu close={closeMenu} />
              </>
            )}
          </CanvasMenu>
        )}
        <div className="editor-footer">
          <PageTabs />
          <div className="editor-panel-switches studio-dock-switches" role="group" aria-label="分析工具面板">
            {(["data", "build", "format"] as const).map(mode => <button type="button" key={mode} aria-pressed={dock === mode} onClick={() => dock === mode ? setDock(null) : setDockMode(mode)}>{mode === "data" ? "字段" : mode === "build" ? "构建" : "样式"}</button>)}
          </div>
        </div>
      </div>
      <FiltersPane />
      <aside ref={inspector} className="studio-inspector" hidden={dock === null} aria-label="分析工具">
        <div className="studio-inspector-tabs" role="group" aria-label="分析工具类型">
          {(["data", "build", "format"] as const).map((mode, i) => <button type="button" key={mode} aria-pressed={dock === mode} onClick={() => setDockMode(mode)}><small>0{i + 1}</small>{mode === "data" ? "选择数据" : mode === "build" ? "构建图表" : "精调样式"}</button>)}
        </div>
        <div className="studio-inspector-body" hidden={dock !== "data"}><FieldsPane /></div>
        <div className="studio-inspector-body" hidden={dock === "data"}><VizPane /></div>
      </aside>
    </div>
  );
}

/** 顶栏上的导出按钮：自己订阅看板内容，不让整个外壳跟着每次修改重画 */
function EditorExport() {
  const reportId = useEditor((s) => s.reportId);
  const name = useEditor((s) => s.name);
  const model = useEditor((s) => s.model);
  const doc = useEditor((s) => s.doc);
  const page = useEditor(currentPage);
  return (
    <ExportMenu
      mode="draft"
      reportId={reportId}
      name={name}
      model={model}
      doc={doc}
      page={page}
    />
  );
}

// ------------------------------------------------------------ 外壳
const VIEWS: { key: EditorView; label: string; icon: React.ReactNode }[] = [
  { key: "report", label: "看板", icon: <ChartColumn size={18} /> },
  { key: "data", label: "数据", icon: <Sheet size={18} /> },
  { key: "model", label: "模型", icon: <Network size={18} /> },
];

export function Editor() {
  const {request: deleteSelection, dialog: deleteReview} = useVisualDeletion();
  const { prefs } = usePortalPreferences();
  const [devicePreview,setDevicePreview] = useState(false);
  const { user } = useAuth();
  const { id } = useParams();
  const nav = useNavigate();
  const loaded = useEditor((s) => s.loaded && s.reportId === id);
  const name = useEditor((s) => s.name);
  const view = useEditor((s) => s.view);
  const saveState = useEditor((s) => s.saveState);
  const saveStatus = useRef<HTMLSpanElement>(null);
  const canUndo = useEditor((s) => s.past.length > 0);
  const canRedo = useEditor((s) => s.future.length > 0);
  const dirty = useEditor((s) => s.dirty);
  const publishedAt = useEditor((s) => s.publishedAt);
  const datasourceName = useEditor((s) => s.datasourceName);
  const datasourceKind = useEditor((s) => s.datasourceKind);
  const tableCount = useEditor((s) => s.model.tables.length);
  const set = useEditor((s) => s.set);
  const [error, setError] = useState("");
  const [getData, setGetData] = useState(false);
  const [publishing, setPublishing] = useState(false);
  const [accessOpen, setAccessOpen] = useState(false);
  const [permissions, setPermissions] = useState<string[]>([]);

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    useEditor.setState({ loaded: false });
    clearDataCache();
    api.report(id).then(
      (r) => {
        if (cancelled) return;
        useEditor.getState().load(r);
        const target = new URLSearchParams(location.search),
          page = r.doc.pages.find((p) => p.id === target.get("page"));
        const requestedView = requestedStudioView(location.search);
        if (user?.role === "editor" && requestedView)
          useEditor.getState().set({ view: requestedView });
        if (page) {
          const visual = page.visuals.find(
            (v) => v.id === target.get("visual"),
          );
          useEditor.getState().set({
            pageId: page.id,
            selectedId: visual?.id ?? null,
            rightTab: visual ? "format" : "build",
          });
        }
        setPermissions(r.permissions ?? []);
        if (!r.model.tables.length) setGetData(true);
      },
      (e) => !cancelled && setError(e.message),
    );
    return () => {
      cancelled = true;
    };
  }, [id]);

  // 模型、页面或名称一变就排队保存
  useEffect(() => {
    const unsub = useEditor.subscribe((s, prev) => {
      if (!s.loaded || !prev.loaded || s.reportId !== prev.reportId) return;
      if (
        s.model !== prev.model ||
        s.doc !== prev.doc ||
        s.name !== prev.name
      ) {
        if (s.saveState === "conflict") return;
        if (s.saveState !== "unsaved")
          useEditor.setState({ saveState: "unsaved" });
        scheduleSave();
      }
    });
    const beforeUnload = (e: BeforeUnloadEvent) => {
      if (useEditor.getState().saveState !== "saved") {
        void saveNow();
        e.preventDefault();
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    return () => {
      unsub();
      window.removeEventListener("beforeunload", beforeUnload);
      void saveNow();
    };
  }, []);

  const onKey = useCallback((e: KeyboardEvent) => {
    const t = e.target as HTMLElement;
    if (
      t.closest("input,textarea,select,[contenteditable=true]") ||
      document.querySelector(".modal-backdrop")
    )
      return;
    const s = useEditor.getState();
    const mod = e.ctrlKey || e.metaKey;
    const key = e.key.toLowerCase();
    if (mod && key === "z") {
      e.preventDefault();
      return e.shiftKey ? s.redo() : s.undo();
    }
    if (mod && key === "y") {
      e.preventDefault();
      return s.redo();
    }
    if (s.view !== "report") return;
    if (mod && key === "v" && clipboard) {
      e.preventDefault();
      pasteVisuals(clipboard.visuals, clipboard.links);
      // 连续粘贴时一个比一个再错开一点，不叠在同一个位置
      clipboard = {
        ...clipboard,
        visuals: clipboard.visuals.map((v) => ({
          ...v,
          x: v.x + 24,
          y: v.y + 24,
        })),
      };
      return;
    }
    if (mod && key === "a") {
      e.preventDefault();
      s.set({ selectedIds: currentPage(s)?.visuals.map((v) => v.id) ?? [] });
      return;
    }
    if (s.selectedLinkId) {
      if (e.key === "Delete" || e.key === "Backspace") {
        e.preventDefault();
        removeLink(s.selectedLinkId);
      } else if (e.key === "Escape") s.set({ selectedLinkId: null });
      return;
    }
    const vs = selectedVisuals(s);
    if (!vs.length) return;
    if (e.key === "Delete" || e.key === "Backspace") {
      e.preventDefault();
      deleteSelection();
    } else if (mod && key === "c") {
      copySelection();
    } else if (mod && key === "d") {
      e.preventDefault();
      duplicateSelection();
    } else if (e.key === "Escape") {
      s.set({ selectedIds: [] });
    } else if (e.key.startsWith("Arrow")) {
      e.preventDefault();
      const d = e.shiftKey ? 16 : 4;
      const dx = e.key === "ArrowLeft" ? -d : e.key === "ArrowRight" ? d : 0;
      const dy = e.key === "ArrowUp" ? -d : e.key === "ArrowDown" ? d : 0;
      moveVisuals(
        vs.map((v) => ({ id: v.id, x: v.x + dx, y: v.y + dy })),
        `nudge:${vs.map((v) => v.id).join(",")}`,
      );
    }
  }, [deleteSelection]);
  useEffect(() => {
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onKey]);

  if (error) {
    return (
      <div className="boot">
        <CircleAlert size={20} />
        <span>{error}</span>
        <Button onClick={() => nav("/")}>返回工作区</Button>
      </div>
    );
  }
  if (!loaded) {
    return (
      <div className="boot">
        <Spinner size={22} />
      </div>
    );
  }

  return (
    <div className={cx("editor precision-editor next-studio", prefs.compact && "density-compact")}>
      <header className="topbar">
        <Link
          to="/workspace"
          className="topbar-home"
          title="返回设计工作台"
          onClick={() => void saveNow()}
        >
          <Logo size={26} />
        </Link>
        <CommitInput
          className="topbar-name"
          value={name}
          onCommit={(v) => v.trim() && set({ name: v.trim() })}
          aria-label="看板名称"
        />
        <span className="studio-draft-save">
          <span ref={saveStatus} className={cx("save-state", saveState)} role="status"
            aria-live="polite" aria-atomic="true" tabIndex={-1}
            aria-describedby={saveState === "conflict" ? "draft-save-conflict" : undefined}>
            {saveLabels[saveState]}
          </span>
          {saveState === "error" && (
            <Button size="sm" onClick={() => {
              // 窄屏重试栏收起后，再把焦点交给顶栏中持续存在的保存状态。
              flushSync(() => { void saveNow(); });
              saveStatus.current?.focus();
            }}>重试保存</Button>
          )}
        </span>
        <span className="topbar-ds" title={`数据源：${datasourceName}`}>
          <Database size={13} />
          <span className="ellipsis">{datasourceName}</span>
          <KindBadge kind={datasourceKind} />
        </span>
        {user?.role === "editor" && (
          <Link
            to="/workspace?section=sources"
            className="btn btn-ghost btn-sm"
            onClick={() => void saveNow()}
          >
            管理数据源
          </Link>
        )}
        <span className="grow" />
        <IconButton
          data-editor-undo=""
          label="撤销（Ctrl+Z）"
          disabled={!canUndo}
          onClick={() => useEditor.getState().undo()}
        >
          <Undo2 size={16} />
        </IconButton>
        <IconButton
          label="重做（Ctrl+Y）"
          disabled={!canRedo}
          onClick={() => useEditor.getState().redo()}
        >
          <Redo2 size={16} />
        </IconButton>
        <IconButton
          label="重新取数"
          onClick={() => {
            clearDataCache();
            set({ refreshToken: useEditor.getState().refreshToken + 1 });
          }}
        >
          <RefreshCw size={15} />
        </IconButton>
        {view === "report" &&
          tableCount > 0 &&
          (user?.role === "editor" || permissions.includes("export")) && (
            <EditorExport />
          )}
        {(user?.role === "editor" || permissions.includes("design")) && <SmartAnalysis beforeAnalyze={saveNow} />}
        <Button onClick={() => setDevicePreview(true)}>设备预览</Button>
        {devicePreview && id && <DevicePreview reportId={id} pageId={useEditor.getState().pageId} onClose={() => setDevicePreview(false)} />}
        <span className="topbar-sep" />
        <span
          className={cx("tag", publishedAt ? (dirty ? "amber" : "green") : "")}
        >
          {publishedAt ? (dirty ? "有未发布的更改" : "已发布") : "未发布"}
        </span>
        {user?.role === "editor" && (
          <Button onClick={() => setAccessOpen(true)}>权限分配</Button>
        )}
        {(user?.role === "editor" || permissions.includes("publish")) && (
          <Button
            variant="primary"
            icon={<Send size={14} />}
            onClick={() => setPublishing(true)}
          >
            发布
          </Button>
        )}
      </header>
      {saveState === "conflict" && (
        <p className="studio-save-conflict" id="draft-save-conflict">
          <CircleAlert size={15} aria-hidden="true" />{conflictHint}
        </p>
      )}
      <div className="studio-workflow">
        <div className="studio-workflow-intro"><span className="studio-wordmark">N / STUDIO</span><span>从数据到决策，保持每一步清晰。</span></div>
        <nav className="studio-stages" aria-label="分析构建流程">
          {([
            { key: "data", number: "01", title: "探索数据", hint: "核对字段与记录" },
            { key: "model", number: "02", title: "连接模型", hint: "定义关系与口径" },
            { key: "report", number: "03", title: "编排看板", hint: "构建、交互与发布" },
          ] as const).filter(stage => user?.role === "editor" || stage.key === "report").map(stage =>
            <button type="button" key={stage.key} title={stage.hint} aria-current={view === stage.key ? "step" : undefined} onClick={() => set({ view: stage.key })}><b>{stage.number}</b><span><strong>{stage.title}</strong><small>{stage.hint}</small></span></button>)}
        </nav>
        <div className="studio-workflow-status"><span className="studio-live-dot"/>{tableCount} 张表已连接</div>
      </div>
      {deleteReview}
      <SlicerBindingDialog />
      <div className="editor-body">
        <nav className="rail studio-secondary-rail">
          {VIEWS.filter(
            (v) => user?.role === "editor" || v.key === "report",
          ).map((v) => (
            <button
              key={v.key}
              type="button"
              className={cx("rail-btn", view === v.key && "active")}
              onClick={() => set({ view: v.key })}
              title={`${v.label}视图`}
            >
              {v.icon}
              <span>{v.label}</span>
            </button>
          ))}
        </nav>
        <div className="editor-main">
          {view === "report" &&
            (tableCount ? (
              <ReportView deleteSelection={deleteSelection} />
            ) : (
              <div className="boot">
                <span>模型里还没有表。</span>
                <Button
                  variant="primary"
                  icon={<Plus size={14} />}
                  onClick={() => setGetData(true)}
                >
                  添加表
                </Button>
              </div>
            ))}
          {view === "data" && <DataView />}
          {view === "model" && (
            <Suspense
              fallback={
                <div className="boot">
                  <Spinner size={22} />
                </div>
              }
            >
              <ModelView onAddTables={() => setGetData(true)} />
            </Suspense>
          )}
        </div>
      </div>
      {getData && <GetDataDialog onClose={() => setGetData(false)} />}
      {publishing && <PublishDialog onClose={() => setPublishing(false)} />}
      {accessOpen && (
        <AccountPermissionsDialog
          reportId={id!}
          onClose={() => setAccessOpen(false)}
        />
      )}
    </div>
  );
}
