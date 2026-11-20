// 右侧「数据」面板：模型里的表和字段。可以勾选、拖到画布或字段井里。
import { matchesFieldKind } from './studio-structure.ts';
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Calculator, Calendar, ChevronDown, ChevronRight, Ellipsis, EyeOff, Hash, Pencil, Plus, Search, Sigma, Table2, ToggleLeft, Trash2, Type, View } from 'lucide-react';
import type { Agg, DataType, MeasureDef, MeasureExpr, ModelColumn, ModelTable, NumberFormat } from '../../../shared/types.ts';
import { AGG_LABELS, aggsFor } from '../../../shared/visuals.ts';
import { missingMeasureFields } from '../../../shared/measure-health.ts';
import { api } from '../api.ts';
import { useAuth } from '../auth.tsx';
import { FieldDictionary } from './FieldDictionary.tsx';
import { clearFieldSamples, FieldHint } from './FieldHint.tsx';
import { Button, Checkbox, Dropdown, Field, IconButton, MenuDivider, MenuItem, Modal, NumberInput, Segmented, Select, TextInput, Toggle, cx } from '../ui.tsx';
import { addField, addVisual, isMeasureLike, removeItem, selectedVisual, setDrag, uid, useEditor, type DragPayload } from './store.ts';

export function TypeIcon({ dataType, measure }: { dataType: DataType; measure?: boolean }) {
  if (measure) return <Sigma size={13} />;
  if (dataType === 'number') return <Hash size={13} />;
  if (dataType === 'date' || dataType === 'datetime') return <Calendar size={13} />;
  if (dataType === 'boolean') return <ToggleLeft size={13} />;
  return <Type size={13} />;
}

const UNIT_OPTIONS = [
  { value: 'auto', label: '自动' },
  { value: 'none', label: '无' },
  { value: 'k', label: '千' },
  { value: 'wan', label: '万' },
  { value: 'm', label: '百万' },
  { value: 'yi', label: '亿' },
] as const;

export function NumFormatEditor({ value, onChange }: { value: NumberFormat | undefined; onChange: (f: NumberFormat | undefined) => void }) {
  const f = value ?? {};
  const set = (patch: NumberFormat) => {
    const next = { ...f, ...patch };
    for (const k of Object.keys(next) as (keyof NumberFormat)[]) if (next[k] === undefined || next[k] === null || next[k] === '') delete next[k];
    onChange(Object.keys(next).length ? next : undefined);
  };
  return (
    <div className="numfmt">
      <div className="prop-row">
        <span>小数位</span>
        <NumberInput value={f.decimals ?? null} onChange={(v) => set({ decimals: v })} min={0} max={8} placeholder="自动" />
      </div>
      <div className="prop-row">
        <span>显示单位</span>
        <Select value={f.unit ?? 'auto'} onChange={(v) => set({ unit: v === 'auto' ? undefined : v })} options={UNIT_OPTIONS} />
      </div>
      <div className="prop-row">
        <span>千分位分隔</span>
        <Toggle checked={f.thousands !== false} onChange={(v) => set({ thousands: v ? undefined : false })} />
      </div>
      <div className="prop-row">
        <span>显示为百分比</span>
        <Toggle checked={!!f.percent} onChange={(v) => set({ percent: v || undefined })} />
      </div>
      <div className="prop-row">
        <span>前缀 / 后缀</span>
        <span className="pair">
          <TextInput value={f.prefix ?? ''} onChange={(e) => set({ prefix: e.target.value })} placeholder="¥" />
          <TextInput value={f.suffix ?? ''} onChange={(e) => set({ suffix: e.target.value })} placeholder="件" />
        </span>
      </div>
    </div>
  );
}

function FieldDialog({ tableId, columnName, onClose }: { tableId: string; columnName: string; onClose: () => void }) {
  const model = useEditor((s) => s.model);
  const change = useEditor((s) => s.change);
  const table = model.tables.find((t) => t.id === tableId);
  const col = table?.columns.find((c) => c.name === columnName);
  if (!table || !col) return null;
  const patch = (fn: (c: ModelColumn) => void) =>
    change((d) => {
      const c = d.model.tables.find((t) => t.id === tableId)?.columns.find((x) => x.name === columnName);
      if (c) fn(c);
    }, `col:${tableId}.${columnName}`);
  const aggs = aggsFor(col.dataType);
  return (
    <Modal title={`字段属性：${col.label || col.name}`} onClose={onClose} width={420} footer={<Button variant="primary" onClick={onClose}>完成</Button>}>
      <Field label="显示名" hint={`数据库里的列名：${col.name}（${col.dbType}）${col.comment ? `；备注：${col.comment}` : ''}`}>
        <TextInput value={col.label ?? ''} placeholder={col.name} onChange={(e) => patch((c) => (c.label = e.target.value || undefined))} autoFocus />
      </Field>
      <Field label="拖到「值」时默认怎么汇总">
        <Select
          value={col.defaultAgg ?? 'auto'}
          onChange={(v) => patch((c) => (c.defaultAgg = v === 'auto' ? undefined : (v as Agg | 'none')))}
          options={[{ value: 'auto', label: '自动' }, ...aggs.map((a) => ({ value: a, label: AGG_LABELS[a] })), { value: 'none', label: '不汇总（当作分组用）' }]}
        />
      </Field>
      <Field label="字段说明" hint="留空使用数据库注释，只存于本工具。">
        <textarea className="input" rows={4} value={col.description ?? ''} placeholder={col.comment || '补充字段含义'} onChange={(e) => patch((c) => (c.description = e.target.value || undefined))} />
      </Field>
      {col.dataType === 'number' && (
        <div className="field">
          <span className="field-label">数字格式</span>
          <NumFormatEditor value={col.format} onChange={(f) => patch((c) => (c.format = f))} />
        </div>
      )}
      <Field label="在字段列表里隐藏" inline>
        <Toggle checked={!!col.hidden} onChange={(v) => patch((c) => (c.hidden = v || undefined))} />
      </Field>
    </Modal>
  );
}

// ------------------------------------------------------------ 度量值
type Operand = { kind: 'agg'; table: string; column: string; agg: Agg } | { kind: 'num'; value: number };

const toExpr = (o: Operand): MeasureExpr => (o.kind === 'num' ? { t: 'num', v: o.value } : { t: 'agg', agg: o.agg, field: { table: o.table, column: o.column } });
const fromExpr = (e: MeasureExpr | undefined, fallback: Operand): Operand => (!e ? fallback : e.t === 'num' ? { kind: 'num', value: e.v } : e.t === 'agg' ? { kind: 'agg', table: e.field.table, column: e.field.column, agg: e.agg } : fallback);

function OperandEditor({ value, onChange, tables, allowNumber }: { value: Operand; onChange: (o: Operand) => void; tables: ModelTable[]; allowNumber?: boolean }) {
  const table = value.kind === 'agg' ? tables.find((t) => t.id === value.table) : undefined;
  const col = table?.columns.find((c) => value.kind === 'agg' && c.name === value.column);
  return (
    <div className="operand">
      {allowNumber && (
        <Segmented
          value={value.kind}
          onChange={(k) => onChange(k === 'num' ? { kind: 'num', value: 100 } : { kind: 'agg', table: tables[0]!.id, column: tables[0]!.columns[0]!.name, agg: 'count' })}
          options={[
            { value: 'agg', label: '字段汇总' },
            { value: 'num', label: '固定数字' },
          ]}
        />
      )}
      {value.kind === 'num' ? (
        <NumberInput value={value.value} onChange={(v) => onChange({ kind: 'num', value: v ?? 0 })} step={0.01} />
      ) : (
        <div className="operand-row">
          <Select
            value={value.table}
            onChange={(t) => {
              const next = tables.find((x) => x.id === t);
              if (!next) return;
              const first = next.columns.find((c) => c.dataType === 'number' && !/(^id$|_id$|Id$)/.test(c.name)) ?? next.columns[0]!;
              onChange({ kind: 'agg', table: t, column: first.name, agg: aggsFor(first.dataType)[0]! });
            }}
            options={[...(table ? [] : [{ value: value.table, label: '（已失效）请选择表' }]), ...tables.map((t) => ({ value: t.id, label: t.label || t.name }))]}
          />
          <Select
            value={value.column}
            onChange={(c) => {
              const next = table?.columns.find((x) => x.name === c);
              if (!next) return;
              const aggs = aggsFor(next.dataType);
              onChange({ ...value, column: c, agg: aggs.includes(value.agg) ? value.agg : aggs[0]! });
            }}
            options={[...(col ? [] : [{ value: value.column, label: '（已失效）请选择字段' }]), ...(table?.columns ?? []).map((c) => ({ value: c.name, label: c.label || c.name }))]}
          />
          <Select value={value.agg} onChange={(a) => onChange({ ...value, agg: a })} options={aggsFor(col?.dataType ?? 'string').map((a) => ({ value: a, label: AGG_LABELS[a] }))} />
        </div>
      )}
      {value.kind === 'agg' && !col && <div className="banner error" role="alert">原字段「{value.column}」已不在模型里，请重新选择表和字段。</div>}
    </div>
  );
}

export function MeasureDialog({ tableId, measure, onClose }: { tableId: string; measure?: MeasureDef; onClose: () => void }) {
  const model = useEditor((s) => s.model);
  const change = useEditor((s) => s.change);
  const tables = model.tables.filter((t) => t.columns.length);
  const home = tables.find((t) => t.id === tableId) ?? tables[0]!;
  // 默认挑一个真正的数值列，而不是编号列
  const numeric = home.columns.find((c) => isMeasureLike(model, home, c)) ?? home.columns.find((c) => c.dataType === 'number') ?? home.columns[0]!;
  const fallback: Operand = { kind: 'agg', table: home.id, column: numeric.name, agg: aggsFor(numeric.dataType)[0]! };
  const e = measure?.expr;
  const [name, setName] = useState(measure?.name ?? '');
  const [op, setOp] = useState<'single' | '+' | '-' | '*' | '/'>(e?.t === 'op' ? e.op : 'single');
  const [a, setA] = useState<Operand>(fromExpr(e?.t === 'op' ? e.a : e, fallback));
  const [b, setB] = useState<Operand>(fromExpr(e?.t === 'op' ? e.b : undefined, fallback));
  const [format, setFormat] = useState<NumberFormat | undefined>(measure?.format);
  const draft: MeasureExpr = op === 'single' ? toExpr(a) : { t: 'op', op, a: toExpr(a), b: toExpr(b) };
  // Never save a measure that still reads a field the model no longer has.
  const lost = missingMeasureFields({ ...model, tables }, { id: '', name: '', table: home.id, expr: draft });

  const save = () => {
    if (lost.length) return;
    const expr = draft;
    change((d) => {
      const existing = d.model.measures.find((m) => m.id === measure?.id);
      if (existing) Object.assign(existing, { name: name.trim(), expr, format });
      else d.model.measures.push({ id: uid('m'), name: name.trim(), table: home.id, expr, format });
    });
    onClose();
  };

  return (
    <Modal
      title={measure ? '编辑度量值' : '新建度量值'}
      onClose={onClose}
      width={560}
      footer={
        <>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" onClick={save} disabled={!name.trim() || lost.length > 0} title={lost.length ? '请先替换已失效的字段' : undefined}>
            保存
          </Button>
        </>
      }
    >
      <Field label="名称">
        <TextInput value={name} onChange={(ev) => setName(ev.target.value)} placeholder="例如：客单价、完成率" autoFocus />
      </Field>
      <Field label="怎么算">
        <Select
          value={op}
          onChange={setOp}
          options={[
            { value: 'single', label: '一个字段的汇总' },
            { value: '/', label: '相除（比率）：A ÷ B' },
            { value: '-', label: '相减：A − B' },
            { value: '+', label: '相加：A + B' },
            { value: '*', label: '相乘：A × B' },
          ]}
        />
      </Field>
      <div className="field">
        <span className="field-label">{op === 'single' ? '字段' : 'A'}</span>
        <OperandEditor value={a} onChange={setA} tables={tables} />
      </div>
      {op !== 'single' && (
        <div className="field">
          <span className="field-label">B</span>
          <OperandEditor value={b} onChange={setB} tables={tables} allowNumber />
        </div>
      )}
      <div className="field">
        <span className="field-label">数字格式</span>
        <NumFormatEditor value={format} onChange={setFormat} />
      </div>
      <div className="banner">度量值在每个分组里分别计算：先各自汇总，再做加减乘除。A 和 B 可以来自不同的表，只要这些表和分组用的表连了线。</div>
    </Modal>
  );
}

// ------------------------------------------------------------ 面板
export function FieldsPane() {
  const canRefreshDatasourceMetadata = useAuth().user?.role === 'editor';
  const model = useEditor((s) => s.model);
  const change = useEditor((s) => s.change);
  const visual = useEditor(selectedVisual);
  const datasourceId = useEditor((s) => s.datasourceId);
  const [dictionary, setDictionary] = useState<string | null>(null);
  const [techOpen, setTechOpen] = useState<Set<string>>(new Set());
  useEffect(() => {
    clearFieldSamples();
    // 公共列按整个数据源统计。受限设计者沿用已授权模型中的技术字段标记。
    if (!canRefreshDatasourceMetadata || !datasourceId) return;
    let cancelled = false;
    api.commonColumns(datasourceId).then(({ names }) => {
      if (cancelled) return;
      const tech = new Set(names);
      const tables = useEditor.getState().model.tables;
      if (tables.some((t) => t.columns.some((c) => !!c.tech !== tech.has(c.name.toLowerCase())))) change((d) => {
        for (const t of d.model.tables) for (const c of t.columns) c.tech = tech.has(c.name.toLowerCase()) || undefined;
      });
    }).catch(() => {});
    return () => { cancelled = true; };
  }, [datasourceId, change, canRefreshDatasourceMetadata]);
  const [q, setQ] = useState('');
  const [fieldKind, setFieldKind] = useState<'all' | 'dimensions' | 'metrics'>('all');
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [showHidden, setShowHidden] = useState(false);
  const [fieldDlg, setFieldDlg] = useState<{ table: string; column: string } | null>(null);
  const [measureDlg, setMeasureDlg] = useState<{ table: string; measure?: MeasureDef } | null>(null);

  const used = useMemo(() => {
    const s = new Set<string>();
    for (const items of Object.values(visual?.wells ?? {})) for (const i of items) s.add(i.kind === 'measure' ? `m:${i.measureId}` : `c:${i.field?.table}.${i.field?.column}`);
    return s;
  }, [visual]);

  const toggle = (payload: DragPayload, key: string, measureLike: boolean) => {
    if (!visual) return void addVisual(measureLike ? 'columnClustered' : 'table', undefined, payload);
    if (used.has(key)) {
      for (const [well, items] of Object.entries(visual.wells))
        for (const i of items) if ((i.kind === 'measure' ? `m:${i.measureId}` : `c:${i.field?.table}.${i.field?.column}`) === key) removeItem(visual.id, well, i.id);
    } else addField(visual.id, payload);
  };

  const needle = q.trim().toLowerCase();
  const match = (...texts: (string | undefined)[]) => !needle || texts.some((t) => t?.toLowerCase().includes(needle));

  return (
    <div className="pane fields-pane">
      <div className="pane-head">
        <span>字段目录</span>
        <IconButton label={showHidden ? '不显示隐藏的字段' : '显示隐藏的字段'} size="sm" active={showHidden} onClick={() => setShowHidden((v) => !v)}>
          <EyeOff size={14} />
        </IconButton>
      </div>
      <div className="pane-search">
        <Search size={13} />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="查找名称、说明或所属表" aria-label="搜索模型字段" />
      </div>
      <div className="studio-field-filter" role="group" aria-label="字段类型">
        {(['all','dimensions','metrics'] as const).map(kind => <button type="button" key={kind} aria-pressed={fieldKind === kind} onClick={() => setFieldKind(kind)}>{kind === 'all' ? '全部' : kind === 'dimensions' ? '非数值字段' : '数值与指标'}</button>)}
      </div>
      <div className="pane-scroll">
        {!model.tables.length && <div className="pane-empty">还没有表。到「模型」视图点「添加表」。</div>}
        {model.tables.map((t) => {
          const cols = t.columns.filter((c) => matchesFieldKind(c.dataType, fieldKind) && (showHidden || !c.hidden) && match(c.name, c.label, c.description, c.comment, t.name, t.label)).sort((a, b) => Number(!!a.tech) - Number(!!b.tech));
          const measures = model.measures.filter((m) => fieldKind !== 'dimensions' && m.table === t.id && match(m.name, t.name, t.label));
          if ((needle || fieldKind !== 'all') && !cols.length && !measures.length) return null;
          const open = !!needle || !closed.has(t.id);
          return (
            <div key={t.id} className="ftable">
              <div
                className="ftable-head"
                onClick={() =>
                  setClosed((s) => {
                    const n = new Set(s);
                    if (n.has(t.id)) n.delete(t.id);
                    else n.add(t.id);
                    return n;
                  })
                }
              >
                {open ? <ChevronDown size={14} /> : <ChevronRight size={14} />}
                {t.kind === 'view' ? <View size={14} /> : <Table2 size={14} />}
                <span className="ellipsis grow" title={`${t.schema}.${t.name}`}>
                  {t.label || t.name}
                  {t.label && <small className="raw-name">{t.name}</small>}
                </span>
                <span className="row-menu" onClick={(e) => e.stopPropagation()}>
                  <Dropdown
                    align="right"
                    trigger={({ onClick }) => (
                      <IconButton label="更多" size="sm" onClick={onClick}>
                        <Ellipsis size={14} />
                      </IconButton>
                    )}
                  >
                    {(close) => (
                      <div className="menu">
                        <MenuItem icon={<Pencil size={14} />} onClick={() => { close(); setDictionary(t.id); }}>字段整理</MenuItem>
                        <MenuItem
                          icon={<Plus size={14} />}
                          onClick={() => {
                            close();
                            setMeasureDlg({ table: t.id });
                          }}
                        >
                          新建度量值
                        </MenuItem>
                      </div>
                    )}
                  </Dropdown>
                </span>
              </div>
              {open && (
                <div className="ftable-body">
                  {measures.map((m) => {
                    const key = `m:${m.id}`;
                    const payload: DragPayload = { kind: 'measure', measureId: m.id };
                    return (
                      <div
                        key={m.id}
                        className={cx('frow', used.has(key) && 'used')}
                        draggable
                        onDragStart={(e) => {
                          setDrag(payload);
                          e.dataTransfer.effectAllowed = 'copy';
                          e.dataTransfer.setData('text/plain', m.name);
                        }}
                        onDragEnd={() => setDrag(null)}
                      >
                        <Checkbox checked={used.has(key)} onChange={() => toggle(payload, key, true)} />
                        <span className="ficon measure">
                          <Calculator size={13} />
                        </span>
                        <span className="ellipsis grow" title={m.name}>
                          {m.name}
                        </span>
                        <span className="row-menu">
                          <Dropdown
                            align="right"
                            trigger={({ onClick }) => (
                              <IconButton label="更多" size="sm" onClick={onClick}>
                                <Ellipsis size={14} />
                              </IconButton>
                            )}
                          >
                            {(close) => (
                              <div className="menu">
                                <MenuItem
                                  icon={<Pencil size={14} />}
                                  onClick={() => {
                                    close();
                                    setMeasureDlg({ table: t.id, measure: m });
                                  }}
                                >
                                  编辑
                                </MenuItem>
                                <MenuDivider />
                                <MenuItem
                                  danger
                                  icon={<Trash2 size={14} />}
                                  onClick={() => {
                                    close();
                                    change((d) => {
                                      d.model.measures = d.model.measures.filter((x) => x.id !== m.id);
                                      for (const p of d.doc.pages) for (const v of p.visuals) for (const k of Object.keys(v.wells)) v.wells[k] = v.wells[k]!.filter((i) => i.measureId !== m.id);
                                    });
                                  }}
                                >
                                  删除
                                </MenuItem>
                              </div>
                            )}
                          </Dropdown>
                        </span>
                      </div>
                    );
                  })}
                  {cols.map((c, ci) => {
                    const key = `c:${t.id}.${c.name}`;
                    const measureLike = isMeasureLike(model, t, c);
                    const payload: DragPayload = { kind: 'column', table: t.id, column: c.name };
                    return (<Fragment key={c.name}>
                      {c.tech && !cols[ci - 1]?.tech && <button type="button" className="tech-group" onClick={() => setTechOpen((s) => { const n = new Set(s); if (n.has(t.id)) n.delete(t.id); else n.add(t.id); return n; })}>
                        {needle || techOpen.has(t.id) ? <ChevronDown size={12} /> : <ChevronRight size={12} />}技术字段 <small>{cols.filter((x) => x.tech).length}</small>
                      </button>}
                      {(!c.tech || !!needle || techOpen.has(t.id)) && <FieldHint table={t} column={c}>
                      <div
                        key={c.name}
                        className={cx('frow', used.has(key) && 'used', c.hidden && 'hidden-col')}
                        draggable
                        onDragStart={(e) => {
                          setDrag(payload);
                          e.dataTransfer.effectAllowed = 'copy';
                          e.dataTransfer.setData('text/plain', c.name);
                        }}
                        onDragEnd={() => setDrag(null)}
                      >
                        <Checkbox checked={used.has(key)} onChange={() => toggle(payload, key, measureLike)} />
                        <span className={cx('ficon', measureLike && 'measure')}>
                          <TypeIcon dataType={c.dataType} measure={measureLike} />
                        </span>
                        <span className="ellipsis grow">{c.label || c.name}{c.label && <small className="raw-name">{c.name}</small>}</span>
                        <span className="row-menu">
                          <IconButton label="字段属性" size="sm" onClick={() => setFieldDlg({ table: t.id, column: c.name })}>
                            <Ellipsis size={14} />
                          </IconButton>
                        </span>
                      </div>
                      </FieldHint>}
                    </Fragment>);
                  })}
                </div>
              )}
            </div>
          );
        })}
      </div>
      {fieldDlg && <FieldDialog tableId={fieldDlg.table} columnName={fieldDlg.column} onClose={() => setFieldDlg(null)} />}
      {measureDlg && <MeasureDialog tableId={measureDlg.table} measure={measureDlg.measure} onClose={() => setMeasureDlg(null)} />}
      {dictionary && model.tables.find((t) => t.id === dictionary) && <FieldDictionary table={model.tables.find((t) => t.id === dictionary)!} onClose={() => setDictionary(null)} />}
    </div>
  );
}
