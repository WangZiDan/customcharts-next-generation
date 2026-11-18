import { isButtonAction } from '../../../shared/button-action.ts';
import type { Visual } from '../../../shared/types.ts';

/** Visual IDs are local to a page. Never infer a binding from another page or from a label. */
function uniqueIndices(visuals: readonly Visual[]) {
  const ids = new Map<string, number>();
  visuals.forEach((v, index) => ids.set(v.id, ids.has(v.id) ? -1 : index));
  return ids;
}

type Pair = { button: number; target: number };
export function planCopiedButtons(sources: readonly Visual[], origin: readonly Visual[]) {
  const local = uniqueIndices(origin), selected = uniqueIndices(sources);
  const pairs: Pair[] = [];
  let missingFromSelection = false, missingFromOrigin = false;
  sources.forEach((button, index) => {
    const a = button.buttonAction;
    if (button.type !== 'actionButton' || !isButtonAction(a) || (a.kind !== 'exportExcel' && a.kind !== 'reportParameter')) return;
    const ref = a.kind === 'exportExcel' ? a.targetVisualId : a.sourceVisualId;
    if (!ref) return; // An unconfigured action is still unconfigured on its copy.
    const type = a.kind === 'exportExcel' ? 'table' : 'slicer';
    const live = local.get(ref), picked = selected.get(ref), owner = local.get(button.id);
    if (owner === undefined || origin[owner]?.type !== 'actionButton' || selected.get(button.id) !== index ||
        live === undefined || origin[live]?.type !== type) {
      missingFromOrigin = true;
    } else if (picked === undefined || sources[picked]?.type !== type) {
      missingFromSelection = true;
    } else {
      pairs.push({button:index,target:picked});
    }
  });
  return {pairs, missingFromOrigin, missingFromSelection};
}

/** Apply only to independent clones after every new visual ID has been allocated. */
export function remapCopiedButtons(copies: Visual[], pairs: readonly Pair[]) {
  for (const {button, target} of pairs) {
    const action = copies[button]!.buttonAction, id = copies[target]!.id;
    if (action?.kind === 'reportParameter') action.sourceVisualId = id;
    else if (action?.kind === 'exportExcel') action.targetVisualId = id;
  }
}
