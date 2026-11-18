import type { Page } from '../../../shared/types.ts';
import { VISUAL_LABELS } from '../../../shared/visuals.ts';
import { affectedPageButtons } from './chart-conversion.ts';
import { expandGroups } from './visual-groups.ts';

export interface VisualDeletionPlan {
  ids: string[];
  affected: {buttonId: string; label: string; sourceTitle: string; kind: 'reportParameter' | 'exportExcel'}[];
}

/** Only buttons that will remain on this authorized page can lose a local target. */
export function planVisualDeletion(page: Page, picked: string[]): VisualDeletionPlan {
  const ids = expandGroups(page, picked), dead = new Set(ids);
  const survivingButtons = page.visuals.filter(v => !dead.has(v.id) && v.type === 'actionButton');
  const affected = page.visuals.filter(v => dead.has(v.id)).flatMap(source =>
    affectedPageButtons(source, null, survivingButtons).map(button => ({
      buttonId: button.id, label: button.label, kind: button.kind,
      sourceTitle: source.format?.title?.text?.trim() || VISUAL_LABELS[source.type],
    })));
  return {ids, affected};
}
