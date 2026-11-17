# UI5-04 · Personal appearance presets

Existing format brush and color-card template editing already exist and remain unchanged. This increment is not another brush: it persists a small named **personal appearance** preset, reusing existing format resolution, safe nested merge and `updateVisual` undo history. It does not store entire component templates.

## Scope and compatibility

Supported exact visual types: KPI card, clustered column, clustered bar, line, pie and donut. Select one visual → Format → Personal style templates. Enter a1–40 character name, Save current style; choose a saved same-type style and Apply. Delete removes only that local preset, not its already applied styles. Maximum20/account/browser. Multi-selection is deliberately not supported in this slice.

Allowlisted presentation leaves only: title visibility/font/color/alignment **without title text**, background/border, shadow/padding, KPI font/alignment/label appearance, chart legend/label/axis appearance and bounded line/bar appearance. Hex colors only. Number unit/decimal choices are limited to chart-label presentation, never field/model number formats. Unknown object keys and out-of-range values are removed even from forged local storage.

No report/model/visual IDs, table/column identifiers, series names, titles, content, URLs, wells, filters, links, actions, credentials or data are copied. The only name is the user's explicit preset name; generated random preset ID is unrelated to business objects. Applying merges safe leaves into the target, preserving target title/axis text/unknown settings, data binding, geometry and positioning lock. It is undoable/redoable through existing editor history and saved normally with the report.

Storage namespace `cc:style-templates:v1:<encoded authenticated user ID>`. No backend/network/sync/sharing/import/export; not an enterprise template system. Account+visual key resets UI selection; browser storage events reread sanitized current-account records. Malformed/oversized storage is ignored. Denied storage shows an explicit save/delete failure and does not block editing or falsely claim persistence.

## Reproducible browser fixture

Run `node --disable-warning=ExperimentalWarning scripts/seed-manufacturing-review.ts --style-templates` once, then `node --env-file=.tmp/style-templates-review/.env server/src/index.ts`, **8815**. Seeder prints two synthetic editors; second has report-specific design access verified through actual API.

1. In editor report `r_manufacturing_review`, select card `button_count` on button_target. Open Format, change KPI font/color/background using existing controls, give preset a deliberate name via input `个人样式名称`, click `保存当前样式`.
2. Select another KPI card (e.g. sales_orders), pick same preset in `已保存个人样式`, click `应用样式`. Verify fonts/colors changed but original title, query/wells, amount/count and positions/lock did not. Undo/redo and save/reopen.
3. Select line chart `sales_trend`: card presets unavailable. Save a line preset and apply to same-type line chart only. Incompatible table/button shouldn't show this panel.
4. Refresh preserves preset, delete removes it but applied report style remains. Logout/home account menu and login second editor: first account presets absent; return restores its own. Inspect localStorage contains only documented safe leaves, never report content.
5. Check1440/1366 and375 actual panel controls. Denied storage is a separate browser-tools test, not inferred from storage-double unit tests. Published data/ACL remains unchanged.

Automated tests cover privacy allowlist, numeric/color bounds, type compatibility, immutable target semantics, lock preservation, undo/redo, storage sanitation/isolation/cap/denial. Parent owns actual browser/screenshots and GitHub/dev gates.

Only valid defined appearance values are applied. Unspecified colors remain the target's own/theme-derived colors; this first slice does not implement a separate 'clear override' preset operation. Existing general restore-default control remains available.
