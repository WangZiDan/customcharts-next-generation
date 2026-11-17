# UI4-05: current-page detail-table Excel button

## Scope and implementation

The existing action button offers **导出同页明细表 Excel** and a selector containing only this page's `table` visual objects. It persists `kind: exportExcel` plus `targetVisualId`. Switching kind discards unrelated navigation/dialog configuration. It does not accept SQL, URLs, arbitrary tables, another report, matrix, parent-child table, PDF, or an API action.

`ReportCanvas` exposes lookup only among its current scoped page visuals. `buttonExportContext` requires non-editable **published** mode, export permission, a current `table` target with columns. It reuses `interactionFilters(host, target.id)` and `queryRequest`, not the button's own filters, and forwards the target drill context. The existing published query resolves the stored table, model, page/report/visual filters and mandatory data/field rules on the server. The existing API checks export permission before running and rechecks authority before returning results. No new server endpoint or authorization bypass.

The download shares `tableSheet` and `buildXlsx` with existing table export. It uses actual queried rows, typed XLSX numeric/string cells, bounded row cap and existing filename/XML escaping. It is not a fake preview or DOM scrape. Existing max **100,000 rows** and truncation notice remain; full filtered dataset may exceed the rows currently visible in the table. Existing table UI local sorting is not converted into a new server-side sort; published authored sort/wells remain authoritative.

Per-control state plus synchronous pending ref suppress duplicate activations. A current-context fingerprint checks page, report, mode, permissions, target binding/configuration and interaction filters before query and before/after workbook building; navigation, unmount, filter/target or permission changes cancel the download. API denial or authority change returns no file. Preview/designer deliberately cannot download using this action. The existing table toolbar was not changed.

Published scoping clears an Excel action referencing an inaccessible, removed or non-table target. Hidden fields remain removed from the authorized table/query; the action never restores them. No data/schema migration or new dependency. Source changes are additive; old navigation/modal actions remain valid.

## Automated evidence

- Actual Fastify/SQLite saves/reopens/publishes the action and exports a table using its own `id <= 2000` filter combined with department 1 navigation and target slicer filters. Real XLSX bytes are unzipped; exported ID set and row count match independent SQL exactly. Header resembling a formula/HTML is a literal escaped string, with no formula node.
- The same real `host.tsx`, context and Excel modules are transpiled into an isolated test VM. Only file delivery/notification are intercepted; query goes through actual API and SQLite, writer is the production implementation. No browser result is inferred from this test.
- Local guards reject no-export, draft, editable, missing and matrix targets without a request. A changed context, server export denial **403**, and response-time permission revocation **409** produce no extra download. Missing scoped target drops action metadata.
- Handler test independently verifies repeat activation is suppressed until pending work finishes, and a no-export actor cannot initiate download. Existing broader response/session authorization regressions remain in full CI.
- External SQL Server/MySQL/PostgreSQL instances were not retested for this button.

## Real browser fixture and acceptance

Owned fixture: `.tmp/excel-review` generated with `node scripts/seed-manufacturing-review.ts --excel`, no overwrite. Start `node --env-file=.tmp/excel-review/.env server/src/index.ts`, port **8806**. Disposable manufacturing users are unchanged from the seed.

- `/view/r_manufacturing_review?page=button_source`: `excel_source` targets same-page `excel_source_table`.
- Select department **1** in existing `button_department`, press **查看部门订单**: `button_target` contains `excel_target` targeting `excel_target_table`, with navigation context retained.
- Each detail table columns: **订单编号** (`sales_orders.id`), **事业部编号** (`department_id`), **订单日期** (`order_date`). Download **991** rows for department 1, or **3,000** when context is cleared, plus one header, no aggregate total row. Date values are the actual raw dates; null departments remain blank in the full export.
- `manufacturing_department` may see source table but lacks export permission; no download/request. Target page remains inaccessible.
- Designer: set action and target, save/reopen, saved preview disabled, publish. Test native activation at 1440×900, 1366×768 and 375×844; verify workbook content rather than only a toast. Repeated click and changed context must not leave an accidental extra download.

Parent reported real Chromium acceptance passed before local commit: persistent target/draft denial, three widths, true downloaded 991-ID workbook set equal to independent SQLite, clear → 3,000 including null departments, no-export viewer sees table but no export request/file. [Chromium evidence](screenshots/2026-11-17/next/excel/README.md) is archived. GitHub CI and dev promotion independently require passing the exact commit. No remote completion is claimed by this local task.

## Execution and limits

Dot internal native agent, not a new Codex or Work delegation. No extra Credits, paid services, remote changes or production operations. Previous UI4-03 is verified in AI/dev `b75a7fe4d307bab6310bbd7baeb5d6ca9b44c5e7`; main unchanged. Fresh-source refresh, PDF and external/business API actions remain separate unimplemented work.
