// 右侧「可视化」面板：选图表类型、把字段放进字段井、排序和前 N 项；另一个页签是格式。
import { inGalleryGroup, type GalleryGroup } from "./studio-structure.ts";
import { useState } from "react";
import "../styles/viz-actions.css";
import type { DragEvent as ReactDragEvent } from "react";
import { ChevronDown, X } from "lucide-react";
import type {
  Agg,
  DateGrain,
  Visual,
  VisualType,
  WellItem,
} from "../../../shared/types.ts";
import {
  AGG_LABELS,
  GRAIN_LABELS,
  VISUAL_LABELS,
  VISUAL_WELLS,
  aggsFor,
  isDateType,
  isDimItem,
  type WellDef,
} from "../../../shared/visuals.ts";
import {
  CommitInput,
  Dropdown,
  MenuDivider,
  MenuItem,
  MenuTitle,
  NumberInput,
  Segmented,
  Select,
  Toggle,
  cx,
} from "../ui.tsx";
import { CARTESIAN } from "../visuals/defaults.ts";
import { autoTitle, itemLabel } from "../visuals/host.tsx";
import { VisualIcon } from "../visuals/icons.tsx";
import { NumFormatEditor } from "./FieldsPane.tsx";
import { FormatPane } from "./FormatPane.tsx";
import { DirectRelationshipSelect } from "./DirectRelationshipSelect.tsx";
import {
  addField,
  addVisual,
  changeType,
  columnOf,
  getDrag,
  removeItem,
  selectedVisual,
  setDrag,
  updateVisual,
  useEditor,
} from "./store.ts";

const GALLERY: VisualType[] = [
  "columnClustered",
  "columnStacked",
  "column100",
  "barClustered",
  "barStacked",
  "bar100",
  "line",
  "area",
  "areaStacked",
  "combo",
  "pie",
  "donut",
  "scatter",
  "funnel",
  "treemap",
  "gauge",
  "card",
  "multiCard",
  "table",
  "matrix",
  "slicer",
  "text",
  "flowCard",
  "colorCards",
  "parentChildTable",
];

const GRAINS: (DateGrain | "raw")[] = [
  "year",
  "quarter",
  "month",
  "day",
  "raw",
];

function ItemChip({
  visual,
  well,
  item,
}: {
  visual: Visual;
  well: WellDef;
  item: WellItem;
}) {
  const model = useEditor((s) => s.model);
  const hit = item.kind === "column" ? columnOf(model, item.field) : null;
  const asDim = isDimItem(item, well);
  const label = itemLabel(model, item, well);
  const missing =
    item.kind === "column"
      ? !hit
      : !model.measures.some((m) => m.id === item.measureId);
  const patch = (fn: (i: WellItem) => void) =>
    updateVisual(visual.id, (v) => {
      const target = v.wells[well.key]?.find((x) => x.id === item.id);
      if (target) fn(target);
    });
  const aggs = hit ? aggsFor(hit.column.dataType) : [];
  const canAgg = item.kind === "column" && well.accepts !== "dim";
  const canGrain = !!hit && asDim && isDateType(hit.column.dataType);
  const measureFormat =
    item.kind === "measure"
      ? model.measures.find((m) => m.id === item.measureId)?.format
      : hit?.column.format;

  return (
    <div
      className={cx("chip", missing && "missing")}
      draggable
      onDragStart={(e) => {
        setDrag({
          kind: "item",
          visualId: visual.id,
          well: well.key,
          itemId: item.id,
        });
        e.dataTransfer.effectAllowed = "move";
        e.dataTransfer.setData("text/plain", label);
      }}
      onDragEnd={() => setDrag(null)}
      data-item={item.id}
    >
      <Dropdown
        width={248}
        trigger={({ onClick }) => (
          <button
            type="button"
            className="chip-main"
            onClick={onClick}
            title={label}
          >
            <span className="ellipsis">{label}</span>
            <ChevronDown size={12} />
          </button>
        )}
      >
        {() => (
          <div className="menu chip-menu">
            <MenuTitle>在这个视觉对象里的显示名</MenuTitle>
            <div className="menu-pad">
              <CommitInput
                value={item.label ?? ""}
                placeholder={label}
                onCommit={(v) =>
                  patch((i) => (i.label = v.trim() || undefined))
                }
              />
            </div>
            {canAgg && (
              <>
                <MenuDivider />
                <MenuTitle>汇总方式</MenuTitle>
                {aggs.map((a) => (
                  <MenuItem
                    key={a}
                    checked={!asDim && (item.agg ?? "") === a}
                    onClick={() => patch((i) => (i.agg = a as Agg))}
                  >
                    {AGG_LABELS[a]}
                  </MenuItem>
                ))}
                {well.accepts === "any" && (
                  <MenuItem
                    checked={asDim}
                    onClick={() => patch((i) => (i.agg = "none"))}
                  >
                    不汇总（按它分组）
                  </MenuItem>
                )}
              </>
            )}
            {canGrain && (
              <>
                <MenuDivider />
                <MenuTitle>日期按什么分组</MenuTitle>
                {GRAINS.map((g) => (
                  <MenuItem
                    key={g}
                    checked={(item.grain ?? "raw") === g}
                    onClick={() => patch((i) => (i.grain = g))}
                  >
                    {GRAIN_LABELS[g]}
                  </MenuItem>
                ))}
              </>
            )}
            {!asDim && (
              <>
                <MenuDivider />
                <MenuTitle>数字格式（只对这个视觉对象生效）</MenuTitle>
                <div className="menu-pad">
                  <NumFormatEditor
                    value={item.format ?? measureFormat}
                    onChange={(f) => patch((i) => (i.format = f))}
                  />
                </div>
              </>
            )}
          </div>
        )}
      </Dropdown>
      <button
        type="button"
        className="chip-x"
        aria-label="移除"
        title="移除"
        onClick={() => removeItem(visual.id, well.key, item.id)}
      >
        <X size={12} />
      </button>
    </div>
  );
}

function Well({ visual, well }: { visual: Visual; well: WellDef }) {
  const items = visual.wells[well.key] ?? [];
  const [over, setOver] = useState(false);

  const accept = () => {
    const p = getDrag();
    if (!p) return false;
    if (p.kind === "item") return p.visualId === visual.id;
    if (p.kind === "measure") return well.accepts !== "dim";
    return true;
  };
  const onDrop = (e: ReactDragEvent) => {
    const p = getDrag();
    setOver(false);
    if (!p || !accept()) return;
    e.preventDefault();
    // 落在哪一项的上半/下半，决定插入位置
    let index = items.length;
    const chip = (e.target as HTMLElement).closest(
      "[data-item]",
    ) as HTMLElement | null;
    if (chip) {
      const pos = items.findIndex((i) => i.id === chip.dataset.item);
      const r = chip.getBoundingClientRect();
      if (pos >= 0) index = e.clientY < r.top + r.height / 2 ? pos : pos + 1;
    }
    addField(visual.id, p, well.key, index);
    setDrag(null);
  };

  return (
    <div className="well">
      <div className="well-label">
        <span>{well.label}</span>
        {well.max && (
          <span className="well-max">
            {well.max === 1 ? "只放 1 个" : `最多 ${well.max} 个`}
          </span>
        )}
      </div>
      <div
        className={cx("well-box", over && "over", !items.length && "empty")}
        onDragEnter={(e) => accept() && e.preventDefault()}
        onDragOver={(e) => {
          if (!accept()) return;
          e.preventDefault();
          e.dataTransfer.dropEffect =
            getDrag()?.kind === "item" ? "move" : "copy";
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={onDrop}
      >
        {items.map((item) => (
          <ItemChip key={item.id} visual={visual} well={well} item={item} />
        ))}
        {!items.length && <span className="well-hint">把字段拖到这里</span>}
      </div>
    </div>
  );
}

const TOPN_TYPES: VisualType[] = [
  ...CARTESIAN,
  "pie",
  "donut",
  "funnel",
  "treemap",
];
const SORT_TYPES: VisualType[] = [...TOPN_TYPES, "table"];

function SortSection({ visual }: { visual: Visual }) {
  const model = useEditor((s) => s.model);
  const wells = VISUAL_WELLS[visual.type];
  const options: { value: string; label: string; dim: boolean }[] = [];
  for (const w of wells) {
    if (w.key === "legend") continue;
    for (const item of visual.wells[w.key] ?? [])
      options.push({
        value: item.id,
        label: itemLabel(model, item, w),
        dim: isDimItem(item, w),
      });
  }
  const measures = options.filter((o) => !o.dim);
  if (!options.length) return null;
  const canSort = SORT_TYPES.includes(visual.type) || visual.type === "slicer";
  const canTop =
    TOPN_TYPES.includes(visual.type) &&
    measures.length > 0 &&
    options.some((o) => o.dim);
  if (!canSort) return null;
  return (
    <div className="well sort-box">
      <div className="well-label">
        <span>排序</span>
      </div>
      {visual.type === "slicer" ? (
        <Segmented
          value={visual.sort?.dir ?? "asc"}
          onChange={(dir) =>
            updateVisual(
              visual.id,
              (v) => (v.sort = { itemId: options[0]!.value, dir }),
            )
          }
          options={[
            { value: "asc", label: "升序" },
            { value: "desc", label: "降序" },
          ]}
        />
      ) : (
        <div className="sort-row">
          <Select
            value={visual.sort?.itemId ?? ""}
            onChange={(id) =>
              updateVisual(visual.id, (v) => {
                if (!id) v.sort = undefined;
                else
                  v.sort = {
                    itemId: id,
                    dir:
                      v.sort?.dir ??
                      (options.find((o) => o.value === id)?.dim
                        ? "asc"
                        : "desc"),
                  };
              })
            }
            options={[
              { value: "", label: "默认" },
              ...options.map((o) => ({ value: o.value, label: o.label })),
            ]}
          />
          {visual.sort && (
            <Segmented
              value={visual.sort.dir}
              onChange={(dir) =>
                updateVisual(visual.id, (v) => v.sort && (v.sort.dir = dir))
              }
              options={[
                { value: "asc", label: "升" },
                { value: "desc", label: "降" },
              ]}
            />
          )}
        </div>
      )}
      {canTop && (
        <>
          <div className="prop-row" style={{ marginTop: 10 }}>
            <span>只显示前 N 项</span>
            <Toggle
              checked={!!visual.topN}
              onChange={(on) =>
                updateVisual(
                  visual.id,
                  (v) =>
                    (v.topN = on
                      ? { n: 10, itemId: measures[0]!.value, dir: "top" }
                      : undefined),
                )
              }
            />
          </div>
          {visual.topN && (
            <>
              <div className="sort-row">
                <Segmented
                  value={visual.topN.dir}
                  onChange={(dir) =>
                    updateVisual(visual.id, (v) => v.topN && (v.topN.dir = dir))
                  }
                  options={[
                    { value: "top", label: "最大" },
                    { value: "bottom", label: "最小" },
                  ]}
                />
                <NumberInput
                  value={visual.topN.n}
                  min={1}
                  max={1000}
                  onChange={(n) =>
                    updateVisual(
                      visual.id,
                      (v) => v.topN && (v.topN.n = n ?? 10),
                    )
                  }
                  suffix="项"
                />
              </div>
              {measures.length > 1 && (
                <div className="sort-row">
                  <span className="muted" style={{ flex: "none" }}>
                    依据
                  </span>
                  <Select
                    value={visual.topN.itemId}
                    onChange={(id) =>
                      updateVisual(
                        visual.id,
                        (v) => v.topN && (v.topN.itemId = id),
                      )
                    }
                    options={measures}
                  />
                </div>
              )}
            </>
          )}
        </>
      )}
    </div>
  );
}

export function VizPane() {
  const [galleryGroup, setGalleryGroup] = useState<GalleryGroup>("all");
  const [galleryMode, setGalleryMode] = useState<"add" | "change">("change");
  const visual = useEditor(selectedVisual);
  const model = useEditor((s) => s.model);
  const tab = useEditor((s) => s.rightTab);
  const set = useEditor((s) => s.set);
  // 选中的是连线，或者选了多个对象：两个页签都显示同一块内容
  const special = useEditor(
    (s) => !!s.selectedLinkId || s.selectedIds.length > 1,
  );

  const action = visual ? galleryMode : "add";
  const selectionCount = useEditor((s) => s.selectedIds.length);
  const selectedLink = useEditor((s) => !!s.selectedLinkId);
  const contextTitle = selectedLink
    ? "连线属性"
    : selectionCount > 1
      ? `已选 ${selectionCount} 个对象`
      : visual
        ? (visual.type === "flowCard" && visual.format?.flow?.title?.text?.trim()) ||
          visual.format?.title?.text?.trim() ||
          (visual.type === "text" && visual.format?.text?.content?.trim()) ||
          autoTitle(model, visual) || VISUAL_LABELS[visual.type]
        : tab === "format" ? "页面设置" : "添加组件";

  return (
    <div className="pane viz-pane">
      <div className="editor-selection-context">
        {visual && <VisualIcon type={visual.type} />}
        <div className="editor-selection-copy">
          <strong title={contextTitle}>{contextTitle}</strong>
          <span>{selectedLink ? "调整连接方式与线条" : selectionCount > 1 ? "使用工具栏排列或对齐" : visual ? `${VISUAL_LABELS[visual.type]} · 当前选中` : "选择画布对象以配置属性"}</span>
        </div>
      </div>
      <div className="pane-tabs">
        <button
          type="button"
          className={cx(tab === "build" && "active")}
          aria-pressed={tab === "build"}
          onClick={() => set({ rightTab: "build" })}
        >
          生成视觉对象
        </button>
        <button
          type="button"
          className={cx(tab === "format" && "active")}
          aria-pressed={tab === "format"}
          onClick={() => set({ rightTab: "format" })}
        >
          格式
        </button>
      </div>
      {special ? (
        <FormatPane />
      ) : tab === "build" ? (
        <div className="pane-scroll">
          <div className="viz-gallery-actions" role="group" aria-label="视觉对象操作">
            <button type="button" aria-pressed={action === "add"} onClick={() => setGalleryMode("add")}>新增视觉对象</button>
            <button type="button" aria-pressed={action === "change"} disabled={!visual} onClick={() => setGalleryMode("change")}>更改当前类型</button>
          </div>
          <p className="viz-gallery-hint" role="status">{action === "add"
            ? "选择图标新增组件，不会替换当前对象。"
            : "选择图标更改当前对象；沿用现有字段适配规则。"}</p>
          <div className="studio-chart-categories" role="group" aria-label="图表用途">
            {(["all","compare","trend","detail","content"] as const).map(group => <button key={group} type="button" aria-pressed={galleryGroup === group} onClick={() => setGalleryGroup(group)}>{({all:"全部",compare:"比较",trend:"趋势",detail:"明细",content:"内容"})[group]}</button>)}
          </div>
          <div className="gallery" role="group" aria-label={action === "add" ? "新增视觉对象类型" : "更改当前视觉对象类型"}>
            {GALLERY.filter(t => inGalleryGroup(t, galleryGroup)).map((t) => (
              <button
                key={t}
                type="button"
                className={cx("gallery-item", action === "change" && visual?.type === t && "active")}
                title={`${action === "add" ? "新增" : "更改为"}${VISUAL_LABELS[t]}`}
                aria-label={`${action === "add" ? "新增" : "更改为"}${VISUAL_LABELS[t]}`}
                aria-pressed={action === "change" ? visual?.type === t : undefined}
                onClick={() => {
                  if (action === "change" && visual) changeType(visual.id, t);
                  else addVisual(t);
                }}
              >
                <VisualIcon type={t} />
              </button>
            ))}
          </div>
          {visual ? (
            <>
              <div className="viz-type-name">当前对象字段 · {VISUAL_LABELS[visual.type]}</div>
              {VISUAL_WELLS[visual.type].map((w) => (
                <Well key={w.key} visual={visual} well={w} />
              ))}
              {visual.type === "parentChildTable" && (
                <DirectRelationshipSelect
                  model={model}
                  value={visual.parentChild?.relationshipId ?? ""}
                  onChange={(relationshipId) => updateVisual(visual.id, (v) => {
                    v.parentChild = relationshipId ? { relationshipId } : undefined;
                  })}
                />
              )}
              <SortSection visual={visual} />
              {visual.type === "text" && (
                <div className="pane-empty">
                  文本框的内容在「格式」页签里填写。
                </div>
              )}
              {visual.type === "flowCard" && (
                <div className="pane-empty">
                  流程卡片不放字段时就是一张写字的卡片：双击卡片直接输入，颜色和形状在「格式」页签里调。
                  <br />
                  把鼠标移到卡片上，四边会出现小圆点，按住圆点拖到另一张卡片上就连出一条线。
                </div>
              )}
            </>
          ) : (
            <div className="pane-empty">
              点上面的图标新建一个视觉对象；或者直接把右边「数据」里的字段拖到画布上。
              <br />
              选中画布上的视觉对象后，这里可以换类型、调整字段。
            </div>
          )}
        </div>
      ) : (
        <FormatPane />
      )}
    </div>
  );
}
