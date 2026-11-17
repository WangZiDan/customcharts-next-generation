# P1-01 synthetic browser review (executed in headed Chromium; evidence linked below)

This is an opt-in extension of the existing manufacturing fixture, not the PR #5 browser harness. All data are synthetic; no production connection is used. Run from the repository root on the exact candidate commit with Node >=24.10 and installed dependencies:

```sh
npm run build
node --disable-warning=ExperimentalWarning scripts/seed-manufacturing-review.ts --drillthrough
node --env-file=.tmp/drillthrough-review/.env server/src/index.ts
```

The seed runs real route/SQLite checks and exits. It creates only the new ignored `.tmp/drillthrough-review` directory and refuses if that path already exists, preserving earlier fixtures. For this run it has already been seeded successfully: use the start command directly. Do not rerun the seed against an existing installation or delete original files. Stop the server with Ctrl+C. No generated database, environment file, credential output or verification JSON belongs in git.

Open `http://127.0.0.1:8801/view/r_manufacturing_review?page=jump_source` in actual headed Chromium. Use the full-access synthetic viewer account printed by the seed (existing manufacturing fixture account); do not use the department-restricted account, which intentionally cannot access these pages. Authentication details are not screenshot evidence.

## Browser controls and expected observations

1. Sign in and reopen the URL above if login sends you to the sales page. Confirm the page name **行跳转合成验收** and two tables: **正常跳转 · 点击事业部 1** and **字段已移除 · 点击任意行应报错**. The left table has department ID/name; the right intentionally has only name. Capture the baseline without credentials.
2. In the left table click a **body cell in department ID 1's row**, not its sortable header. Expect page **行跳转目标**, the banner **正在查看上一页所选记录**, order count **991**, and target table containing only department **1**, count **991**. Capture this actual interaction. Network inspection may confirm `/api/query` has the carried `sales_orders.department_id` equality filter; do not save raw requests or cookies.
3. Click **刷新数据** (refresh icon). Expect the same 991 and department 1. Click **清除跳转筛选** in the banner: expect **3,000** orders and departments 1, 2 and 3. The target titles describe the filtered expectation and stay static after clearing; the numeric values are the assertion.
4. Reopen the source URL for a fresh source state. Click a **body cell in the right table**. Expect a visible error toast beginning **无法跳转：关联字段已移除或当前结果缺少跳转值。** The page remains **行跳转合成验收**; it must not show the target, a NULL-filtered result or an unfiltered target. Capture the toast promptly and repeat once if needed. This is a deliberately removed source well with its stale mapping preserved, not an authorization-hidden field.
5. Repeat a left-table department 1 click after returning to source: valid navigation must still work. Check browser console/network for unexpected errors. Record browser version, viewport, exact candidate SHA, actual results and screenshot paths. Check narrow layout if applicable; do not claim it was tested from desktop evidence.

Suggested new evidence destination: `docs/screenshots/2026-11-17/next/drillthrough-integrity/`. Only add files actually captured and inspected. Existing authorization-bundle/branch-migration images are P0/historical evidence, not P1 evidence.

## Automated scope and remaining limits

The seed queries both tables through real published handlers and verifies the shared resolver produces department 1 filters yielding `[[991]]` and `[[1,991]]` on the target. The missing mapping is rejected even with stale source results. CI's eight drillthrough tests additionally cover missing result cells, genuine NULL, zero/false/empty values, removed source/target tables, undo, partial mappings and permission scoping. These tests do not execute a DOM click. Actual NULL browser navigation and interactive editor deletion/undo are not fixtures in this increment and are not claimed as browser passes. No external databases, browser harness, production operation or dev promotion is included.

## Executed in headed Chromium

The valid row navigation, 991 filtered orders before/after refresh, reset to 3,000, and invalid mapping remaining on the source with a toast were observed. [Evidence and limits](screenshots/2026-11-17/next/drillthrough-integrity/README.md).
