import type { ModelDoc, ReportDoc } from '../../../shared/types.ts';
import { isButtonAction } from '../../../shared/button-action.ts';
import { removePage, useEditor } from './store.ts';

export function pageDeletionReferences(doc: ReportDoc, model: ModelDoc, targetId: string) {
  return doc.pages.filter(p => p.id !== targetId).flatMap(page => page.visuals.flatMap(button => {
    const a = button.buttonAction;
    if (button.type !== 'actionButton' || !isButtonAction(a) || a.kind !== 'navigate' || a.pageId !== targetId) return [];
    const destinations = new Set<string>();
    for (const m of a.carry) {
      const column = (f: typeof m.source) => model.tables.find(t => t.id === f.table)?.columns.find(c => c.name === f.column && !c.hidden);
      const source = column(m.source), target = column(m.target), key = JSON.stringify(m.target);
      if (!source || !target || source.dataType !== target.dataType || destinations.has(key)) return [];
      destinations.add(key);
    }
    return [{page:page.name, label:a.label.trim() || '配置交互按钮'}];
  }));
}
export function preparePageDeletion(id: string) {
  const s = useEditor.getState(), page = s.doc.pages.find(p => p.id === id);
  if (!s.loaded || s.view !== 'report' || !page || s.doc.pages.length <= 1) return null;
  return {reportId:s.reportId, doc:s.doc, model:s.model, pageId:s.pageId, page, affected:pageDeletionReferences(s.doc,s.model,id)};
}
export type PageDeletionReview = NonNullable<ReturnType<typeof preparePageDeletion>>;
const finished = new WeakSet<PageDeletionReview>();
export function pageDeletionCurrent(review: PageDeletionReview, s = useEditor.getState()) {
  return !finished.has(review) && s.loaded && s.view === 'report' && s.reportId === review.reportId && s.doc === review.doc && s.model === review.model && s.pageId === review.pageId && s.doc.pages.length > 1;
}
export function finishPageDeletion(review: PageDeletionReview, confirmed: boolean) {
  const current = pageDeletionCurrent(review); finished.add(review);
  if (!confirmed || !current) return false;
  removePage(review.page.id); return true;
}
