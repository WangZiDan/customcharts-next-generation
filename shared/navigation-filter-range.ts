import type { FilterDef, NavigationFilterRange } from './types.ts';

/** The existing published query prepends these filters to its per-visual extras.
 * Record provenance while the three sources are still separate, not from IDs. */
export function composeViewerFilters(saved: FilterDef[], carried: FilterDef[], ordinary: FilterDef[]) {
  return {
    filters: [...saved, ...carried, ...ordinary],
    range: carried.length ? {start: saved.length, count: carried.length} : undefined,
  };
}

/** A malformed display hint is ignored, never a reason to change query behavior. */
export function validNavigationFilterRange(value: unknown, length: number): NavigationFilterRange | undefined {
  if (!value || typeof value !== 'object' || !('start' in value) || !('count' in value)) return;
  const {start, count} = value;
  if (typeof start !== 'number' || typeof count !== 'number' ||
      !Number.isSafeInteger(start) || !Number.isSafeInteger(count) ||
      start < 0 || count < 1 || start > length - count) return;
  return {start, count};
}
