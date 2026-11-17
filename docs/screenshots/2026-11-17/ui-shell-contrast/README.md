# UI-F05: readable shell text

Date: 2026-11-17. Exact tested source: `13fe6a04c1cb6650b7cf79ffd8fd5dd08f8c1ea1`. All screenshots come from the running React/Fastify application with an isolated generated manufacturing SQLite fixture. They contain synthetic data only. PNG captures were encoded as JPEG without cropping or compositing.

## Scope and cause

The previous actual axe run identified nine desktop shell text nodes. Muted text was #708096 on white (4.02:1), the breadcrumb used it on #f5f7fa (3.75:1), and active navigation used #356bd6 on #edf3ff (4.46:1). These foreground/background pairs were present in repeated previous runs and matched the static CSS tokens; this was not a theme-transition timing issue.

The product change aliases `--next-muted` to existing workspace `--text-2` and `--next-violet` to `--accent` only within `.next-rail` and `.next-topbar`. No global palette replacement, authored chart color change, document migration or reader-toolbar change is included.

## Real before/after

Before: [released light 1440](../ui-a11y/light-1440.jpg), [released dark 1366](../ui-a11y/dark-1366.jpg), [previous findings](../ui-a11y/axe-results.json).

After: [light 1440](light-viewer-1440.jpg), [dark 1366](dark-viewer-1366.jpg), [mobile light navigation](light-rail-375.jpg), [mobile dark navigation](dark-rail-375.jpg).

Before captures use the synthetic administrator; this focused run uses the synthetic read-only viewer, so role-specific menu entries differ. This is not a pixel-identical screenshot comparison. Actual computed color measurements use the same affected shell roles. Screenshot review confirms more readable secondary text and selected links, retained dark/light surfaces, visible mobile navigation controls, and unchanged authored report palette.

## Exact verification

- Full `npm run ci`: 358 tests passed, zero failed/skipped; ESLint, frontend/backend TypeScript checks, Vite build and real backend/SQLite readiness checks passed.
- Native Chromium 156.0.8078.79, Node v24.22.1. Installed system Chromium is explicitly selected, not claimed as the Playwright-pinned browser binary.
- `npm run test:ui`: 7 passed, 2 intentional non-desktop chart-authoring skips, zero failures. Three new cases cover both light and dark themes at 1440, 1366 and 375px.
- Each visible rail sample is measured three times at 120ms intervals after explicit theme selection. All three sample arrays were identical in each state. Mobile tests open the actual navigation drawer; the mobile breadcrumb is intentionally hidden and is not counted as measured.
- Separate existing targeted viewer harness also passed six theme/viewport states, actual keyboard scrolling and unchanged full report response at revision 1.
- Published report response remained structurally identical throughout theme/navigation testing. Page/console errors and unexpected external requests are rejected by the existing fixture.

| Text role | Light ratio | Dark ratio | States |
| --- | ---: | ---: | --- |
| Secondary rail text | 8.047:1 | 8.922:1 | 1440 / 1366 / 375, mobile drawer open |
| Selected publication link | 5.607:1 | 6.376:1 | 1440 / 1366 / 375 |
| Breadcrumb | 7.498:1 | 10.372:1 | 1440 / 1366 only |

[Sanitized results](results.json) retain actual RGB values, sample stability and axe violations/incomplete separately. The two-theme rail/topbar scans reported no violations. The full login/viewer scans also reported no violations in the sampled states at all three widths. This is a scoped observation, not complete accessibility compliance.

## Still requires manual assessment

Desktop login artwork contrast remains an axe incomplete item. `.viewer-toolbar` retains an `aria-prohibited-attr` incomplete item. Dynamic table-row contrast remains incomplete at 1366/375. These are recorded, not changed to passes. Editor-wide accessibility, screen-reader operation, chart alternatives, all permission states, every component and every chart remain outside this correction.

Reproduce with `npm run ci`, then `CC_BROWSER_CHROMIUM=<installed-chromium> npm run test:ui`. The fixture supplies synthetic accounts and disposable databases; no user database, production endpoint, password file, session token or additional paid service is needed. Execution was Dot-native; no Work/Codex delegation or extra credits were used for this increment. No remote push, main merge or production deployment is claimed by this local evidence.

### Exact integrated rerun

On the base that already contains the Sankey interaction fix, complete app CI passed **360**; Playwright combined **16 passed, 2 planned skips, zero failures**. The four images here were refreshed from this actual combined run, and `results.json` now reports that run’s stable six shell samples. The 358/7 numbers above were the earlier isolated candidate, not the integrated gate.
