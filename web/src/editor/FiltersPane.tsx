// 「筛选器」面板：给当前视觉对象、当前页、所有页面加筛选条件。
import { useEffect, useState } from 'react';
import { ChevronDown, ChevronRight, ListFilter, PanelRightClose, Search, X } from 'lucide-react';
import type { Cell, DateGrain, FilterDef, FilterOp, Visual } from '../../../shared/types.ts';
import { GRAIN_LABELS, isDateType } from '../../../shared/visuals.ts';
import { api } from '../api.ts';
import { Checkbox, CommitInput, IconButton, Segmented, Select, Spinner, Toggle, cx } from '../ui.tsx';
import { OP_LABELS, filterValueText } from '../visuals/describe.ts';
import { dimText } from '../visuals/format.ts';
import { columnOf, currentPage, filtersOf, getDrag, selectedVisual, setDrag, uid, useEditor, type FilterScope } from './store.ts';

const TEXT_OPS: FilterOp[] = ['contains', 'notContains', 'startsWith', 'eq', 'ne', 'isNull', 'notNull'];
const NUM_OPS: FilterOp[] = ['eq', 'ne', 'gt', 'gte', 'lt', 'lte', 'between', 'isNull', 'notNull'];
const isBasic = (op: FilterOp) => op === 'in' || op === 'notIn';

function mutate(scope: FilterScope, fn: (list: FilterDef[]) => void, coalesce?: string) {
  const s = useEditor.getState();
  s.change((d) => {
    const list = filtersOf(d, scope, s.pageId || d.doc.pages[0]!.id, s.selectedId);
    if (list) fn(list);
  }, coalesce);
}

/** 取某个字段有哪些值，用来在筛选卡片里勾选 */
function useDistinct(filter: FilterDef, search: string, enabled: boolean) {
  const [state, setState] = useState<{ values: Cell[]; loading: boolean; truncated: boolean; error?: string }>({ values: [], loading: false, truncated: false });
  const key = `${filter.field.table}.${filter.field.column}.${filter.grain ?? ''}.${search}`;
  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setState((s) => ({ ...s, loading: true }));
    const t = setTimeout(() => {
      const s = useEditor.getState();
      const visual: Visual = {
        id: '_filter',
        type: 'slicer',
        x: 0,
        y: 0,
        w: 0,
        h: 0,
        z: 0,
        wells: { axis: [{ id: 'f', kind: 'column', field: filter.field, grain: filter.grain }] },
        filters: [],
        format: {},
      };
      api
        .query({ reportId: s.reportId, mode: 'draft', pageId: s.pageId, visualId: '_filter', model: s.model, visual, pageFilters: [], reportFilters: [], extra: [], search: search || undefined })
        .then(
          (d) => !cancelled && setState({ values: d.main.rows.map((r) => r[0] ?? null), loading: false, truncated: d.main.truncated }),
          (e) => !cancelled && setState({ values: [], loading: false, truncated: false, error: e.message }),
        );
    }, 250);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, enabled]);
  return state;
}

const summary = filterValueText;

function FilterCard({ scope, filter }: { scope: FilterScope; filter: FilterDef }) {
  const model = useEditor((s) => s.model);
  const [open, setOpen] = useState(true);
  const [search, setSearch] = useState('');
  const hit = columnOf(model, filter.field);
  const basic = isBasic(filter.op);
  const distinct = useDistinct(filter, search, open && basic && !!hit);
  if (!hit) {
    return (
      <div className="filter-card missing">
        <div className="filter-head">
          <span className="grow">字段已不在模型里</span>
          <IconButton label="移除" size="sm" onClick={() => mutate(scope, (l) => void l.splice(l.findIndex((x) => x.id === filter.id), 1))}>
            <X size={13} />
          </IconButton>
        </div>
      </div>
    );
  }
  const { table, column } = hit;
  const isDate = isDateType(column.dataType);
  const isNumber = column.dataType === 'number';
  const patch = (fn: (f: FilterDef) => void, coalesce?: string) =>
    mutate(
      scope,
      (l) => {
        const f = l.find((x) => x.id === filter.id);
        if (f) fn(f);
      },
      coalesce,
    );
  const picked = new Set(filter.values.map((v) => JSON.stringify(v)));
  const ops = isNumber || isDate ? NUM_OPS : TEXT_OPS;
  const inputType = isDate ? 'date' : isNumber ? 'number' : 'text';
  // 给日期框一个上限，年份就只收 4 位数字，连着敲 20250401 不会变成六位数的年份
  const dateMax = isDate ? '9999-12-31' : undefined;
  const parse = (s: string): Cell => (s === '' ? null : isNumber ? Number(s) : s);

  return (
    <div className="filter-card">
      <div className="filter-head" onClick={() => setOpen((v) => !v)}>
        {open ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
        <span className="grow">
          <span className="filter-name ellipsis">{column.label || column.name}</span>
          <span className="filter-sum ellipsis">{summary(filter)}</span>
        </span>
        <IconButton
          label="移除"
          size="sm"
          onClick={(e) => {
            e.stopPropagation();
            mutate(scope, (l) => void l.splice(l.findIndex((x) => x.id === filter.id), 1));
          }}
        >
          <X size={13} />
        </IconButton>
      </div>
      {open && (
        <div className="filter-body">
          <div className="filter-from ellipsis">来自 {table.label || table.name}</div>
          <Segmented
            value={basic ? 'basic' : 'adv'}
            onChange={(m) =>
              patch((f) => {
                f.values = [];
                if (m === 'basic') {
                  f.op = 'in';
                  f.grain = isDate ? 'month' : undefined;
                } else {
                  f.op = ops[0]!;
                  f.grain = isDate ? 'raw' : undefined;
                }
              })
            }
            options={[
              { value: 'basic', label: '勾选值' },
              { value: 'adv', label: '按条件' },
            ]}
          />
          {basic ? (
            <>
              {isDate && (
                <Select
                  value={filter.grain ?? 'raw'}
                  onChange={(g) =>
                    patch((f) => {
                      f.grain = g as DateGrain | 'raw';
                      f.values = [];
                    })
                  }
                  options={(['year', 'quarter', 'month', 'day', 'raw'] as const).map((g) => ({ value: g, label: `按${GRAIN_LABELS[g]}` }))}
                />
              )}
              <div className="pane-search small">
                <Search size={12} />
                <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="搜索" />
                {distinct.loading && <Spinner size={12} />}
              </div>
              <div className="filter-values">
                {distinct.error && <div className="fmt-note">{distinct.error}</div>}
                {distinct.values.map((v) => {
                  const k = JSON.stringify(v);
                  return (
                    <Checkbox
                      key={k}
                      checked={picked.has(k)}
                      onChange={(on) =>
                        patch((f) => {
                          f.values = on ? [...f.values, v] : f.values.filter((x) => JSON.stringify(x) !== k);
                        })
                      }
                    >
                      {dimText(v)}
                    </Checkbox>
                  );
                })}
                {!distinct.loading && !distinct.values.length && !distinct.error && <div className="fmt-note">没有值</div>}
                {distinct.truncated && <div className="fmt-note">值太多，只列出一部分，可用搜索查找</div>}
              </div>
              <div className="prop-row">
                <span>排除勾选的值</span>
                <Toggle checked={filter.op === 'notIn'} onChange={(on) => patch((f) => (f.op = on ? 'notIn' : 'in'))} />
              </div>
            </>
          ) : (
            <>
              <Select
                value={filter.op}
                onChange={(op) =>
                  patch((f) => {
                    f.op = op;
                    if (op === 'isNull' || op === 'notNull') f.values = [];
                    else if (op === 'between') f.values = [f.values[0] ?? null, f.values[1] ?? null];
                    else f.values = f.values.slice(0, 1);
                  })
                }
                options={ops.map((o) => ({ value: o, label: OP_LABELS[o]! }))}
              />
              {filter.op !== 'isNull' && filter.op !== 'notNull' && (
                <div className="filter-inputs">
                  <CommitInput type={inputType} max={dateMax} value={filter.values[0] === null || filter.values[0] === undefined ? '' : String(filter.values[0])} onCommit={(v) => patch((f) => (f.values[0] = parse(v)))} placeholder="值" />
                  {filter.op === 'between' && (
                    <>
                      <span className="muted">至</span>
                      <CommitInput type={inputType} max={dateMax} value={filter.values[1] === null || filter.values[1] === undefined ? '' : String(filter.values[1])} onCommit={(v) => patch((f) => (f.values[1] = parse(v)))} placeholder="值" />
                    </>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}

function FilterSection({ scope, title }: { scope: FilterScope; title: string }) {
  const filters = useEditor((s) => filtersOf(s, scope, s.pageId, s.selectedId)) ?? [];
  const [over, setOver] = useState(false);
  const accept = () => getDrag()?.kind === 'column';
  return (
    <div className="filter-section">
      <div className="filter-title">{title}</div>
      {filters.map((f) => (
        <FilterCard key={f.id} scope={scope} filter={f} />
      ))}
      <div
        className={cx('filter-drop', over && 'over')}
        onDragEnter={(e) => accept() && e.preventDefault()}
        onDragOver={(e) => {
          if (!accept()) return;
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          setOver(true);
        }}
        onDragLeave={() => setOver(false)}
        onDrop={(e) => {
          const p = getDrag();
          setOver(false);
          if (p?.kind !== 'column') return;
          e.preventDefault();
          const col = columnOf(useEditor.getState().model, p)?.column;
          mutate(scope, (l) => void l.push({ id: uid('f'), field: { table: p.table, column: p.column }, grain: col && isDateType(col.dataType) ? 'month' : undefined, op: 'in', values: [] }));
          setDrag(null);
        }}
      >
        把字段拖到这里
      </div>
    </div>
  );
}

export function FiltersPane() {
  const show = useEditor((s) => s.showFilters);
  const set = useEditor((s) => s.set);
  const visual = useEditor(selectedVisual);
  const page = useEditor(currentPage);
  const count = useEditor((s) => (currentPage(s)?.filters.length ?? 0) + s.doc.filters.length + (selectedVisual(s)?.filters.length ?? 0));

  if (!show) {
    return (
      <button type="button" className="pane-collapsed" onClick={() => set({ showFilters: true })} title="展开筛选器">
        <ListFilter size={15} />
        <span>筛选器</span>
        {count > 0 && <b>{count}</b>}
      </button>
    );
  }
  return (
    <div className="pane filters-pane">
      <div className="pane-head">
        <span>筛选器</span>
        <IconButton label="收起" size="sm" onClick={() => set({ showFilters: false })}>
          <PanelRightClose size={14} />
        </IconButton>
      </div>
      <div className="pane-scroll">
        {visual && visual.type !== 'text' && <FilterSection scope="visual" title="此视觉对象上的筛选" />}
        {page && <FilterSection scope="page" title="此页上的筛选" />}
        <FilterSection scope="report" title="所有页面上的筛选" />
      </div>
    </div>
  );
}
