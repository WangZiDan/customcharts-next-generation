import type { FilterDef, Visual } from "../../../shared/types.ts";

/** Every filter used by queryRequest must participate in fetching/cache identity. */
export const queryInteractionIdentity = (
  mode: "draft" | "published",
  reportFilters: FilterDef[],
  pageFilters: FilterDef[],
  extra: FilterDef[],
  drill?: number,
  search?: string,
) => JSON.stringify({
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
