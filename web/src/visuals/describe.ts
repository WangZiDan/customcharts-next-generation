// 把字段、筛选条件、度量值翻译成给人看的一句话：筛选提示、「这个图是怎么算的」都用它。
import type { Cell, DateGrain, FieldRef, FilterDef, FilterOp, MeasureExpr, ModelDoc, Visual } from '../../../shared/types.ts';
import { meaningText } from '../../../shared/naming.ts';
import { AGG_LABELS, GRAIN_LABELS, VISUAL_WELLS, aggsFor, defaultAgg, isDimItem } from '../../../shared/visuals.ts';
import { dimText } from './format.ts';

export const OP_LABELS: Partial<Record<FilterOp, string>> = {
  eq: '等于',
  ne: '不等于',
  gt: '大于',
  gte: '大于或等于',
  lt: '小于',
  lte: '小于或等于',
  between: '介于',
  contains: '包含',
  notContains: '不包含',
  startsWith: '开头是',
  isNull: '为空',
  notNull: '不为空',
};

export function columnOfRef(model: ModelDoc, f: FieldRef | undefined) {
  const table = model.tables.find((t) => t.id === f?.table);
  const column = table?.columns.find((c) => c.name === f?.column);
  return table && column ? { table, column } : null;
}

/** 字段的显示名，按年、月这类分组时带上粒度 */
export function fieldLabel(model: ModelDoc, f: FieldRef, grain?: DateGrain | 'raw'): string {
  const hit = columnOfRef(model, f);
  const base = hit ? hit.column.label || hit.column.name : f.column;
  return grain && grain !== 'raw' ? `${base}（${GRAIN_LABELS[grain]}）` : base;
}

/** 字段给人看的说明：自己写的优先，其次是数据库注释里的含义部分 */
export function fieldDescription(model: ModelDoc, f: FieldRef): string {
  const hit = columnOfRef(model, f);
  return hit ? hit.column.description || meaningText(hit.column.comment) : '';
}

const list = (vals: Cell[]) => {
  const head = vals.slice(0, 3).map((v) => (v === null ? '（空白）' : dimText(v))).join('、');
  return vals.length > 3 ? `${head} 等 ${vals.length} 项` : head;
};

/** 筛选条件的值部分：「是 家具、服装」「大于 3」「2025-01-01 至 2025-03-31」 */
export function filterValueText(f: FilterDef): string {
  if (f.op === 'in') return f.values.length ? `是 ${list(f.values)}` : '全部';
  if (f.op === 'notIn') return f.values.length ? `不是 ${list(f.values)}` : '全部';
  if (f.op === 'isNull' || f.op === 'notNull') return OP_LABELS[f.op]!;
  if (f.op === 'between') return f.values.some((v) => v !== null && v !== '') ? `${f.values[0] ?? '…'} 至 ${f.values[1] ?? '…'}` : '全部';
  return f.values.length && f.values[0] !== '' && f.values[0] !== null ? `${OP_LABELS[f.op]} ${dimText(f.values[0]!)}` : '全部';
}

/** 一整条筛选条件：「品类 是 家具」 */
export function filterText(model: ModelDoc, f: FilterDef): string {
  return `${fieldLabel(model, f.field, f.grain)} ${filterValueText(f)}`;
}

/** 这个筛选条件有没有实际在筛（「全部」的不算） */
export function filterActive(f: FilterDef): boolean {
  if (f.op === 'in' || f.op === 'notIn') return f.values.length > 0;
  if (f.op === 'isNull' || f.op === 'notNull') return true;
  return f.values.some((v) => v !== null && v !== '');
}

function exprText(model: ModelDoc, e: MeasureExpr): string {
  if (e.t === 'num') return String(e.v);
  if (e.t === 'agg') return `「${fieldLabel(model, e.field)}」的${AGG_LABELS[e.agg]}`;
  const sym = { '+': '＋', '-': '−', '*': '×', '/': '÷' }[e.op];
  const side = (x: MeasureExpr) => (x.t === 'op' ? `（${exprText(model, x)}）` : exprText(model, x));
  return `${side(e.a)} ${sym} ${side(e.b)}`;
}

export interface UsedField {
  label: string;
  /** 说明或算法 */
  text: string;
}

/** 一个视觉对象用到了哪些字段、各自是什么意思：「这个图是怎么算的」 */
export function usedFields(model: ModelDoc, visual: Pick<Visual, 'type' | 'wells'>): UsedField[] {
  const out: UsedField[] = [];
  const seen = new Set<string>();
  for (const well of VISUAL_WELLS[visual.type] ?? []) {
    for (const item of visual.wells?.[well.key] ?? []) {
      if (item.kind === 'measure') {
        const m = model.measures.find((x) => x.id === item.measureId);
        if (!m || seen.has(`m:${m.id}`)) continue;
        seen.add(`m:${m.id}`);
        out.push({ label: item.label || m.name, text: `= ${exprText(model, m.expr)}` });
        continue;
      }
      const hit = columnOfRef(model, item.field);
      if (!hit || !item.field) continue;
      const key = `c:${item.field.table}.${item.field.column}:${item.agg ?? ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const name = item.label || hit.column.label || hit.column.name;
      const desc = fieldDescription(model, item.field);
      let how = '';
      if (!isDimItem(item, well)) {
        const allowed = aggsFor(hit.column.dataType);
        const agg = item.agg && item.agg !== 'none' && allowed.includes(item.agg) ? item.agg : defaultAgg(hit.column);
        how = `按${AGG_LABELS[agg]}汇总`;
      }
      out.push({ label: name, text: [desc, how].filter(Boolean).join('；') || '（没有说明）' });
    }
  }
  return out;
}
