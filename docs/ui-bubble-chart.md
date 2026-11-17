# CH-03 · Explicit bubble chart with positive-area semantics

Existing Scatter already allowed an optional size measure. It is preserved unchanged, including its historical absolute-size behavior. New **气泡图 / bubble** is not only a renamed icon: it requires exactly one numeric X, Y and area metric, rejects incomplete/invalid bindings at the engine, excludes nonpositive/invalid areas, exposes dedicated diameter/opacity controls and uses area-proportional sizing.

Reuse: existing ECharts6 ScatterChart module, scatter grouping/tooltip/selection renderer and BI query/ACL pipeline. No new dependencies or external services. Optional detail and legend categories, each max1; no category yields a single aggregate bubble. Query cap5000, inherited permission checks and parameterized SQL. Save/reopen/publish uses existing visual schema.

## Size semantics

For valid finite X/Y and size>0, diameter = configured maximum × sqrt(size / largest valid size), clamped to the explicit visibility floor. Thus area is proportional above the visibility floor. Defaults4–80px; minimum configurable2–24px, maximum24–120px, opacity0.1–1. Oversized or malformed settings are safely bounded. No absolute-value conversion for negative size; zero/null/negative/nonfinite size and invalid coordinates are not plotted. Engine warning states excluded count without replacing raw query rows. All-invalid result explicitly explains no plottable bubble. Raw sizes remain in formatted escaped tooltip. Null category remains a real null selection, not a fake label value.

Supported existing axis/legend/labels/series colors and field number formats continue to work. New bubble isn't silently added to mobile reflow or personal-style allowlists. Enterprise template/geographic/3D/multivariate enhancements are outside this slice.

## Synthetic acceptance fixture

`node --disable-warning=ExperimentalWarning scripts/seed-manufacturing-review.ts --bubble`, then `node --env-file=.tmp/bubble-review/.env server/src/index.ts`, port **8817**. Open `/view/r_manufacturing_review?page=bubble_review`, visual ID `sales_bubble`,1280×960 logical page. Synthetic users printed by seed.

Independent actual SQLite join reconciliation:

| Category | X order count | Y amount (cents) | Area sales quantity |
| --- | ---: | ---: | ---: |
| 华东销售（合成） |991|5664670655|135199|
| 华北销售（合成） |972|5745053395|133110|
| 华南销售（合成） |996|6785377957|154792|
| NULL |41|187918950|4753|

Department-scoped user sees only first row. Chart must show4 bubbles for unrestricted user,1 for scoped user, with tooltip preserving those values. Largest default diameter80; other diameters derive from the documented sqrt ratio. Parent browser should inspect editor library real `bubble` tile, X/Y/size slots, preview/save/reopen/publish, field-style controls and actual reader screenshots1440/1366/375. Missing size must show a real query/binding guide, not fabricated data. Existing Scatter remains usable.

Automated tests include real ECharts SVG rendering, area ratio/floor/bounds, zero/negative/null/nonfinite and all-invalid handling, tooltip escaping/raw formatting, null selection, legacy Scatter regression, actual SQLite independent totals, authenticated save/reopen/publish, required-size denial,5000 cap and per-field ACL. Parent owns native Chromium/screenshots/remote gates; SQLite is real, other DB compatibility isn't newly certified by this chart-only increment.

## Native screenshot correction: edge containment

Real Chromium screenshot inspection found a large bubble near the fixed maximum X edge was clipped by the chart container. Bubble now reserves its effective hover radius plus stroke room on **all four** grid edges. If chart/legend space is limited, maximum diameter adapts downward before grid dimensions could collapse; very tiny space returns an explicit resize hint. Legacy Scatter receives no extra margins or sizing changes. The new automated regression uses actual ECharts coordinate conversion at all0/1000 corners with configured92px diameter to verify full hover-circle containment, plus150px adaptation and60px fallback. Native screenshot retest is still required.
