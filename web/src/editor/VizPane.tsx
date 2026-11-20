// 右侧「可视化」面板：选图表类型、把字段放进字段井、排序和前 N 项；另一个页签是格式。
import { statusMetricFields } from "../../../shared/status-card.ts";
import { replaceMissingMeasure } from "./measure-recovery.ts";
import { ButtonActionEditor } from "./ButtonActionEditor.tsx";
import { ChartTypePicker } from "./ChartTypePicker.tsx";
import { useMemo, useRef, useState } from "react";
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
  Button,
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
import { MeasureDialog, NumFormatEditor } from "./FieldsPane.tsx";
import { missingMeasureFields } from "../../../shared/measure-health.ts";
import { FormatPane } from "./FormatPane.tsx";
import { DirectRelationshipSelect } from "./DirectRelationshipSelect.tsx";
import {
  addField,
  type DragPayload,
  columnOf,
  getDrag,
  removeItem,
  selectedVisual,
  setDrag,
  updateVisual,
  useEditor,
} from "./store.ts";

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
  const [replacement, setReplacement] = useState("");
  const hit = item.kind === "column" ? columnOf(model, item.field) : null;
  const asDim = isDimItem(item, well);
  const label = itemLabel(model, item, well);
  const missing =
    item.kind === "column"
      ? !hit
      : !model.measures.some((m) => m.id === item.measureId);
  const [editingMeasure, setEditingMeasure] = useState(false);
  const measureDef = item.kind === "measure" ? model.measures.find((m) => m.id === item.measureId) : undefined;
  const lostFields = measureDef ? missingMeasureFields(model, measureDef) : [];
  const broken = lostFields.length > 0;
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
    <>
    <div
      className={cx("chip", (missing || broken) && "missing")}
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
            aria-label={missing && item.kind === "measure" ? `${label}，指标绑定失效，选择替换` : broken ? `${label}，指标引用的字段已失效` : undefined}
          >
            <span className="ellipsis">{label}</span>
            <ChevronDown size={12} />
          </button>
        )}
      >
        {(closeMenu) => (
          <div className="menu chip-menu">
            {missing && item.kind === "measure" && <div className="menu-pad">
              <p role="status">原指标已被移除，当前绑定不参与查询。</p>
              {well.accepts !== "dim" && model.measures.length ? <>
                <label>替换为现有指标<select aria-label="替换为现有指标" value={replacement} onChange={e=>setReplacement(e.target.value)}>
                  <option value="">请选择替代指标</option>
                  {model.measures.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
                </select></label>
                <p>应用后保留此项的显示名、数字格式、顺序，以及引用此项的排序和前 N 配置；这些配置将作用于新指标。只修改草稿。</p>
                <Button size="sm" disabled={!model.measures.some(m=>m.id===replacement)} onClick={()=>updateVisual(visual.id,v=>{
                  replaceMissingMeasure(v,useEditor.getState().model,well.key,item.id,replacement);
                })}>应用指标替换</Button>
              </> : <p>当前没有可替换的指标。请先在模型中配置有效指标，或移除此绑定。</p>}
              <MenuDivider />
            </div>}
            {broken && <div className="menu-pad">
              <p role="status">指标「{measureDef!.name}」引用的字段{lostFields.map((f) => `「${f.column}」`).join("、")}已不在模型里，此图无法取数。</p>
              <Button size="sm" onClick={() => { closeMenu(); setEditingMeasure(true); }}>编辑度量值</Button>
              <MenuDivider />
            </div>}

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
            {(!asDim || (visual.type === "boxplot" && well.key === "samples")) && (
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
    {editingMeasure && measureDef && <MeasureDialog tableId={measureDef.table} measure={measureDef} onClose={() => setEditingMeasure(false)} />}
    </>
  );
}

// Keep the field catalogue in the report's authorized model. The store applies the
// same aggregation, grain, capacity and undo semantics as a drop into this well.
function WellFieldSelect({ visual, well }: { visual: Visual; well: WellDef }) {
  const model = useEditor(s => s.model);
  const select = useRef<HTMLSelectElement>(null);
  const [choice, setChoice] = useState("");
  const allowMeasures = well.accepts !== "dim" && visual.type !== "rankingCard";
  const dateAxis = visual.type === "trendKpi" && well.key === "axis";
  const status = visual.type === "statusCard";
  const numericColumns = status || (visual.type === "boxplot" && well.key === "samples");
  const pairedTable = visual.type === "boxplot"
    ? visual.wells[well.key === "samples" ? "axis" : "samples"]?.[0]?.field?.table
    : undefined;
  const { groups, fields } = useMemo(() => {
    type Field = Extract<DragPayload, {kind: "column" | "measure"}>;
    const fields = new Map<string, Field>();
    const option = (label: string, field: Field) => {
      const key = JSON.stringify(field);
      fields.set(key, field);
      return <option key={key} value={key}>{label}</option>;
    };
    const groups = model.tables.flatMap(table => {
      if (pairedTable && pairedTable !== table.id) return [];
      const columns = table.columns.filter(c => !c.hidden &&
        (!dateAxis || isDateType(c.dataType)) && (!numericColumns || c.dataType === "number"));
      const measures = allowMeasures ? model.measures.filter(m => m.table === table.id && (!status || statusMetricFields(m.expr, model).length > 0)) : [];
      if (!columns.length && !measures.length) return [];
      return [(
        <optgroup key={table.id} label={table.label || table.name}>
          {measures.map(m => option(`${m.name}（指标）`, {kind: "measure", measureId: m.id}))}
          {columns.map(c => option(c.label ? `${c.label}（${c.name}）` : c.name, {kind: "column", table: table.id, column: c.name}))}
        </optgroup>
      )];
    });
    return { groups, fields };
  }, [model, allowMeasures, dateAxis, numericColumns, pairedTable, status]);

  const count = visual.wells[well.key]?.length ?? 0;
  const full = well.max !== undefined && count >= well.max;
  const action = full ? (count === 1 ? "替换" : "替换末项") : "添加";
  const field = fields.get(choice);
  return (
    <div className="well-field-binding">
      <select
        ref={select}
        className="well-field-select"
        aria-label={`${well.label} · 选择字段`}
        value={field ? choice : ""}
        disabled={!groups.length}
        onChange={event => setChoice(event.currentTarget.value)}
      >
        <option value="">{groups.length ? "选择或拖入字段" : "没有可选字段"}</option>
        {groups}
      </select>
      <button type="button" disabled={!field} aria-label={`${well.label} · ${action}字段`} onClick={() => {
        if (!field) return;
        addField(visual.id, field, well.key);
        setChoice("");
        select.current?.focus();
      }}>{action}</button>
    </div>
  );
}

function Well({ visual, well }: { visual: Visual; well: WellDef }) {
  const items = visual.wells[well.key] ?? [];
  const [over, setOver] = useState(false);

  const accept = () => {
    const p = getDrag();
    if (!p || p.kind === "component") return false;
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
        <WellFieldSelect visual={visual} well={well} />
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
  "heatmap",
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
  const visual = useEditor(selectedVisual);
  const model = useEditor((s) => s.model);
  const tab = useEditor((s) => s.rightTab);
  const set = useEditor((s) => s.set);
  // 选中的是连线，或者选了多个对象：两个页签都显示同一块内容
  const special = useEditor(
    (s) => !!s.selectedLinkId || s.selectedIds.length > 1,
  );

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
          {visual && <ChartTypePicker key={visual.id} visual={visual} model={model} />}
          {visual ? (
            <>
              <div className="viz-type-name">当前对象字段 · {VISUAL_LABELS[visual.type]}</div>
              {VISUAL_WELLS[visual.type].map((w) => (
                <Well key={JSON.stringify([visual.id, visual.type, w.key])} visual={visual} well={w} />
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
              {visual.type === "actionButton" ? <ButtonActionEditor visual={visual} /> : <SortSection visual={visual} />}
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
              从左侧「组件库」添加组件；或者把「选择数据」里的字段拖到画布上。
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
