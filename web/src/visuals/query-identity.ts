import { validNavigationFilterRange } from "../../../shared/navigation-filter-range.ts";
import type { FilterDef, NavigationFilterRange, Visual } from "../../../shared/types.ts";

/** The range describes only the page-owned part of reportFilters, not later chart/slicer extras. */
export function cardNavigationRange(
  h: {mode: "draft" | "published"; editable: boolean; readOnlyPreview?: boolean; reportFilters: FilterDef[]; navigationFilterRange?: NavigationFilterRange},
  visual: Pick<Visual, "type">, exportRows?: boolean,
) {
  return visual.type === "card" && h.mode === "published" && !h.editable && !h.readOnlyPreview && !exportRows && h.navigationFilterRange
    ? validNavigationFilterRange(h.navigationFilterRange, h.reportFilters.length) : undefined;
}

/** Every filter used by queryRequest must participate in fetching/cache identity. */
export const queryInteractionIdentity = (
  mode: "draft" | "published",
  reportFilters: FilterDef[],
  pageFilters: FilterDef[],
  extra: FilterDef[],
  drill?: number,
  search?: string,
  navigationFilterRange?: NavigationFilterRange,
) => JSON.stringify({
  navigationFilterRange,
  extra, drill, search: search || undefined,
  // Published mode sends inherited page/reader scope as extra; stored page filters are fetched server-side.
  pf: mode === "draft" ? pageFilters : undefined,
  rf: reportFilters,
});

/** Only ranking settings which change SQL; appearance must not cause refetches. */
export const rankingQueryConfig = (visual: Visual) => visual.type === "rankingCard" ? {
  direction: visual.format?.ranking?.direction,
  count: visual.format?.ranking?.count,
} : undefined;
