/** User-only state reset. Empty local slicer overrides restore the authored defaults. */
export function resetTemporaryPage(mode: 'draft' | 'published', editable: boolean, effects: { slicers: () => void; selections: () => void; drills: () => void; reader: () => void }) {
  if (mode !== 'published' || editable) return false;
  effects.slicers(); effects.selections(); effects.drills(); effects.reader();
  return true;
}
