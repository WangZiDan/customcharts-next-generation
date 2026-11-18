# UI4-06 · Guarded authorized-report PDF button

New button action **导出授权整份 PDF（已保存筛选）** reuses the existing offscreen ReportCanvas/JPEG/PDF writer. It exports **all pages in a freshly fetched authorized published snapshot**, one original-geometry PDF page per allowed page, using saved report/page/visual filters and saved slicer defaults. It does **not** capture current navigation filters, temporary selections, local slicer changes or drill state. This explicit scope appears in designer text. No arbitrary target report, URL, API or new printing dependency.

## Permission and data authority

- Designer and draft preview buttons do not download. Published local canExport is only an initial UI guard, never server authorization.
- `/published` returns comparison-only `exportContext` **only** if effective access includes export. It is HMAC-SHA256 under the existing server-only application secret with a dedicated purpose label; session hash, user/role, publication pin/source and effective access are in its message. Raw ACL/hidden filters and session credentials never leave the server. This fingerprint does not grant access or authenticate a request.
- Button verifies it exists in the fresh scoped page; permitted whole report is then rendered using a unique client query nonce (not server cache bypass). Every data query carries the expected fingerprint. Existing query endpoint checks session/export permission/fingerprint and existing end-of-query authority guard. Normal query limits and server cache partitions remain intact.
- After rendering and building bytes, re-fetch the scoped publication and compare authority and snapshot immediately before download. Logout, revocation, row/page/field scope changes, republish, changed source, navigation/unmount or failed render/query cancel without a file.
- A per-report in-flight guard prevents concurrent button/menu PDF jobs; per-control pending state prevents repeated clicks.
- Existing **published PDF menu** uses the same guarded launcher. Draft menu PDF behavior unchanged. PNG and Excel untouched; no claim of repository-wide export hardening.

No backend migration, new permission or grant. Original report geometry remains fixed, including mobile reading. Offscreen child tables use saved collapsed state. This is image-based PDF, not selectable text or a paginated all-rows spreadsheet. Table visual viewport/row limits are preserved.

## Synthetic native acceptance

Seed once: `node --disable-warning=ExperimentalWarning scripts/seed-manufacturing-review.ts --pdf`.
Start: `node --env-file=.tmp/pdf-review/.env server/src/index.ts`, **8818**.
Report `r_manufacturing_review`, pages `button_source` / `button_target`, buttons `pdf_button_source` / `pdf_button_target`.

- Standard synthetic viewer can export its whole scoped report. Validate PDF page count matches freshly scoped snapshot, original1280×960 CSS page =>960×720pt PDF page, readable rendered pages and real downloaded bytes.
- `manufacturing_pdf_scoped` (password in the fixture’s private `fixture-credentials.json`) has view/export for **button_source only**, mandatory department1 scope. Snapshot and PDF must contain exactly1 page and query rows are991. Never export finance or target pages for this actor.
- `manufacturing_department` can see source but lacks export; button must emit no query/download. Draft preview likewise.
- Test author action/save/reopen/publish, repeated click, published toolbar reuse, temporary dept/navigation filter not included per explicitly saved-filter semantics, permission revocation while capture is pending and no download.
- Inspect1440/1366/375 button states and download evidence. No screenshot result is inferred from unit tests.

Local tests validate action shape, request orchestration/duplicate/revocation guards, real PDF writer bytes with a valid synthetic JPEG, and actual Fastify/SQLite save/publish/scoped snapshot/session fingerprint/row-policy changes/query enforcement. The capture in orchestration tests is controlled, **not** actual DOM screenshot. Local Poppler parsed the generated structural PDF as version1.4,1 page,960×720pt; native browser-generated PDF and rendered screenshot evidence remain parent-owned.
