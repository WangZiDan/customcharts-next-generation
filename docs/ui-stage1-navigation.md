# Stage 1 · shorter path to published dashboards

Status: implemented and verified in real Chromium at 1440, 1366 and 375px; [matched before/after and interaction evidence](screenshots/2026-11-17/next/ui-stage1-navigation/README.md).

## Scope and provenance

Codex delegated task, 2026-11-17: implement ZiDan Wang's Stage 1 Next UI overhaul in `/workspace/shared/customcharts-next-ui`, an isolated detached worktree. Base commit `a21e4f4826420cff679d30f3c797d2af5f77a6d9`, tree `7329e57e55a46b7427b625315e6b97d53d277311`, matching parent-verified GitHub dev `55ffba9345ee929dfadadb2f719d49cc7f95a6a5`. No remote branch, push, merge or deployment by this task. Concurrent DB checkout untouched. No new package, hosted service, Work task or extra Credits purchase. Existing Pro Codex authorization; attributable quota/billing cannot be independently verified.

References and future component boundaries: [UI research](ui-design-research.md).

## Implemented

- `/`: replace the large marketing hero with a short dashboard heading and direct default-dashboard/design links. Existing published cards and page links remain.
- Shell routes `/`, `/workspace` and `/view/:id`: compact global navigation; published report links retain their catalog-defined start pages; star buttons; five most recent and five starred direct links; desktop collapse/expand; existing mobile drawer with explicit close and focus restoration.
- Global report/page-name search, Ctrl/Cmd+K, keyboard Tab/Enter and Escape, empty/error states and retry. First 20 results with a narrowing hint; all results resolve to authorized published report starts (page switch is the second step). No search endpoint or permission logic added.
- Browser-local per-account compact/comfortable preference, collapse preference, starred IDs and recent IDs. Each list is deduplicated and capped at 20 IDs of at most 200 characters. No titles, URLs, filters or business data serialized. Storage failure keeps session controls usable and reports that persistence failed.
- Publication catalog is the only source for report names/links. Successful catalog refresh prunes unlisted IDs. Failed refresh clears the visible catalog; preferences cannot expose stale labels. Account changes remount the shell immediately. Existing 30-second refresh and publication events remain; remote revocations become visible on the next catalog refresh, while server authorization still gates all data requests.
- Recents wait for a successful published Viewer load AND catalog membership, including catalog arriving late; review loads and failed loads do not count. Polling does not reorder recents.
- Viewer title/actions and page/zoom/fullscreen controls share a compact wrapping command bar. The second analysis rail is now truly optional at every width, initially closed, with close/Escape and focus restoration. Pages, local page bookmark, reader filters, author-filter disclosure and cross-page context remain available. Existing same-mounted-canvas fullscreen/fallback, page URLs, filters/crossfilter, exports and authored layout are retained.
- No changes to backend, ACL, engine, framework versions, editor/configuration data or route definitions. `/workspace` content/workflows are retained; only shared shell navigation changes.

## Verification

- `npm ci --cache /tmp/cc-github-npm-cache --prefer-offline --no-audit --no-fund`: passed (355 locked packages).
- `npm run ci`: passed: ESLint, server/web typechecks, Vite production build, **259 tests passed, 0 failed/skipped**, real backend/SQLite/static asset runtime verification. First run exposed missing catalog hook in the existing Viewer test double; updated harness and regression coverage, then full CI passed.
- Deterministic preference tests cover malformed storage, ID bounds, deduplication, account key separation, current-catalog labels, revoked/unpublished IDs and page/report search. Viewer lifecycle tests cover pending/failed loads, delayed/absent catalog, nonmembers, review exclusion and one visit per load alongside existing recovery tests.
- `node scripts/check-tracked-files.mjs`, Python harness syntax and `git diff --check`: required again on staged final increment.
- `CC_BROWSER_NAVIGATION_TEST=1 npm run test:browser`: attempted in managed exec. Synthetic seeding and backend startup completed; Chromium aborted **before any UI assertion** with `process_singleton_posix.cc:297 socket() failed: Operation not permitted (1)` (SIGABRT). This is a runtime socket restriction, not approval denial or a browser pass. Local failure evidence: `/tmp/customcharts-browser-evidence-39bbiwfo/result.json`; log `/tmp/cc-stage1-browser.log`. No screenshots claimed.
- Existing external DB verification, remote Actions and dependency audit were not run in this increment.

## Parent integration and acceptance

Cherry-pick the delivered local commit onto `ai/continuous-optimization` after verifying its parent/base tree. No need to reset or overwrite the concurrent database worktree. Resolve any overlapping documentation changes by retaining both records, run CI and tracked-file gate, then execute the opt-in harness **from the native desktop terminal**:

```sh
npm run build
CC_BROWSER_NAVIGATION_TEST=1 npm run test:browser
```

The opt-in mode uses the existing isolated manufacturing fixture and actual SQLite/backend/frontend. It changes only browser preferences, records viewport images at 1440×900, 1366×900 and 375×900, checks report star/recent links, collapse/drawer, optional reader rail, focus restoration, fullscreen, search and persistence, and fails on page errors/non-loopback requests. Auth and business storage are not exported. The parent ran this mode successfully on the integrated code in the native desktop. Five grouped checks passed, including one-click favorite reopening and keyboard page-name navigation. The 375px shell remains responsive without clipping the root, but the existing authored canvas scales rather than reflows. The items below are an extended checklist, not all asserted in this browser run.

Manual/CUA acceptance in addition to the smoke mode:

1. Capture baseline and candidate at 1440, 1366 and 375 using identical synthetic account/report/page. Verify larger usable canvas, readable title, no root overflow, and no saved design changes.
2. Open a published report directly, via recent/starred and via search. Search a page name, then select that page; depth <=2. Check no-match, catalog failure/retry, Ctrl/Cmd+K, Tab/Shift+Tab, Enter and Escape. Closing search from its button or a focused result must restore input focus without reopening.
3. Toggle global rail; reload to verify collapse and density persistence. At 375, drawer must ignore desktop collapse, trap Tab, close by button/scrim/Escape, and restore trigger focus. Verify light/dark themes and long names.
4. Toggle analysis rail; select another page, set/open/remove a page bookmark; add/remove/reset reader filter; exercise slicer/crossfilter and existing row drillthrough/page actions; clear carried context. Closing/reopening must preserve in-session filter state.
5. Enter/exit native and fallback fullscreen, Escape, zoom/fit, export where authorized. Check focus restore and canvas state; author-defined dimensions/formats must be unchanged.
6. Star/visit with account A, then log out and use account B with different grants. No A labels or saved IDs may appear. Revoke/unpublish in the owned fixture and refresh catalog: quick links/search disappear, server denies content. Test a failed initial viewer load: no recent entry; test blocked localStorage: session controls work with honest warning.
7. Attach only inspected synthetic screenshots under project screenshot docs and record exact commit/tree/browser/check results in CHANGELOG and TEST_REPORT before promotion.

## Continued milestones (not acceptance claims)

Stage 2: true three-column designer/library; Stage 3: additional real chart/KPI/table renderers/configuration; Stage 4: typed authorized button events. Existing drillthrough and page actions must be reused. No server-synced favorites, cross-browser preferences, full-text data search, new renderers, designer redesign or backend/ACL redesign in Stage 1.
