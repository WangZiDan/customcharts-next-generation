# MR-01 · Opt-in compact published reading

At viewport ≤600 px an explicit **手机单列阅读** button switches eligible published pages to one readable column. It is a local reading preference, not a saved layout edit. Desktop, draft preview and designer remain fixed canvas. Same mounted keyed VisualView objects, same original visual definitions/host/page filters, no parallel canvas or duplicate query tree.

## Safe scope

Supported first slice: plain text (React-escaped, scrollable), card, trend KPI, detail table, slicer, action button, clustered column/bar, line, pie and donut. Saved y/x/z/id gives stable reading order. Each frame uses available width minus gutters; card 144px, button64px, table400px, slicer260px, simple chart280px. Labels/table fonts14px and slicer/button44px minimum targets. Tables retain their internal horizontal scroll; charts use existing ResizeObserver. No mutations to desktop positions, formats or queries.

Any connectors, unsupported freeform component, overlapping composition, empty or invalid geometry falls back to original canvas with a visible reason. Switching screen size or modes doesn't remount the canvas. Existing ACL, typed navigation, slicers, Excel permission/context are unchanged. Unsupported pages are not silently rearranged.

PNG capture's existing cc:hires event temporarily disables compact geometry; restore follows capture's existing finally. PDF bare canvas never enables compact reading. No change to export schema/size. Actual PNG desktop geometry and state restore are a required browser acceptance gate.

## Reproduction

Run `node --disable-warning=ExperimentalWarning scripts/seed-manufacturing-review.ts --mobile-reader` once, then `node --env-file=.tmp/mobile-reader-review/.env server/src/index.ts`, port **8809**. Synthetic account credentials are printed by seeder. Open `/view/r_manufacturing_review?page=button_source`.

- 375px: capture original fixed canvas, switch phone reading, measure `.canvas-page` transform=scale(1), frame/button/text sizes. Select department1 and navigate to target. KPI991, current table rows and Excel context must match.
- Toggle original/compact repeatedly: no extra query requests solely from layout, no lost current selection/navigation context. Clear navigation gives3000. Return to source selection retained.
- Table scroll and action buttons remain usable. Export PNG retains saved desktop dimensions and returns to compact; PDF stays fixed.
- 1366/1440: toggle absent, original desktop geometry. Preview/designer unchanged. For fallback, add a flow card to the synthetic finance page using the editor and publish; this composition visibly falls back.
- Department restricted user cannot access target; source row/Excel ACL unchanged.

Local unit tests cover order/object identity, no mutation, frame sizes, invalid widths, overlap/connectors/freeform/empty/invalid geometry. Existing Viewer recovery tests updated for additional state hooks. [Native browser evidence](screenshots/2026-11-17/next/mobile-reader/README.md) verifies the exact runtime, layout, PNG and query count.
