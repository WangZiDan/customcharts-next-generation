import type { ModelDoc, Visual } from '../../../shared/types.ts';
import { VISUAL_WELLS } from '../../../shared/visuals.ts';

/** Explicit designer command only. Keep the item identity and its dependent configuration. */
export function replaceMissingMeasure(visual: Visual, model: ModelDoc, wellKey: string, itemId: string, replacement: string): boolean {
  const well = VISUAL_WELLS[visual.type]?.find(w => w.key === wellKey);
  const item = visual.wells[wellKey]?.find(i => i.id === itemId);
  if (!well || well.accepts === 'dim' || item?.kind !== 'measure' ||
      model.measures.some(m => m.id === item.measureId) || !model.measures.some(m => m.id === replacement)) return false;
  item.measureId = replacement;
  return true;
}
