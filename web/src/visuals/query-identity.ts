import type { FilterDef } from "../../../shared/types.ts";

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
