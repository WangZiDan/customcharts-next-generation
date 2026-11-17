import { useState, type PointerEvent } from "react";
import { Copy, Grip, Plus, Trash2 } from "lucide-react";
import {
  CARD_BLOCK_LABELS,
  cardBlock,
  defaultCardTemplate,
  templateOf,
  type CardBlock,
  type CardBlockKind,
} from "../../../shared/card-template.ts";
import type { FieldRef, Visual, WellItem } from "../../../shared/types.ts";
import {
  Button,
  Checkbox,
  ColorInput,
  Field,
  IconButton,
  Modal,
  NumberInput,
  Select,
  TextInput,
} from "../ui.tsx";
import { CardBlockContent } from "../visuals/ColorCards.tsx";
import { currentPage, uid, updateVisual, useEditor } from "./store.ts";
import "../styles/card-designer.css";

export function RowLinkEditor({ visual }: { visual: Visual }) {
  const pages = useEditor((s) => s.doc.pages),
    model = useEditor((s) => s.model);
  const link = visual.rowLink ?? { pageId: "", carry: [] };
  const write = (next: Visual["rowLink"]) =>
    updateVisual(visual.id, (v) => {
      v.rowLink = next;
    });
  const items = Object.values(visual.wells).flat();
  const targets = model.tables.flatMap((t) =>
    t.columns.map((c) => ({
      value: JSON.stringify({ table: t.id, column: c.name }),
      label: `${t.label || t.name} / ${c.label || c.name}`,
    })),
  );
  return (
    <div className="template-panel">
      <b>点击行跳转</b>
      <Select
        value={link.pageId}
        onChange={(pageId) => write({ ...link, pageId })}
        options={[
          { value: "", label: "不跳转" },
          ...pages.map((p) => ({ value: p.id, label: p.name })),
        ]}
      />
      {link.pageId && (
        <>
          <p className="fmt-note">携带字段值作为目标页筛选。</p>
          {link.carry.map((c, i) => (
            <div className="template-carry-row" key={i}>
              <Select
                value={c.itemId}
                onChange={(itemId) =>
                  write({
                    ...link,
                    carry: link.carry.map((n, j) =>
                      j === i ? { ...n, itemId } : n,
                    ),
                  })
                }
                options={[
                  { value: "", label: "来源字段" },
                  ...items.map((n) => ({
                    value: n.id,
                    label:
                      n.label ||
                      model.tables
                        .find((t) => t.id === n.field?.table)
                        ?.columns.find((c) => c.name === n.field?.column)
                        ?.label ||
                      n.field?.column ||
                      n.id,
                  })),
                ]}
              />
              <Select
                value={JSON.stringify(c.target)}
                onChange={(value) =>
                  write({
                    ...link,
                    carry: link.carry.map((n, j) =>
                      j === i ? { ...n, target: JSON.parse(value) } : n,
                    ),
                  })
                }
                options={targets}
              />
              <IconButton
                label="移除传参"
                onClick={() =>
                  write({
                    ...link,
                    carry: link.carry.filter((_, j) => j !== i),
                  })
                }
              >
                <Trash2 size={12} />
              </IconButton>
            </div>
          ))}
          <Button
            size="sm"
            disabled={!targets.length}
            onClick={() =>
              write({
                ...link,
                carry: [
                  ...link.carry,
                  {
                    itemId: items[0]?.id ?? "",
                    target: JSON.parse(targets[0]!.value),
                  },
                ],
              })
            }
          >
            添加传参
          </Button>
        </>
      )}
    </div>
  );
}
export function CardTemplatePanel({ visual }: { visual: Visual }) {
  const [open, setOpen] = useState(false),
    t = templateOf(visual);
  return (
    <div className="template-panel">
      <b>卡片模板</b>
      <p className="fmt-note">
        内部内容、布局和数据绑定均可自定义，模板按查询结果重复生成。
      </p>
      <Button variant="primary" size="sm" onClick={() => setOpen(true)}>
        设计卡片内容
      </Button>
      <small>
        {t.blocks.length} 个内容块 · {t.width} × {t.height}
      </small>
      {open && <CardDesigner visual={visual} onClose={() => setOpen(false)} />}
    </div>
  );
}
function CardDesigner({
  visual,
  onClose,
}: {
  visual: Visual;
  onClose(): void;
}) {
  const model = useEditor((s) => s.model),
    pages = useEditor((s) => s.doc.pages);
  const [t, setT] = useState(() => structuredClone(templateOf(visual))),
    [items, setItems] = useState<WellItem[]>(() =>
      structuredClone(visual.wells.fields ?? []),
    ),
    [selected, setSelected] = useState(t.blocks[0]?.id ?? "");
  const [initialDraft] = useState(() => JSON.stringify({ t, items }));
  const [confirmExit, setConfirmExit] = useState(false);
  const requestClose = () => {
    if (JSON.stringify({ t, items }) !== initialDraft) setConfirmExit(true);
    else onClose();
  };
  const b = t.blocks.find((b) => b.id === selected);
  const patch = (p: Partial<CardBlock>) =>
    setT((t) => ({
      ...t,
      blocks: t.blocks.map((n) => (n.id === selected ? { ...n, ...p } : n)),
    }));
  const fields = model.tables.flatMap((table) =>
    table.columns.map((column) => ({
      field: { table: table.id, column: column.name },
      label: `${table.label || table.name} / ${column.label || column.name}`,
    })),
  );
  const options = [
    { value: "", label: "未绑定" },
    ...fields.map((f) => ({ value: JSON.stringify(f.field), label: f.label })),
  ];
  const ensure = (ref: FieldRef) => {
    const old = items.find(
      (i) => i.field?.table === ref.table && i.field.column === ref.column,
    );
    if (old) return old.id;
    const id = uid("card_field");
    setItems((list) => [
      ...list,
      { id, kind: "column", field: ref, agg: "none" },
    ]);
    return id;
  };
  const binding = (label: string, slot: string) => (
    <Field key={slot} label={label}>
      <Select
        value={
          items.find((i) => i.id === b?.bindings[slot])?.field
            ? JSON.stringify(
                items.find((i) => i.id === b?.bindings[slot])!.field,
              )
            : ""
        }
        onChange={(s) =>
          patch({
            bindings: {
              ...b!.bindings,
              [slot]: s ? ensure(JSON.parse(s)) : "",
            },
          })
        }
        options={options}
      />
    </Field>
  );
  const add = (kind: CardBlockKind) => {
    const next = cardBlock(kind, t.blocks.length);
    next.w = Math.min(next.w, t.width - 24);
    next.y = Math.max(12, ...t.blocks.map((b) => b.y + b.h + 12));
    if (next.y + next.h + 12 > 4000) return;
    setT((t) => ({
      ...t,
      height: Math.max(t.height, next.y + next.h + 12),
      blocks: [...t.blocks, next],
    }));
    setSelected(next.id);
  };
  const drag = (
    e: PointerEvent<HTMLElement>,
    block: CardBlock,
    resize = false,
  ) => {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    setSelected(block.id);
    const sx = e.clientX,
      sy = e.clientY,
      start = { x: block.x, y: block.y, w: block.w, h: block.h };
    const move = (ev: globalThis.PointerEvent) => {
      const dx = ev.clientX - sx,
        dy = ev.clientY - sy;
      setT((old) => ({
        ...old,
        blocks: old.blocks.map((n) =>
          n.id !== block.id
            ? n
            : resize
              ? {
                  ...n,
                  w: Math.min(
                    old.width - n.x,
                    Math.max(24, Math.round((start.w + dx) / 4) * 4),
                  ),
                  h: Math.min(
                    old.height - n.y,
                    Math.max(20, Math.round((start.h + dy) / 4) * 4),
                  ),
                }
              : {
                  ...n,
                  x: Math.max(
                    0,
                    Math.min(
                      old.width - n.w,
                      Math.round((start.x + dx) / 4) * 4,
                    ),
                  ),
                  y: Math.max(
                    0,
                    Math.min(
                      old.height - n.h,
                      Math.round((start.y + dy) / 4) * 4,
                    ),
                  ),
                },
        ),
      }));
    };
    const up = () => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up, { once: true });
  };
  const itemOptions = [
    { value: "", label: "未选择" },
    ...items.map((i) => ({
      value: i.id,
      label:
        fields.find((f) => JSON.stringify(f.field) === JSON.stringify(i.field))
          ?.label || i.id,
    })),
  ];
  return (
    <>
    <Modal
      title="设计卡片内容"
      bodyClass="precision-card-designer-body"
      width={1250}
      onClose={requestClose}
      footer={
        <>
          <Button onClick={requestClose}>取消</Button>
          <Button
            variant="primary"
            onClick={() => {
              updateVisual(visual.id, (v) => {
                v.cardTemplate = t;
                v.wells.fields = items;
              });
              onClose();
            }}
          >
            应用卡片模板
          </Button>
        </>
      }
    >
      <div className="card-designer">
        <aside className="card-designer-palette">
          <b>内容块</b>
          {Object.entries(CARD_BLOCK_LABELS).map(([kind, label]) => (
            <Button
              key={kind}
              size="sm"
              icon={<Plus size={13} />}
              onClick={() => add(kind as CardBlockKind)}
            >
              {label}
            </Button>
          ))}
          <hr />
          <b>模板设置</b>
          <Field label="卡片宽度">
            <NumberInput
              value={t.width}
              min={160}
              max={1200}
              onChange={(width) => width && setT((t) => ({ ...t, width }))}
            />
          </Field>
          <Field label="卡片高度">
            <NumberInput
              value={t.height}
              min={80}
              max={4000}
              onChange={(height) => height && setT((t) => ({ ...t, height }))}
            />
          </Field>
          <Field label="排列方式">
            <Select
              value={t.layout}
              onChange={(layout) => setT((t) => ({ ...t, layout }))}
              options={[
                { value: "grid", label: "网格卡片" },
                { value: "row", label: "横向卡片" },
                { value: "flow", label: "按来源连线" },
              ]}
            />
          </Field>
          <Field label="列数（0自动）">
            <NumberInput
              value={t.columns}
              min={0}
              max={12}
              onChange={(n) => setT((t) => ({ ...t, columns: n ?? 0 }))}
            />
          </Field>
          <Field label="卡片间距">
            <NumberInput
              value={t.gap}
              min={0}
              max={100}
              onChange={(n) => setT((t) => ({ ...t, gap: n ?? 0 }))}
            />
          </Field>
          <Checkbox
            checked={t.repeat}
            onChange={(repeat) => setT((t) => ({ ...t, repeat }))}
          >
            按记录重复生成
          </Checkbox>
          <Field label="记录分组／主键字段">
            <Select
              value={t.keyItemId}
              onChange={(keyItemId) => setT((t) => ({ ...t, keyItemId }))}
              options={itemOptions}
            />
          </Field>
          <Field label="来源记录字段">
            <Select
              value={t.parentItemId}
              onChange={(parentItemId) => setT((t) => ({ ...t, parentItemId }))}
              options={itemOptions}
            />
          </Field>
          <Field label="卡片背景">
            <ColorInput
              value={t.background}
              onChange={(background) =>
                background && setT((t) => ({ ...t, background }))
              }
            />
          </Field>
          <Field label="边框颜色">
            <ColorInput
              value={t.border}
              onChange={(border) => border && setT((t) => ({ ...t, border }))}
            />
          </Field>
          <Field label="圆角">
            <NumberInput
              value={t.radius}
              min={0}
              max={80}
              onChange={(n) => setT((t) => ({ ...t, radius: n ?? 0 }))}
            />
          </Field>
          <Checkbox
            checked={t.shadow}
            onChange={(shadow) => setT((t) => ({ ...t, shadow }))}
          >
            阴影
          </Checkbox>
        </aside>
        <div className="card-designer-workspace">
          <p>
            拖动内容块调整位置，拖动右下角调整大小。此处为结构预览，数据由运行时查询提供。
          </p>
          <div
            className="card-designer-surface"
            style={{
              width: t.width,
              height: t.height,
              background: t.background,
              borderColor: t.border,
              borderRadius: t.radius,
            }}
            onPointerDown={() => setSelected("")}
          >
            {t.blocks.map((n) => (
              <div
                key={n.id}
                className={`designer-block ${n.id === selected ? "selected" : ""}`}
                style={{
                  left: n.x,
                  top: n.y,
                  width: n.w,
                  height: n.h,
                  fontSize: n.fontSize,
                  color: n.color,
                  background: n.background || undefined,
                  borderRadius: n.radius,
                  textAlign: n.align,
                }}
                onPointerDown={(e) => drag(e, n)}
              >
                <span className="designer-block-label">
                  <Grip size={11} />
                  {n.title || CARD_BLOCK_LABELS[n.kind]}
                </span>
                <CardBlockContent
                  block={n}
                  value={() => null}
                  rows={[]}
                  field={() => undefined}
                  preview
                />
                <span
                  className="designer-resize"
                  role="button"
                  aria-label={`调整${n.title}大小`}
                  onPointerDown={(e) => drag(e, n, true)}
                />
              </div>
            ))}
          </div>
        </div>
        <aside className="card-designer-properties">
          {b ? (
            <>
              <div className="section-title">
                <b>{CARD_BLOCK_LABELS[b.kind]}属性</b>
                <span className="row">
                  <IconButton
                    label="复制内容块"
                    onClick={() => {
                      const c = {
                        ...structuredClone(b),
                        id: uid("block"),
                        x: Math.min(t.width - b.w, b.x + 8),
                        y: Math.min(t.height - b.h, b.y + 8),
                      };
                      setT((t) => ({ ...t, blocks: [...t.blocks, c] }));
                      setSelected(c.id);
                    }}
                  >
                    <Copy size={13} />
                  </IconButton>
                  <IconButton
                    label="删除内容块"
                    onClick={() => {
                      setT((t) => ({
                        ...t,
                        blocks: t.blocks.filter((n) => n.id !== b.id),
                      }));
                      setSelected("");
                    }}
                  >
                    <Trash2 size={13} />
                  </IconButton>
                </span>
              </div>
              <Field label="标题">
                <TextInput
                  aria-label="内容块标题"
                  value={b.title}
                  onChange={(e) => patch({ title: e.target.value })}
                />
              </Field>
              {["text", "button", "swatch"].includes(b.kind) && (
                <Field label="文字">
                  <TextInput
                    aria-label="内容块文字"
                    value={b.text}
                    onChange={(e) => patch({ text: e.target.value })}
                  />
                </Field>
              )}
              <div className="designer-geometry">
                {(["x", "y", "w", "h"] as const).map((k) => (
                  <Field
                    key={k}
                    label={{ x: "X", y: "Y", w: "宽", h: "高" }[k]}
                  >
                    <NumberInput
                      value={b[k]}
                      min={k === "x" || k === "y" ? 0 : 20}
                      max={4000}
                      onChange={(n) => n !== null && patch({ [k]: n })}
                    />
                  </Field>
                ))}
              </div>
              <Field label="字号">
                <NumberInput
                  value={b.fontSize}
                  min={8}
                  max={96}
                  onChange={(n) => n && patch({ fontSize: n })}
                />
              </Field>
              <Field label="文字颜色">
                <ColorInput
                  value={b.color}
                  onChange={(color) => color && patch({ color })}
                />
              </Field>
              <Field label="背景颜色">
                <ColorInput
                  value={b.background || undefined}
                  allowNone
                  onChange={(background) =>
                    patch({ background: background ?? "" })
                  }
                />
              </Field>
              <Field label="内容圆角">
                <NumberInput
                  value={b.radius}
                  min={0}
                  max={100}
                  onChange={(n) => patch({ radius: n ?? 0 })}
                />
              </Field>
              <Field label="对齐">
                <Select
                  value={b.align}
                  onChange={(align) => patch({ align })}
                  options={[
                    { value: "left", label: "左" },
                    { value: "center", label: "中" },
                    { value: "right", label: "右" },
                  ]}
                />
              </Field>
              <Checkbox
                checked={b.showLabel}
                onChange={(showLabel) => patch({ showLabel })}
              >
                显示标题
              </Checkbox>
              <hr />
              <b>数据绑定</b>
              {["text", "field"].includes(b.kind) &&
                binding("显示字段", "value")}
              {b.kind === "swatch" && (
                <>
                  {binding("颜色（#RRGGBB）", "color")}
                  {binding("色块标题字段", "title")}
                  {["r", "g", "b"].map((k) => binding(k.toUpperCase(), k))}
                </>
              )}
              {b.kind === "lab" &&
                ["l", "a", "b", "c", "h"].map((k) =>
                  binding(
                    { l: "L*", a: "a*", b: "b*", c: "C*", h: "h°" }[k]!,
                    k,
                  ),
                )}
              {b.kind === "spectrum" && (
                <>
                  {binding("光谱 JSON 数组", "json")}
                  {binding("或：逐行波长", "wavelength")}
                  {binding("逐行反射率", "reflectance")}
                  <Field label="反射率单位">
                    <Select
                      value={b.spectrumUnit ?? ""}
                      onChange={(spectrumUnit) => patch({ spectrumUnit })}
                      options={[
                        { value: "", label: "未知（不绘制）" },
                        { value: "percent", label: "百分比 %R" },
                        { value: "fraction", label: "0–1 比例" },
                      ]}
                    />
                  </Field>
                  <Field label="数值数组起始波长 nm">
                    <NumberInput
                      value={b.spectrumStart ?? null}
                      min={100}
                      max={2500}
                      onChange={(spectrumStart) => patch({ spectrumStart })}
                    />
                  </Field>
                  <Field label="数值数组波长间隔 nm">
                    <NumberInput
                      value={b.spectrumStep ?? null}
                      min={0}
                      max={1000}
                      onChange={(spectrumStep) => patch({ spectrumStep })}
                    />
                  </Field>
                </>
              )}
              {b.kind === "recipe" && (
                <>
                  {binding("配方 JSON 数组", "json")}
                  {binding("或：逐行原料名称", "name")}
                  {binding("用量", "amount")}
                  {binding("单位", "unit")}
                </>
              )}
              <hr />
              <Field label="条件显示">
                <Select
                  value={b.condition?.op ?? ""}
                  onChange={(op) =>
                    patch({
                      condition: op
                        ? {
                            itemId: b.condition?.itemId ?? "",
                            op: op as any,
                            value: b.condition?.value ?? "",
                          }
                        : undefined,
                    })
                  }
                  options={[
                    { value: "", label: "始终显示" },
                    { value: "notEmpty", label: "字段有值" },
                    { value: "eq", label: "字段等于" },
                    { value: "ne", label: "字段不等于" },
                    { value: "gt", label: "字段大于" },
                    { value: "lt", label: "字段小于" },
                  ]}
                />
              </Field>
              {b.condition && (
                <>
                  <Select
                    value={b.condition.itemId}
                    onChange={(itemId) =>
                      patch({ condition: { ...b.condition!, itemId } })
                    }
                    options={itemOptions}
                  />
                  {b.condition.op !== "notEmpty" && (
                    <TextInput
                      aria-label="条件比较值"
                      value={String(b.condition.value ?? "")}
                      onChange={(e) => {
                        const item = items.find(
                            (i) => i.id === b.condition!.itemId,
                          ),
                          col = model.tables
                            .find((t) => t.id === item?.field?.table)
                            ?.columns.find(
                              (c) => c.name === item?.field?.column,
                            );
                        patch({
                          condition: {
                            ...b.condition!,
                            value:
                              col?.dataType === "number" &&
                              e.target.value !== ""
                                ? Number(e.target.value)
                                : e.target.value,
                          },
                        });
                      }}
                    />
                  )}
                </>
              )}
              {b.kind === "button" && (
                <>
                  <hr />
                  <Field label="按钮动作">
                    <Select
                      value={b.action ?? "page"}
                      onChange={(action) => patch({ action })}
                      options={[
                        { value: "page", label: "跳转自定义页面" },
                        { value: "qtx", label: "下载当前确认测量 QTX" },
                      ]}
                    />
                  </Field>
                  {b.action &&
                    b.action !== "page" &&
                    binding("内置样本标识", "sample")}
                  <div hidden={!!b.action && b.action !== "page"}>
                    <Field label="跳转页面">
                      <Select
                        value={b.link?.pageId ?? ""}
                        onChange={(pageId) =>
                          patch({
                            link: { pageId, carry: b.link?.carry ?? [] },
                          })
                        }
                        options={[
                          { value: "", label: "未配置" },
                          ...pages.map((p) => ({ value: p.id, label: p.name })),
                        ]}
                      />
                    </Field>
                    {b.link?.pageId && (
                      <>
                        {b.link.carry.map((c, i) => (
                          <div className="template-carry-row" key={i}>
                            <Select
                              value={c.itemId}
                              onChange={(itemId) =>
                                patch({
                                  link: {
                                    ...b.link!,
                                    carry: b.link!.carry.map((n, j) =>
                                      j === i ? { ...n, itemId } : n,
                                    ),
                                  },
                                })
                              }
                              options={itemOptions}
                            />
                            <Select
                              value={JSON.stringify(c.target)}
                              onChange={(value) =>
                                patch({
                                  link: {
                                    ...b.link!,
                                    carry: b.link!.carry.map((n, j) =>
                                      j === i
                                        ? { ...n, target: JSON.parse(value) }
                                        : n,
                                    ),
                                  },
                                })
                              }
                              options={options.filter((o) => o.value)}
                            />
                            <IconButton
                              label="删除按钮传参"
                              onClick={() =>
                                patch({
                                  link: {
                                    ...b.link!,
                                    carry: b.link!.carry.filter(
                                      (_, j) => j !== i,
                                    ),
                                  },
                                })
                              }
                            >
                              <Trash2 size={12} />
                            </IconButton>
                          </div>
                        ))}
                        <Button
                          size="sm"
                          disabled={!fields.length}
                          onClick={() =>
                            patch({
                              link: {
                                ...b.link!,
                                carry: [
                                  ...b.link!.carry,
                                  {
                                    itemId: items[0]?.id ?? "",
                                    target: fields[0]!.field,
                                  },
                                ],
                              },
                            })
                          }
                        >
                          添加按钮传参
                        </Button>
                      </>
                    )}
                  </div>
                </>
              )}
            </>
          ) : (
            <p className="muted">
              选择一个内容块编辑。内容块上下层次按添加顺序，后添加的在上层。
            </p>
          )}
        </aside>
      </div>
    </Modal>
    {confirmExit && <Modal
      title="放弃未应用的卡片修改？"
      width={420}
      onClose={() => setConfirmExit(false)}
      footer={<>
        <Button autoFocus onClick={() => setConfirmExit(false)}>继续编辑</Button>
        <Button variant="danger" onClick={onClose}>放弃修改</Button>
      </>}
    >
      <p>这些修改还没有应用到看板。继续编辑会保留当前内容。</p>
    </Modal>}
    </>
  );
}
