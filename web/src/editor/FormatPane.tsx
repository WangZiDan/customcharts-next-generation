import { usePageParameterChange } from "./PageParameterReview.tsx";
import { StatusRulesEditor } from "./StatusRulesEditor.tsx";
import { StyleTemplatePanel } from "./StyleTemplatePanel.tsx";
// 「格式」页签：选中视觉对象时调它的格式；什么都没选时调整页面和整份看板的主题。
import { useId, useState } from "react";
import { ChevronDown, ChevronRight, RotateCcw } from "lucide-react";
import type { FlowRule, Page, Visual } from "../../../shared/types.ts";
import { VISUAL_WELLS, isDimItem } from "../../../shared/visuals.ts";
import {
  ColorInput,
  CommitInput,
  IconButton,
  NumberInput,
  Segmented,
  Select,
  Toggle,
  cx,
} from "../ui.tsx";
import {
  resolveFormat,
  sectionsFor,
  type FField,
  type FSection,
  type VisualFormat,
} from "../visuals/defaults.ts";
import { getPath, setPath } from "../visuals/format.ts";
import { itemLabel } from "../visuals/host.tsx";
import { PALETTES, themeOf } from "../visuals/theme.ts";
import {
  FlowRules,
  IconPicker,
  LinkFormat,
  MultiHint,
  PageLink,
} from "./FlowFormat.tsx";
import {
  currentPage,
  selectedLink,
  selectedVisual,
  updateVisual,
  useEditor,
} from "./store.ts";
import { CardTemplatePanel } from "./CardDesigner.tsx";
import { RowLinkEditor } from "./RowLinkEditor.tsx";

function Control({
  visual,
  fmt,
  field,
}: {
  visual: Visual;
  fmt: VisualFormat;
  field: FField;
}) {
  const model = useEditor((s) => s.model);
  const series = useEditor((s) => s.seriesInfo[visual.id]);
  const value = getPath(fmt, field.path);
  const set = (v: unknown, coalesce = true) =>
    updateVisual(
      visual.id,
      (d) => setPath(d.format, field.path, v),
      coalesce ? `fmt:${visual.id}:${field.path}` : undefined,
    );
  const c = field.ctl;

  switch (c.t) {
    case "toggle":
      return (
        <Toggle
          checked={!!value}
          onChange={(v) => set(v, false)}
          label={field.label}
        />
      );
    case "text":
      return (
        <CommitInput
          aria-label={field.label}
          value={value ?? ""}
          placeholder={c.placeholder}
          onCommit={(v) => set(v || undefined)}
        />
      );
    case "textarea":
      return (
        <textarea
          className="input"
          aria-label={field.label}
          rows={4}
          value={value ?? ""}
          placeholder={c.placeholder}
          onChange={(e) => set(e.target.value)}
        />
      );
    case "number":
      return (
        <NumberInput
          label={field.label}
          value={value ?? null}
          min={c.min}
          max={c.max}
          step={c.step}
          suffix={c.suffix}
          placeholder={c.placeholder}
          onChange={(v) =>
            set(v === null ? (c.placeholder ? null : undefined) : v)
          }
        />
      );
    case "color":
      return <ColorInput label={field.label} value={value} onChange={(v) => set(v)} allowNone />;
    case "select":
      return (
        <Select
          label={field.label}
          value={String(value ?? "")}
          onChange={(v) => set(v, false)}
          options={c.options.map(([v, l]) => ({ value: v, label: l }))}
        />
      );
    case "seg":
      return (
        <Segmented
          value={String(value ?? "")}
          onChange={(v) => set(v, false)}
          options={c.options.map(([v, l]) => ({ value: v, label: l }))}
        />
      );
    case "seriesColors": {
      if (!series?.length)
        return (
          <div className="fmt-note">
            图里有数据后，这里可以给每个系列单独指定颜色。
          </div>
        );
      const custom = (fmt.colors.series ?? {}) as Record<string, string>;
      return (
        <div className="series-colors">
          {series.map((s) => (
            <div key={s.name} className="prop-row">
              <span className="ellipsis" title={s.name}>
                {s.name}
              </span>
              <span className="row">
                {custom[s.name] && (
                  <IconButton
                    label="恢复默认颜色"
                    size="sm"
                    onClick={() =>
                      updateVisual(visual.id, (d) =>
                        setPath(
                          d.format,
                          "colors.series",
                          Object.fromEntries(
                            Object.entries(custom).filter(
                              ([k]) => k !== s.name,
                            ),
                          ),
                        ),
                      )
                    }
                  >
                    <RotateCcw size={12} />
                  </IconButton>
                )}
                <ColorInput
                  value={custom[s.name] ?? s.color}
                  onChange={(v) =>
                    v &&
                    updateVisual(visual.id, (d) =>
                      setPath(d.format, "colors.series", {
                        ...custom,
                        [s.name]: v,
                      }),
                    )
                  }
                />
              </span>
            </div>
          ))}
        </div>
      );
    }
    case "icon":
      return (
        <IconPicker
          value={String(value ?? "")}
          onChange={(v) => set(v, false)}
        />
      );
    case "statusRules":
      return <StatusRulesEditor key={visual.id} value={value} onChange={rules => set(rules, false)} />;
    case "flowRules":
      return <FlowRules visual={visual} rules={(value ?? []) as FlowRule[]} />;
    case "pageLink":
      return (
        <PageLink value={String(value ?? "")} onChange={(v) => set(v, false)} />
      );
    case "condFormat": {
      const wells = VISUAL_WELLS[visual.type];
      const items = wells.flatMap((w) =>
        (visual.wells[w.key] ?? [])
          .filter((i) => !isDimItem(i, w))
          .map((i) => ({ item: i, well: w })),
      );
      if (!items.length)
        return (
          <div className="fmt-note">
            先放入数值字段，再给它设置色阶或数据条。
          </div>
        );
      const cond = fmt.table.cond ?? {};
      return (
        <div className="series-colors">
          {items.map(({ item, well }) => {
            const rule = cond[item.id] ?? { type: "none" as const };
            const write = (next: { type: string; color?: string }) =>
              updateVisual(visual.id, (d) =>
                setPath(d.format, "table.cond", { ...cond, [item.id]: next }),
              );
            return (
              <div key={item.id} className="cond-row">
                <span className="ellipsis">{itemLabel(model, item, well)}</span>
                <span className="row">
                  <Select
                    value={rule.type}
                    onChange={(t) => write({ ...rule, type: t })}
                    options={[
                      { value: "none", label: "无" },
                      { value: "scale", label: "色阶" },
                      { value: "bar", label: "数据条" },
                    ]}
                  />
                  {rule.type !== "none" && (
                    <ColorInput
                      value={rule.color}
                      onChange={(v) => write({ ...rule, color: v })}
                      allowNone
                    />
                  )}
                </span>
              </div>
            );
          })}
        </div>
      );
    }
  }
}

function Section({
  visual,
  fmt,
  section,
  open,
  onToggle,
}: {
  visual: Visual;
  fmt: VisualFormat;
  section: FSection;
  open: boolean;
  onToggle: () => void;
}) {
  const bodyId = useId();
  const fields = section.fields.filter((f) => !f.when || f.when(fmt, visual));
  const on = section.toggle ? !!getPath(fmt, section.toggle) : true;
  return (
    <div className={cx("fmt-section", open && "open")}>
      <div className="fmt-head fmt-head-disclosure">
        <button type="button" className="fmt-trigger" onClick={onToggle}
          aria-expanded={open} aria-controls={open ? bodyId : undefined}>
          {open ? <ChevronDown size={14} aria-hidden="true" /> : <ChevronRight size={14} aria-hidden="true" />}
          <span className="grow">{section.label}</span>
        </button>
        {section.toggle && (
          <Toggle
            checked={on}
            onChange={(v) =>
              updateVisual(visual.id, (d) =>
                setPath(d.format, section.toggle!, v),
              )
            }
            label={section.label}
          />
        )}
      </div>
      {open && (
        <div id={bodyId} className={cx("fmt-body", !on && "off")}>
          {fields.map((f) => {
            const wide =
              f.ctl.t === "textarea" ||
              f.ctl.t === "seriesColors" ||
              f.ctl.t === "condFormat" ||
              f.ctl.t === "icon" ||
              f.ctl.t === "flowRules" ||
              f.ctl.t === "statusRules" ||
              (f.ctl.t === "text" && f.label.length > 0);
            return wide ? (
              <div key={f.path} className="prop-col">
                {f.label && <span>{f.label}</span>}
                <Control visual={visual} fmt={fmt} field={f} />
              </div>
            ) : (
              <div key={f.path} className="prop-row">
                <span>{f.label}</span>
                <Control visual={visual} fmt={fmt} field={f} />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

const PAGE_SIZES = [
  { value: "1280x720", label: "16:9（1280 × 720）" },
  { value: "1600x900", label: "16:9 大（1600 × 900）" },
  { value: "960x720", label: "4:3（960 × 720）" },
  { value: "1280x1600", label: "长页（1280 × 1600）" },
  { value: "custom", label: "自定义" },
] as const;

function PageFormat() {
  const parameterChange = usePageParameterChange();
  const page = useEditor(currentPage);
  const parameterModel = useEditor(s=>s.model);
  const theme = useEditor((s) => s.doc.theme);
  const change = useEditor((s) => s.change);
  if (!page) return null;
  const sizeKey = `${page.width}x${page.height}`;
  const preset = PAGE_SIZES.some((p) => p.value === sizeKey)
    ? sizeKey
    : "custom";
  const patchPage = (fn: (p: Page) => void, key: string) =>
    change((d) => {
      const p = d.doc.pages.find((x) => x.id === page.id);
      if (p) fn(p);
    }, key);
  const resolved = themeOf(theme);

  return (
    <div className="pane-scroll">
      <div className="fmt-section open">
        <div className="fmt-head static">
          <span className="grow">整份看板的主题</span>
        </div>
        <div className="fmt-body">
          <div className="prop-row">
            <span>明暗</span>
            <Segmented
              value={theme.mode}
              onChange={(mode) => change((d) => void (d.doc.theme.mode = mode))}
              options={[
                { value: "light", label: "浅色" },
                { value: "dark", label: "深色" },
              ]}
            />
          </div>
          <div className="prop-col">
            <span>配色方案</span>
            <div className="palette-list">
              {PALETTES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={cx(
                    "palette-item",
                    theme.palette === p.id && "active",
                  )}
                  onClick={() =>
                    change((d) => void (d.doc.theme.palette = p.id))
                  }
                >
                  <span className="palette-swatches">
                    {(theme.mode === "dark" ? p.dark : p.light).map((c, i) => (
                      <i key={i} style={{ background: c }} />
                    ))}
                  </span>
                  <span>{p.name}</span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
      <div className="fmt-section open">
        <div className="fmt-head static">
          <span className="grow">这一页</span>
        </div>
        <div className="fmt-body">
          <div className="prop-col">
            <span>页面名称</span>
            <CommitInput
              value={page.name}
              onCommit={(v) =>
                v.trim() && patchPage((p) => (p.name = v.trim()), "page:name")
              }
            />
          </div>
          {parameterChange.dialog}
          <label className="prop-col">跨看板受理字段（单个键，可选）
            <select aria-label="跨看板受理字段" value={page.acceptParameter ? JSON.stringify(page.acceptParameter) : ""} onChange={e=>{const value=e.currentTarget.value;e.currentTarget.focus();parameterChange.request(value?JSON.parse(value):undefined);}}>
              <option value="">不受理参数</option>
              {parameterModel.tables.flatMap(t=>t.columns.filter(c=>!c.hidden&&["number","string"].includes(c.dataType)).map(c=><option key={t.id+"/"+c.name} value={JSON.stringify({table:t.id,column:c.name})}>{t.label||t.name} / {c.label||c.name}</option>))}
            </select><span>发布后仅同一数据源可传入，固定筛选和权限仍强制生效。</span>
          </label>
          <div className="prop-col">
            <span>画布尺寸</span>
            <Select
              value={preset}
              onChange={(v) => {
                if (v === "custom") return;
                const [w, h] = v.split("x").map(Number);
                patchPage((p) => {
                  p.width = w!;
                  p.height = h!;
                }, "page:size");
              }}
              options={PAGE_SIZES}
            />
          </div>
          <div className="prop-row">
            <span>宽 × 高</span>
            <span className="pair">
              <NumberInput
                value={page.width}
                min={320}
                max={4000}
                onChange={(v) =>
                  v && patchPage((p) => (p.width = v), "page:size")
                }
              />
              <NumberInput
                value={page.height}
                min={240}
                max={8000}
                onChange={(v) =>
                  v && patchPage((p) => (p.height = v), "page:size")
                }
              />
            </span>
          </div>
          <div className="prop-row">
            <span>背景色</span>
            <ColorInput
              value={page.background ?? resolved.page}
              onChange={(v) => patchPage((p) => (p.background = v), "page:bg")}
              allowNone
            />
          </div>
        </div>
      </div>
      <div className="pane-empty">
        选中画布上的视觉对象，可以调它的标题、图例、坐标轴、数据标签、颜色等格式。
      </div>
    </div>
  );
}

/** 恢复默认格式时，手写的文字留着 */
function keepText(v: Visual): Record<string, any> {
  if (v.type === "statusCard" && v.format?.status) return { status: v.format.status };
  if (v.type === "text") return { text: { content: v.format?.text?.content } };
  if (v.type === "flowCard") {
    const f = v.format?.flow ?? {};
    return {
      flow: {
        title: { text: f.title?.text },
        main: { text: f.main?.text },
        sub: { text: f.sub?.text },
        link: f.link,
      },
    };
  }
  return {};
}

export function FormatPane() {
  const visual = useEditor(selectedVisual);
  const link = useEditor(selectedLink);
  const count = useEditor((s) => s.selectedIds.length);
  const [open, setOpen] = useState<Set<string>>(
    new Set(["title", "text", "card", "statusRules", "slicer", "flowShape", "flowTitle"]),
  );
  if (link) return <LinkFormat link={link} />;
  if (count > 1) return <MultiHint count={count} />;
  if (!visual) return <PageFormat />;
  const fmt = resolveFormat(visual);
  const sections = sectionsFor(visual);
  const dirty = Object.keys(visual.format ?? {}).length > 0;
  return (
    <div className="pane-scroll">
      <StyleTemplatePanel visual={visual}/>
      {visual.type === "colorCards" && <CardTemplatePanel visual={visual} />}
      {visual.type === "table" && <RowLinkEditor visual={visual} />}
      <div className="fmt-body">
        <label className="prop-col">
          <span>图表说明</span>
          <textarea
            className="input"
            aria-label="图表说明"
            rows={3}
            value={visual.description ?? ""}
            placeholder="补充统计口径、单位或阅读方法；发布后可查看"
            onChange={(e) =>
              updateVisual(
                visual.id,
                (d) => (d.description = e.target.value || undefined),
                `description:${visual.id}`,
              )
            }
          />
        </label>
      </div>
      {sections.map((s) => (
        <Section
          key={s.id}
          visual={visual}
          fmt={fmt}
          section={s}
          open={open.has(s.id)}
          onToggle={() =>
            setOpen((cur) => {
              const n = new Set(cur);
              if (n.has(s.id)) n.delete(s.id);
              else n.add(s.id);
              return n;
            })
          }
        />
      ))}
      {dirty && (
        <button
          type="button"
          className="fmt-reset"
          onClick={() =>
            updateVisual(visual.id, (v) => (v.format = keepText(v)))
          }
        >
          <RotateCcw size={13} />
          恢复默认格式
        </button>
      )}
    </div>
  );
}
