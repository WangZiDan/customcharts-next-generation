# Detail-table keyboard sorting · real browser evidence

2026-11-17. Baseline `f0d983b53590c7a136a47e59f5e3d03e160a8f56` (local dataset remediation candidate). Exact verified source `63164e7086682734e4c59a45cd17f603c467f5d1`. Dot-native implementation and system Chromium 156.0.8078.79. No additional Work/Codex delegation, purchased Credits or dependencies.

## Change and unchanged behavior

Each existing sortable detail-table header contains a native named button. Only the active column exposes `aria-sort`, with `scope="col"` retained on headers and decorative sort arrows hidden from assistive technology. Keyboard focus uses an inset outline so existing clipped table headers cannot conceal it. The outline and control inherit authored table colors/fonts. No global theme or canvas layout change.

The original comparator, null placement, total calculation, field order, query scope and sort callbacks are unchanged. Published-reader dimension sorting retains ascending → descending → reset. The existing reader measure behavior remains descending → reset, not a newly claimed three-state cycle. Existing authoring callback code is unchanged but authoring persistence was not browser-tested in this task.

## Genuine screenshots

| Width | Before | After keyboard descending sort |
| --- | --- | --- |
| 1440 | [Pointer-only header](before-1440.jpg) | [Visible focused native control](after-sort-1440.jpg) |
| 1366 | Not archived | [Desktop focus and actual rows](after-sort-1366.jpg) |
| 375 | [Existing single-column reading](before-375.jpg) | [Focused header and readable rows](after-sort-375.jpg) |

These are actual project JPG screenshots at their original dimensions, not generated designs. At 375 the existing “手机单列阅读” mode is activated without modifying the saved layout; the horizontally scrollable table remains larger than the visible card. Screenshots show the current visible viewport, not all returned rows.

## Exact tests

- `npm run ci`: **381 Node tests passed, 0 failed/skipped**, lint, server/web TypeScript checks, Vite build and native backend/SQLite/assets readiness passed.
- Python actual before/after at **1440/1366/375**: baseline has no native header buttons; candidate verifies Enter, Space, pointer parity, retained focus, computed focus-visible outline width ≥2px and negative offset, numeric row ordering and reset, existing measure descending/reset, unchanged totals and row multiset.
- **79 rendered localized NULL-region rows** remain last in both text-sort directions at each width. This verifies the actual returned/rendered slice; it is not a separate independent SQL count reconciliation.
- Published `model`, `doc`, and `publishedAt` remain unchanged after sorting. No PUT/PATCH/DELETE requests occur during those actions. Query POSTs are not represented as writes by this assertion.
- No page errors or root horizontal overflow. New Node Playwright regression **3 passed**, with the shared console/page-error and unexpected-external-request checks.
- Final desktop and mobile screenshots were visually inspected: the focused header outline is genuinely visible.

[Baseline results](before-results.json) · [Candidate results](after-results.json).

## Fixture and corrected test findings

Both runs use owned, marker-validated temporary synthetic manufacturing SQLite fixtures. Login is a synthetic **editor account in the published viewer**, not a separately verified viewer-role authorization test. A fresh random credential is generated per fixture, passed only to the existing rekey helper and login, not logged or archived. The running server does not receive that helper credential environment variable.

For meaningful NULL coverage, fixture setup uses the normal report save/publish API to bind the sales detail text column to the actual nullable `customers.region` field and label it 客户地区, before recording immutable published state. This modifies only the disposable owned report, not product source or production data. The first NULL assertion looked for empty text; actual dimension formatting is “（空白）”, so the test was corrected to the existing formatter rather than changing sorting. Visual inspection also exposed the viewer chrome overriding the outline offset; a narrowly scoped selector correction and computed-style assertion were added and the entire final run repeated.

## Reproduction and limits

Build each checkout and execute `scripts/browser-table-sort.py before|after` using `CC_SORT_ROOT` and an isolated `CC_SORT_EVIDENCE` directory. System Chromium and Python Playwright are required. The baseline must include the owned ephemeral-editor helper. Run `npm run test:ui -- --grep 'detail table native keyboard'` for the maintained regression.

No schema/API/query/dependency changes. This task does not certify authoring sort persistence, physical touch devices, dark-mode screenshots, all assistive technologies, matrix sorting, new pagination, external database compatibility or full accessibility compliance. Full hosted release gates and remote AI/dev promotion belong to the parent workflow; this archive does not claim publication.
