import type { Visual, VisualType, WellItem } from '../../../shared/types.ts';
import { isDimItem, VISUAL_WELLS } from '../../../shared/visuals.ts';

export interface ChartConversion {
  target: VisualType;
  wells: Visual['wells'];
  dropped: {wellKey: string; item: WellItem}[];
  clearSort: boolean;
  clearTopN: boolean;
}

/** Preview and commit the same allocation. Merely planning must not edit the selected visual. */
export function planChartConversion(v: Visual, target: VisualType): ChartConversion {
  const plan: ChartConversion = {target, wells: v.wells, dropped: [], clearSort: false, clearTopN: false};
  if (v.type === target) return plan;
  const sourceDefs = VISUAL_WELLS[v.type], targetDefs = VISUAL_WELLS[target];
  const sameKeys = sourceDefs.every(old => !v.wells[old.key]?.length || targetDefs.some(next =>
    next.key === old.key && next.accepts === old.accepts && (!next.max || v.wells[old.key].length <= next.max)));
  if (!sameKeys) {
    const next: Visual['wells'] = {};
    // Keep the existing order: dimension bindings first, then measures, in source well order.
    const inputs = sourceDefs.flatMap(well => (v.wells[well.key] ?? []).map(item => ({
      wellKey: well.key, item, kind: isDimItem(item, well) ? 'dim' as const : 'measure' as const,
    })));
    for (const kind of ['dim', 'measure'] as const) {
      for (const input of inputs.filter(i => i.kind === kind)) {
        const slot = targetDefs.find(w => (w.accepts === kind || w.accepts === 'any') &&
          (!w.max || (next[w.key]?.length ?? 0) < w.max));
        if (!slot) {
          plan.dropped.push({wellKey: input.wellKey, item: input.item});
          continue;
        }
        const copy = {...input.item};
        if (kind === 'dim') copy.agg = slot.accepts === 'any' ? 'none' : undefined;
        (next[slot.key] ??= []).push(copy);
      }
    }
    // A historic/unrecognized well is also discarded when bindings are reallocated.
    for (const [wellKey, items] of Object.entries(v.wells))
      if (!sourceDefs.some(w => w.key === wellKey))
        for (const item of items) plan.dropped.push({wellKey, item});
    plan.wells = next;
  }
  const kept = new Set(Object.values(plan.wells).flat().map(i => i.id));
  plan.clearSort = !!v.sort && !kept.has(v.sort.itemId);
  plan.clearTopN = !!v.topN && !kept.has(v.topN.itemId);
  return plan;
}

export const needsConversionReview = (plan: ChartConversion) =>
  plan.dropped.length > 0 || plan.clearSort || plan.clearTopN;
