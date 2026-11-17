# CustomCharts Next UI design system

Status: first native React/CSS foundation slice; not a claim that every page is migrated.
Baseline: GitHub dev `872eec9`. The local starting worktree also included the tools evaluation document. No new dependencies. Preserve React 19, ECharts 6, React Flow and saved ReportDoc formats.

## Boundaries and ownership

`web/src/styles/base.css` owns existing semantic colors, typography and component tokens. `workspace-theme.css` owns light/dark workspace appearance. `ui-foundation.css` consumes them for navigation and exploration chrome only. Saved `.canvas-page` chart colors, layout, font configuration and exports remain authored content and must not be rewritten by workspace theme or density changes.

`ui.tsx` remains the public component facade. Preserve existing modal focus trapping, nested overlays, fullscreen portal containers and input commit behavior. New primitives require demonstrated benefit and behavioral regression tests, not bulk replacement. Tailwind and shadcn are not introduced in this slice.

## Visual contract

- Neutral surfaces with blue semantic accent: use `--panel`, `--panel-2`, `--text`, `--text-2`, `--border`, `--accent`, `--danger`, `--good`, `--warn`, not independent hard-coded palettes in each feature.
- Theme-specific values continue to be resolved by the workspace theme provider. Never rely on color alone for validation, status or current selection.
- Keep the existing system-font stack including Chinese fallbacks. Body 13px; metadata 12px target; page title 22px with 1.3 line height. Do not shrink content indiscriminately to create density.
- Spacing scale: 4/8/12/16px with 20px comfortable content gap. Existing radius 6px, large radius 10px. Shadows are reserved for elevation, not every dashboard tile.
- Desktop controls: comfortable 36px; compact 32px. Mobile/coarse-pointer navigation controls: at least 44px. Compact affects work chrome, never stored dashboard geometry.
- Tables: right-align numeric columns and preserve readable headers; dense tables need independently scrollable containers. Further table normalization is backlog, not completed here.
- Charts retain their existing ECharts/data formatting contract. Category distinction must include labels/tooltips, not only color; no animation added to chart updates by this slice.

## Icons

Continue installed `lucide-react`, named imports only. Navigation and toolbar icons use 18px with 1.75 stroke; breadcrumb arrows 14px; brand 24px. Use inherited currentColor. Decorative icons must not replace text labels; icon-only buttons need action-specific accessible names. Chart-type previews may remain custom visual thumbnails, distinct from application action icons. Do not dynamically import the entire icon set.

## Keyboard and interaction

- First focusable shell affordance: “跳到工作区”, moving focus to the named main landmark without changing the route or active report.
- Existing Ctrl/Cmd+K opens authorized catalog search. ArrowDown/ArrowUp cycle input and result links; Home/End work across links but remain text-editing keys in the input. Tab and Enter retain native behavior. Escape returns to input and closes results. IME/modifier keys are not intercepted.
- Search uses actual links and navigation semantics, not a falsely declared combobox/listbox. Results are still supplied from the permission-filtered publication catalog.
- Focus-visible rings use the semantic accent with 2px outline and 3px offset. The skip target is programmatically focusable, not an extra tab stop.
- Loading, disabled, error and empty states must remain explicit text/semantics. Do not remove existing errors to achieve cleaner screenshots.
- Reduced-motion disables transitions/animations in application rail, toolbar and exploration controls only. Authored dashboard animation remains under its own contract.

## Incremental adoption and validation

1. Implement a bounded facade/consumer change.
2. Run ESLint, both TypeScript checks, frontend production build, targeted unit/API tests.
3. Use an owned synthetic SQLite fixture for real browser checks at 1440/1366/375px; include keyboard interaction, no root overflow, light/dark and reduced-motion as relevant.
4. Inspect actual screenshots and retain evidence before any completion claim or dev promotion.
5. Measure production JS/CSS changes; no claimed performance improvement without measurement.

This slice adds `search-keyboard.test.ts` and an opt-in `scripts/browser-ui-foundation.py`. The script can run a separate baseline checkout with `CC_UI_SOURCE_ROOT` and write comparison images to `CC_UI_EVIDENCE_DIR`. It uses an ephemeral generated fixture and does not inherit CC production settings.

### Verified results

- ESLint passed.
- Server and frontend TypeScript checks and Vite build passed.
- Keyboard helper unit tests: 3 passed. Full `test:ci`: 353 passed, 0 failed, 0 skipped.
- A native cloud run with Chromium 156.0.8078.79 and separately owned Fastify/SQLite fixtures passed actual 1440, 1366 and 375px baseline/candidate loads, layout/overflow, skip link, catalog arrows and Escape focus, comfortable and compact density, light/dark switches and reduced-motion checks; no page errors. See [browser evidence](docs/screenshots/2026-11-17/ui-foundation/README.md).
- Initial sandbox browser launch could not open the browser process socket. Native cloud verification above used the same candidate and real app, with invalid test cookies/loopback probe corrected; no sandbox failures counted as passes.

## Remaining work

Tokenize additional editor/filter/table consumers after catalog baseline. Complete contrast/axe and theme-state verification. Evaluate a selective Radix primitive against existing nested-overlay semantics. Create Storybook or equivalent isolated states after evaluating dependency/maintenance tradeoffs. Do not label these pending items as delivered.
