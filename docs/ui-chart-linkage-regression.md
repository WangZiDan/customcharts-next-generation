# Real chart-pointer regression

Run `npm run test:ui -- chart-linkage.spec.mjs` after building. This extends the business fixtures with the existing synthetic Sankey dataset. No runtime product code or dependency changes.

The test uses actual canvas-colored pixels to discover candidate positions, moves the real browser mouse over them, and requires the exact rendered tooltip before clicking. It does not dispatch ECharts actions, inject DOM click events, fabricate responses or rely on one fixed guessed coordinate. Bounded probes can fail if the renderer no longer exposes a matching tooltip, which is reported as a failure rather than silently skipped.

Widths1440/1366/375 each use a fresh authenticated synthetic SQLite/Fastify instance. The375 layout retains actual fit-width canvas: the product disables single-column mode for Sankey. Interaction remains a desktop Chromium mouse pointer. This does not certify mobile touch/long-press behavior.

## Actual business meaning

The linked card is **SUM(weight), not a row count**. Initial unfiltered sum69 includes negative and otherwise non-renderable records, while the three positive renderable edges sum65. Four invalid/nonpositive/missing-endpoint groups are disclosed by the chart. A→B should filter source=A and target=B and produce20. Control+click A→A should replace the pair context and produce15, not accidentally union endpoints into a Cartesian expansion. Clearing restores69.

The real query oracle checks all seven grouped records. Visible filter chips, unchanged URL and viewport root fit are also asserted. Results/screenshot publication follows execution; no all-chart or all-input-method coverage is inferred.

## Lifecycle defect and bounded repair

The first full pointer run passed desktop but raised `getRawIndex` at375. The diagnostic stack traversed Sankey `getDataParams` from ZRender `mouseout`. The application replaced the ECharts model using `lazyUpdate:true`, leaving a pending graph-store rebuild while old painted edges could still receive pointer events.

The candidate repair applies synchronous updates when either the previous or next option contains a Sankey series. This covers entering, updating and leaving graph mode while preserving lazy scheduling for ordinary charts. No error swallowing, console exclusions, forced pointer events, dependency upgrade or loss of configuration is involved. Pure policy tests cover both transitions and retained ordinary behavior.

After-state screenshots also wait for actual colored pixels at the final/right stage. A changed KPI is not sufficient evidence that the graph has finished its resize/draw animation.375 remains fit-width rather than single-column; tiny text at this viewport is a remaining usability limitation, not an accessibility certification.
