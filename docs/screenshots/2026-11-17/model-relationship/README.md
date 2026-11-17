# Searchable model relationships: real browser evidence

2026-11-17. Dot-native cloud implementation and native Linux Chromium 156.0.8078.79 execution. No Work/Codex delegation or purchased Credits. Images are actual project screenshots, not generated designs.

- Baseline: `0a108e7782515082931815c71aff272c64ab15bb` (includes released data-source workflow).
- Exact verified source: `4602e3f63025dace7ef1b26109c1eede44eadf1e`.
- Full local `npm run ci`: lint, server/web TypeScript, frontend build, **374 tests passed / 0 failed / 0 skipped**, native TypeScript backend/SQLite/assets readiness PASS.
- Focused actual browser run: **1440, 1366, 375** passed; no page errors; keyboard Enter and pointer opening, panel focus, close/return focus, enabled/disabled relationship search, no-match state and independent table-search preservation.

## Representative screenshots

- [375 baseline: table-only navigator](before-375.jpg)
- [1440: relationship endpoints, fields, cardinality/status and existing graph](after-list-1440.jpg)
- [375: searchable relationship choices with complete first row](after-list-375.jpg)
- [375: existing relationship panel opened and focused by keyboard](after-detail-375.jpg)

The panel screenshot is scrolled to the focused configuration panel, whereas the list screenshot shows navigation controls. Screenshots retain real generated fixture labels; all data are synthetic. The underlying graph and existing scrollable configuration panel remain unchanged. An initial visual review found a partially clipped status row on mobile; the final scoped results-height fix and a real row-bounds assertion were rerun before these images were archived.

## Unchanged saved state, not ignored revisions

The synthetic fixture is created locally using `scripts/seed-manufacturing-review.ts`; one existing relation is explicitly disabled via the normal report API for fixture setup. On first editor entry, both the baseline and candidate perform an existing technical-column normalization: 23 absent column `tech` flags become true, revision advances from 2 to 3, and updatedAt changes. This precedes relationship navigation and is not caused by the new list.

The first harness comparison against the raw fixture failed, so it was diagnosed at exact nested paths rather than suppressed. The final harness validates only those known initialization changes, waits for the entire saved response to remain stable for two seconds, then retains that complete response as its reference. Reloading must preserve it. After each width's navigation, it waits beyond the autosave debounce and compares the **entire returned JSON**, including model, relationships, document, revision and updatedAt. All three final comparisons have no differences. See [before result](before-results.json) and [after result](after-results.json); initial normalization is recorded separately.

The new navigation handler only changes local selection/focus state and opens the existing RelPanel. It does not call model mutation, SQL/query code or save APIs. Existing explicit panel editing still uses the original behavior. No backend, SQL, credentials, permission rules, database schema, dependencies or global CSS were changed.

## Reproduction and limits

Build the chosen revision, then run `scripts/browser-model-relationship.py before|after` with `CC_MODEL_ROOT` set to that checkout and `CC_MODEL_EVIDENCE` set to an isolated output directory. The Python Playwright runtime and system Chromium must be available. Temporary fixture service/data are isolated and cleaned up; no production access is required.

This verifies navigation on the owned synthetic SQLite model, not new external database compatibility, SQL correctness changes, complete accessibility compliance, physical-device coverage or dark-theme visuals. Missing-endpoint behavior and non-mutating search logic have unit tests; missing endpoints were not exercised in this browser fixture. Full hosted UI/visual release gates remain the parent release workflow's responsibility; no remote push, main merge or production release is represented by this local evidence.
