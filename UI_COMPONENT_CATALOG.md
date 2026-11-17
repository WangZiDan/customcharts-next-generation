# CustomCharts UI component catalog

## Purpose and isolation

The local Storybook catalog imports actual product React components, not replicas or screenshots. All fixture rows are clearly labelled synthetic. It does not log in, query a business database, save dashboards, publish reports or grant permissions. Component tests complement, not replace, authenticated end-to-end tests.

Storybook and `@storybook/react-vite` are development-only, pinned to 10.6.7. React 19 and Vite 8 are included in the adapter's published peer ranges. No Tailwind, Motion, Magic UI, Radix replacement, or additional production UI library is introduced by this change. The existing Lucide and ECharts implementations remain authoritative.

## Commands

From the repository root, using the documented Node 24 runtime:

```sh
npm ci
npm run storybook
# Local-only development URL: http://127.0.0.1:6006
npm run typecheck:storybook
npm run build:storybook
# After installing the existing Playwright Chromium binary:
npm run test:storybook
```

`web/storybook-static/` is disposable generated output and is ignored by Git. Do not deploy it with the application or expose it as a public route. Telemetry is disabled in the config and command flags. The catalog removes the inherited Vite API proxy.

## Current inventory

| Group | Imported implementation | Covered examples / interactions |
|---|---|---|
| Buttons | `web/src/ui.tsx` Button | Primary, disabled, loading and four variants; actual Lucide icon |
| Filters / inputs | `Select`, `TextInput`, `Toggle` | Local input, selection, disabled filter state; executable `play` assertion for selection |
| Dialog | `Modal`, `Button`, `TextInput` | Open, cancel, confirm, Escape; executable `play` assertion for cancel |
| Navigation | `Segmented`, `Dropdown`, `MenuItem` | Section selection, menu action, disabled menu item; local component state only |
| Layout / component library | `editor/ComponentLibrary.tsx` | Actual categories, search, insert-selection feedback, responsive two-column presentation; anonymous favorites intentionally disabled |
| Charts | `visuals/EChart.tsx` | Actual ECharts canvas with fixed synthetic category series, static text equivalent, animation disabled |
| KPI cards | `ProgressCard`, `TrendKpi` | Normal actual/target, zero target boundary, trend with missing value; same rendering/calculation code as product |
| Tables | `visuals/Grid.tsx` TableVisual | Populated, null/negative boundary values, empty, header sorting; explicit isolated VisualHost |
| Empty state | `ui.tsx` Empty | No results guidance |

Use the toolbar's `theme` selector for light/dark workspace and visual states. Resize the actual browser to 1440, 1366 and 375 CSS pixels; do not claim a scaled image is responsive testing. The catalog wrapper supplies only presentation scaffolding, not a new design system.

## Adding a story

1. Import the product implementation. Keep network-dependent page integration in end-to-end tests rather than fabricating authentication.
2. Define deterministic, labelled synthetic fixtures and relevant empty/error/loading/disabled/boundary states.
3. Use the smallest explicitly typed context necessary. No tokens, production addresses, customer records or unrestricted API mocks.
4. Add an executable `play` interaction where relevant. A successful static build does not prove these interactions were run.
5. Typecheck, build, inspect in a real browser, capture evidence and record failures honestly. Reuse screenshots under `docs/screenshots/` with task/date names.

## Scope limitations

This first catalog covers representative states of the eight requested component categories. It does not yet enumerate every chart type or every editor workflow. The ColumnChart story tests the ECharts renderer, not SQL generation. KPI/table fixtures test rendering, not connector compatibility. Navigation is local component state, not permission-checked report parameter transfer. Those require the application's independent browser/integration suites.

## Dependency guard

`npm run build:storybook` first runs `test:storybook-dependencies`, which validates the narrowly pinned, patched docgen/glob API. The full audit includes development tooling. See [security remediation](docs/security/STORYBOOK_DEPENDENCY_REMEDIATION.md); do not remove the scoped override without a compatible upstream replacement and repeat validation.

## Hosted runtime smoke

The UI quality workflow now builds and then executes the Node catalog smoke on its existing Chromium installation: dialog Escape/focus/reopen, 375px library search and overflow in both themes, and read-only static-server boundary checks. It keeps the broader local Python suite unchanged. See [hosted gate scope and future visual baseline plan](docs/STORYBOOK_HOSTED_GATE.md); screenshots alone are not pixel-diff assertions.
