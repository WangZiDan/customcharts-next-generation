import type { ButtonAction, Cell, FieldRef, FilterDef, ModelDoc } from './types.ts';
const fieldRef = (value: unknown): value is FieldRef => !!value && typeof value === 'object' && typeof (value as FieldRef).table === 'string' && typeof (value as FieldRef).column === 'string' && !!(value as FieldRef).table && !!(value as FieldRef).column;
export function isButtonAction(value: unknown): value is ButtonAction {
  if (!value || typeof value !== 'object') return false;
  const a = value as ButtonAction;
  const appearance = typeof a.label === 'string' && a.label.length <= 120 &&
    (a.icon === undefined || a.icon === 'none' || a.icon === 'arrow') &&
    (a.background === undefined || typeof a.background === 'string') && (a.color === undefined || typeof a.color === 'string') &&
    (a.fontSize === undefined || typeof a.fontSize === 'number' && Number.isFinite(a.fontSize));
  if (!appearance) return false;
  if (a.kind === 'applyPageFilter') return Array.isArray(a.carry) && a.carry.length <= 1 && a.carry.every(m=>!!m && typeof m==='object' && fieldRef(m.source) && fieldRef(m.target)) && Object.keys(a).every(key=>['kind','carry','label','icon','background','color','fontSize'].includes(key));
  if (a.kind === 'refreshPageData') return Object.keys(a).every(key => ['kind','label','icon','background','color','fontSize'].includes(key));
  if (a.kind === 'resetPageFilters') return Object.keys(a).every(key => ['kind','label','icon','background','color','fontSize'].includes(key));
  if (a.kind === 'reportParameter') return [a.reportId,a.pageId,a.sourceVisualId].every(id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{0,200}$/.test(id)) && Object.keys(a).every(key=>['kind','reportId','pageId','sourceVisualId','label','icon','background','color','fontSize'].includes(key));
  if (a.kind === 'reportLink') return typeof a.reportId === 'string' && /^(?:[a-zA-Z0-9_-]{1,200})?$/.test(a.reportId) && Object.keys(a).every(key => ['kind','reportId','label','icon','background','color','fontSize'].includes(key));
  if (a.kind === 'externalLink') return typeof a.url === 'string' && a.url.length <= 2048 && Object.keys(a).every(key => ['kind','url','label','icon','background','color','fontSize'].includes(key));
  if (a.kind === 'exportPdf') return !['carry','pageId','targetVisualId','body','title','url'].some(key => key in a);
  if (a.kind === 'exportExcel') return typeof a.targetVisualId === 'string' && a.targetVisualId.length <= 200 && !('carry' in a) && !('pageId' in a) && !('body' in a) && !('title' in a);
  if (a.kind === 'dialog') return typeof a.title === 'string' && a.title.length <= 120 &&
    typeof a.body === 'string' && a.body.length <= 6000 && !('carry' in a) && !('pageId' in a);
  return a.kind === 'navigate' && typeof a.pageId === 'string' &&
    Array.isArray(a.carry) && a.carry.length <= 8 && a.carry.every(m => !!m && typeof m === 'object' && fieldRef(m.source) && fieldRef(m.target));
}
const same = (a: FieldRef, b: FieldRef) => a.table === b.table && a.column === b.column;
const valid = (type: string, value: Cell) => type === 'number' ? typeof value === 'number' && Number.isFinite(value)
  : type === 'boolean' ? typeof value === 'boolean'
  : type === 'string' ? typeof value === 'string'
  : (type === 'date' || type === 'datetime') && typeof value === 'string' && /^\d{4}-\d{2}-\d{2}(?:T| |$)/.test(value) && Number.isFinite(Date.parse(value));
export type ButtonResolution = { ok: true; pageId: string; filters: FilterDef[] } | { ok: false; error: string };
/** Carry only one explicit, ungrained equality value per source. Missing or conflicting
 * context must not degrade into unfiltered navigation. This is not an ACL authority;
 * scoped publication and the target query still enforce server permissions. */
export function resolveButtonAction(action: ButtonAction | undefined, model: ModelDoc, pageIds: string[], context: FilterDef[]): ButtonResolution {
  const fail = (error: string): ButtonResolution => ({ ok: false, error });
  if (!isButtonAction(action) || action.kind !== 'navigate' || !pageIds.includes(action.pageId)) return fail('请配置可访问的目标页面。');
  if (!Array.isArray(action.carry) || action.carry.length > 8) return fail('参数配置无效。');
  const filters: FilterDef[] = [];
  for (const [index, mapping] of action.carry.entries()) {
    const column = (field: FieldRef) => model.tables.find(t => t.id === field?.table)?.columns.find(c => c.name === field?.column);
    const source = column(mapping.source), target = column(mapping.target);
    if (!source || !target || source.dataType !== target.dataType || filters.some(f => same(f.field, mapping.target))) return fail('参数字段不可用、类型不一致或目标重复。');
    const hits = context.filter(f => f && fieldRef(f.field) && same(f.field, mapping.source));
    if (!hits.length || hits.some(f => !['eq', 'in'].includes(f.op) || (f.grain && f.grain !== 'raw') || !Array.isArray(f.values) || f.values.length !== 1)) return fail('请先为参数字段选择唯一值。');
    const value = hits[0]!.values[0]!;
    if (!valid(source.dataType, value) || hits.some(f => f.values[0] !== value)) return fail('参数值为空、类型错误或存在冲突。');
    filters.push({ id: 'button_' + index, field: { ...mapping.target }, op: 'eq', values: [value] });
  }
  return { ok: true, pageId: action.pageId, filters };
}
