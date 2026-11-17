# Connection workspace: exact integrated browser evidence

2026-11-17. Actual system Chromium 156.0.8078.79 screenshots, not designs or generated illustrations. Dot-native execution; no Work/Codex delegation or extra service purchase.

- Before: `f9ee235ae5019e2953dc53014e9c7cd9f0a2beb8`, including verified boxplot work.
- After: `cf0d5cc99f7f059b4c56476c9be2e0681bf991af`, same baseline plus bounded DataSources workflow changes.
- Reproduction: build each revision, then execute `scripts/browser-datasource-ux.py before|after` against that checkout using `CC_DS_ROOT` and a separate `CC_DS_EVIDENCE` directory. Use a system Chromium with Playwright Python available. Each run creates and destroys an isolated synthetic manufacturing SQLite fixture; no production data or credentials are used.

## Genuine captures

- [375 before: selection leaves detail below inventory](before-375.jpg)
- [375 after: focused detail and return action](after-detail-375.jpg)
- [375 list after return](after-list-375.jpg)
- [375 matching filters retained after rename](after-preserved-filter-375.jpg)
- [1440 desktop simultaneous panes](after-detail-1440.jpg)

The run also tested 1366 and actual create/edit; representative captures are retained here rather than every generated image.

These are different interaction states, not pixel-diff baselines: before shows keyboard row selection; after additionally filters the list, tests its connection and opens real metadata. Source names and database content are explicitly synthetic. Screenshot timestamps are actual UI connection-check timestamps.

## Verified scope

`before-results.json` and `after-results.json` record separate successful runs. All three widths verify keyboard selection, real SQLite connection test for the selected ID, table/field metadata, no actions for filtered-out connections, no horizontal page overflow, and no page errors. At 375, Back restores the actual row focus and list context; UI create/test/save/edit works. Saving only clears filters that would exclude the saved item, preserving useful matching search and engine selection. A separate reader session remains denied connection management (403).

The JSON `mobileReturnFocus: false` for desktop means not applicable: both panes stay visible and the clicked row retains focus. It is not a failed mobile assertion.

Local `npm run ci` on after revision: lint, server/web TypeScript, Vite build, 372 Node tests (0 failed/0 skipped), native backend/SQLite/asset smoke passed. A lower, pre-boxplot candidate separately passed the full Node Playwright suite (16 passed, 2 intentional responsive authoring skips); that is not evidence of the full integrated suite. Hosted integrated browser/visual gates remain pending release coordination.

No remote SQL Server/MySQL/PostgreSQL compatibility certification, full accessibility compliance, dark-theme screenshot coverage, physical-device certification or production deployment is claimed. Backend credential handling, permissions, data schemas, global CSS and official visual baselines are unchanged.

First-empty-list creation and deletion focus edge cases were not exercised by this focused browser run.
