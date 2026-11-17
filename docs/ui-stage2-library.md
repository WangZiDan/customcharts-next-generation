# Stage 2 · Designer component library

Status: implemented locally on `ai/continuous-optimization`, based on clean `64baeaa75aacc8cf69c278a7a9d5322aedd3934b` (tree `c71f940ee32ca6c1d2d3234b57a77e9f43866daa`). Automated local checks passed. Native desktop Chromium checks passed; [matched before/after screenshots](screenshots/2026-11-17/next/ui-stage2-library/README.md).

## Actual behavior and scope

- `web/src/editor/ComponentLibrary.tsx` and `component-library.ts`: searchable, categorized insertion library for the 25 existing renderer types. Categories are charts, metric cards (including gauge), tables, controls (slicer), and content. Search matches Chinese labels, internal English type names and category words; whitespace-separated terms must all match. Zero-result guidance is explicit. Miniature existing `VisualIcon` drawings are marked as type illustrations, never fabricated business data. Field-role hints come from the shared well definitions.
- `web/src/editor/Editor.tsx`: left component library / page-and-layer switcher, existing center canvas, existing right data / build / format inspector. Insertion calls the existing `addVisual` and opens the build inspector. A selected chart is never converted by a library action. The previous four insertion shortcuts were removed; the single `组件与图层` toolbar control opens/closes the left panel. Existing `StudioOutline` remains mounted, preserving its search and collapsed pages while switching tabs. On narrow screens opening one side panel closes the other; both remain accessible by toolbar/footer.
- `web/src/editor/VizPane.tsx`: selected-object type conversion is now a labeled native select, separate from insertion. Field wells, relationship selection, sorting, link/multi-selection properties and formatting retain their existing logic. The right pane no longer repeats the insertion gallery.
- `web/src/styles/next-studio.css`: scrollable library, readable type names and field-role hints, focus outlines, existing theme tokens and responsive overlays. Desktop library is 250px wide; <=900px uses a bounded overlay. Native buttons support pointer, Enter and Space; the type select supports keyboard navigation. The authored canvas continues to scale, not reflow into mobile cards.

React 19/TypeScript/Vite/Fastify, model/query/permissions, renderer implementations, saved document schema, autosave, undo/redo, field drag/drop, canvas movement and coordinates are unchanged. New objects begin empty and show actual existing renderer guidance until configured. No independent insertion or storage mechanism is introduced. Panel visibility is session UI state, as before; saved canvas layout continues through the existing store.

## Local evidence

- `npm run ci`: exit 0; ESLint, both TypeScript projects, Vite production build, **261 tests passed, 0 failed/skipped**, real local backend/SQLite readiness and built asset/API checks. Log `/tmp/customcharts-stage2-ci.log` is transient and not committed.
- `server/test/component-library.test.ts`: eligible renderer allowlist/category/search, rendered library controls invoking the real editor store, preserving selected object's bindings, inserting distinct objects, undo/redo and JSON persistence compatibility.
- `server/test/viz-actions.test.ts`: updated from old dual-mode gallery expectations to the explicit selected-object type control, no insertion in inspector, and link property mode.
- `scripts/browser-regression.py`: Python AST syntax checked. New opt-in browser mode is authored but **not executed** in this restricted shell. The default editor mode deliberately uses `insert_component(page, 'columnClustered')` instead of the removed `新建视觉对象` shortcut. Existing navigation and connection modes remain available.

## Parent browser / screenshot run

Use the same native-desktop Chromium environment as Stage 1, from this exact checkout after recording `git rev-parse HEAD HEAD^{tree}`:

```sh
npm run build
CC_BROWSER_LIBRARY_TEST=1 npm run test:browser
npm run test:browser
```

Set `CC_BROWSER_CHROMIUM` to the existing Chromium executable only if discovery requires it. Do not download another browser. The script creates its own disposable synthetic fixture, loopback server, isolated admin context and evidence directory; it never inherits a production platform store. The first command tests library behavior; the second checks the deliberately adapted default editor flow (description, insertion, keyboard movement, failed save/recovery, model edit and fresh-context persistence).

The library mode checks the exact 25-type allowlist, empty search, English search, Enter insertion with an existing selected chart, unchanged existing visual bindings, persisted undo/redo, click insertion of card/table/slicer, fresh authenticated context persistence and viewport access at **1440×900, 1366×768 and 375×844**. It fails on page errors or non-loopback browser requests. Expected artifacts: `library-1440.jpg`, `library-1366.jpg`, `library-375.jpg`, corresponding `inspector-*.jpg`, and `result.json` in the printed temporary evidence directory. The parent executed this sequence successfully and archived reviewed images.

For matched before/after evidence, run baseline and candidate against equivalent isolated synthetic fixture copies and identical viewport/page/theme. Capture the full designer, search results and inserted selected object/inspector. Manually verify field drag/drop onto the new chart and existing wells, real bound rendering, text/flow editing, parent-child relationship configuration, layer selection, resize/drag persistence after reload, dark theme and keyboard panel access. At 375px, open the library, switch to layers, close it, and open data/build/style from the footer; confirm usable scroll and canvas access rather than checking only root width. Do not claim these additional manual checks based on the automated suite.

## Deferred explicitly

Template creation/import, additional renderers (heatmap/bubble/radar/waterfall/etc.), new KPI semantics, button/event actions, new permissions/query behavior, drag-to-insert library tiles, and component favorites/recent are deferred. Existing field drag/drop remains unchanged. No placeholder template/import/action tiles or unsupported renderers appear in this library. Later phases must reuse the current authorization and navigation boundaries described in `ui-design-research.md`.
