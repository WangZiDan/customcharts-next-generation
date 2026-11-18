import type { FieldRef, ModelDoc, Page } from '../../../shared/types.ts';
import { parameterColumn } from '../../../shared/report-parameter.ts';
import { currentPage, useEditor } from './store.ts';

export interface PageParameterReview {
  reportId: string;
  page: Page;
  model: ModelDoc;
  next: FieldRef | undefined;
  requiresReview: boolean;
}
const finished = new WeakSet<PageParameterReview>();
const same = (a: FieldRef | undefined, b: FieldRef | undefined) =>
  a?.table === b?.table && a?.column === b?.column;
function allowed(model: ModelDoc, field: FieldRef | undefined) {
  if (!field) return true;
  const column = parameterColumn(model, field);
  return !!column && !column.hidden && ['number', 'string'].includes(column.dataType);
}
/** Labels come only from this editor's authorized model, never from upstream reports. */
export function pageParameterLabel(model: ModelDoc, field: FieldRef | undefined): string {
  if (!field) return '不受理参数';
  const table = model.tables.find(t => t.id === field.table);
  const column = table?.columns.find(c => c.name === field.column);
  if (!table || !column || column.hidden) return '原受理字段（当前不可用）';
  return `${table.label || table.name} / ${column.label || column.name}`;
}
export function preparePageParameterChange(next: FieldRef | undefined): PageParameterReview | null {
  const s = useEditor.getState(), page = currentPage(s);
  if (s.view !== 'report' || s.selectedIds.length || s.selectedLinkId || !page ||
      same(page.acceptParameter, next) || !allowed(s.model, next)) return null;
  return {reportId:s.reportId, page, model:s.model, next:next ? {...next} : undefined, requiresReview:!!page.acceptParameter};
}
export function pageParameterReviewCurrent(review: PageParameterReview, s = useEditor.getState()): boolean {
  return !finished.has(review) && s.view === 'report' && s.reportId === review.reportId && s.pageId === review.page.id &&
    currentPage(s) === review.page && s.model === review.model && !s.selectedIds.length && !s.selectedLinkId && allowed(s.model, review.next);
}
export function finishPageParameterChange(review: PageParameterReview, apply: boolean): boolean {
  const current = pageParameterReviewCurrent(review);
  finished.add(review);
  if (!apply || !current) return false;
  // No coalescing: this deliberate receiver-contract edit is one independent Undo step.
  useEditor.getState().change(d => {
    const page = d.doc.pages.find(p => p.id === review.page.id)!;
    page.acceptParameter = review.next ? {...review.next} : undefined;
  });
  return true;
}
