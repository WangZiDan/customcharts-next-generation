# Viewer rail keyboard entry: actual browser evidence

Date: 2026-11-17. Baseline `008e8d403353e46605738a597c2ffe9cfa4c09da` includes the chart component search candidate. Verified source `bbc8fe53f8f7ef855bc682afe20ad7ecb6264f91`. Dot-native cloud/native Linux Chromium 156.0.8078.79; no separate Work/Codex delegation, new dependencies or purchased Credits.

## Bounded change

Opening “目录与筛选” now focuses its existing close control with `preventScroll`. The existing Escape handler therefore works immediately, and existing close/page-selection actions return focus to the opener. The rail remains nonmodal: native Tab/Shift+Tab can enter and leave; no dialog role, focus trap, canvas redesign or filter/query behavior was introduced. Product source changes only the close-button ref and rail-open effect in Viewer.tsx.

## Genuine before/after

- [375 baseline: Enter-open then Escape leaves focus on opener and panel open](before-375.jpg)
- [375 updated: keyboard opening focuses the close control](after-open-375.jpg)
- [1440 baseline desktop focus remains on opener](before-1440.jpg)
- [1440 updated desktop focus state](after-open-1440.jpg)
- [1366 updated desktop focus state](after-open-1366.jpg)

Images are actual project captures with generated manufacturing data. The change is keyboard focus behavior, not visual redesign. Chart regions may still be rendering at the moment of these focus-state captures; these images do not certify all chart data has settled. No generated illustrations or synthetic screenshot replacement was used.

## Observed verification

- Full local `npm run ci`: lint, both TypeScript checks, Vite build, **374 Node tests passed, 0 failed/skipped**, native backend/SQLite/assets readiness passed.
- Focused native before/after script: **1440/1366/375** passed. Baseline explicitly reproduced retained opener focus and ineffective immediate Escape. Candidate verified repeated keyboard entry/Escape/return, native Tab to first page control and Shift+Tab leaving the nonmodal rail, pointer opening, real page button/selector navigation, real field/value selection, filter application and reset.
- Exact `reader-focus.spec.mjs` Node Playwright run: **3 passed**, one per width. Browser console/page and unexpected external-request checks in the shared fixture passed.
- Python run: no page errors or root horizontal overflow. Published **model, doc and publishedAt** were compared and unchanged. No PUT/PATCH/DELETE requests occurred during tested actions. This is not a comparison of every API response field or an assertion that no read/query POST occurred.
- Reader filtering checks verify actual selector controls and displayed filter state; this task does not independently reconcile filtered aggregate values or certify new SQL behavior.

Machine-readable [baseline](before-results.json) and [candidate](after-results.json) contain only scoped synthetic results. Raw logs, fixture credentials, temporary database files and service addresses are not archived.

## Reproduction and limits

Build each revision and run `scripts/browser-viewer-rail-focus.py before|after` with `CC_RAIL_ROOT` set to its checkout and `CC_RAIL_EVIDENCE` to an isolated output directory. Python Playwright and system Chromium are required. The fixture creates an isolated synthetic SQLite database, logs in the existing synthetic viewer and cleans up afterwards. Then run `npm run test:ui -- --grep 'reader rail keyboard'`.

Only light-theme system Chromium at the stated widths was checked here, not physical touch devices, screen-reader certification, dark-theme coverage, native fullscreen or complete accessibility compliance. Existing permission/filter/query code is unchanged. Full hosted release UI/visual gates remain pending root coordination; this archive does not claim remote push, main merge or production deployment.
