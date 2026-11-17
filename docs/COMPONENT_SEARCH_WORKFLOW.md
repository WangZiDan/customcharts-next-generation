# Component-library search recovery

Scope: authoring component library, existing React/CSS only. No backend, persisted schema, query engine, permissions, dependency, or publication changes.

- Search now explains keyboard handoff: ArrowDown/Enter focuses the first matching native component button without inserting. A second Enter on that button uses the existing insertion action.
- Escape clears the query only, retaining category and collection. IME composition keys are ignored.
- A visible clear control returns focus to search. Reset restores all categories and collections and clears the query without changing stored favorites/recent history or the canvas.
- Result summary identifies active category/collection. Empty favorites and recent lists give concrete recovery instructions; filtered empty lists offer reset instead of a dead end.
- Focus ring remains visible. Existing native component buttons and drag/drop are preserved, not converted into a custom ARIA combobox.

## Verification

`npm run test:ci` includes store-backed component-library tests covering insertion, undo/redo, preservation of existing bindings, search/category/reset, IME, Escape and non-inserting Enter.

`npm run test:ui -- component-search.spec.mjs` runs against freshly seeded synthetic SQLite through the actual authenticated editor at 1440/1366/375. It checks actual focus, no insertion on search Enter, one insertion on result Enter, repeated search clear, reset and empty favorites. Mobile checks only the existing exposed dock/affordance; no force-clicks or CSS overrides.

Before screenshots are obtained from the unmodified e1a3016 baseline in a separate worktree using the same test fixture. `CC_SEARCH_BASELINE=1` limits the test to baseline capture; this mode is **not** used by hosted CI or accepted as the after-change gate.

Native verification on 2026-11-17: lint, server/web types, production build, all 374 Node tests, backend runtime readiness PASS. Actual Chromium before-baseline 3/3 and final changed browser 3/3 PASS (19.9 seconds), including the real 375px compact drawer and page overflow. Initial mobile test incorrectly assumed the library remained open after insertion; corrected test reopens the existing normal drawer, with no force-click or production behavior change.

Exact-lock dependency install succeeded in the Dot tool environment (450 packages). Native redundant install attempts failed (`Exit handler never called`, offline cache miss); actual native builds/tests used that same successfully installed tree, with no dependency/lock changes.

[Real before/after and keyboard/insertion screenshots](screenshots/2026-11-17/component-search/README.md). No hosted result or production deployment is implied.
