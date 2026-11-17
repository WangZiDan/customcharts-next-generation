# UI5-01 · Desktop library drag insertion

## Scope

Native HTML desktop drag from the existing component library creates one new selected component at the drop position, using the canvas's existing scale conversion and editor history. Dropping over an existing component never changes that object's type, wells, filters or style. Field-to-visual and field-well dragging remain separate. Native button click, Enter/Space and touch click insertion remain available. No saved-schema changes, dependencies, network/ACL changes or templates.

Only internal typed component drag state is consumed, never external text/files. The store validates an own known visual type, finite in-page position and positive finite canvas dimensions. Default component dimensions are preserved on normal canvases; dropped objects shrink only to fit tiny canvases, with grid placement clamped inside edges. Invalid/outside drops do not insert. Source dragend clears state; canvas dragend clears highlights, including Escape cancellation.

## Automated tests

`npm run ci` covers native library handler start/end, no insertion before drop, unknown/prototype types, invalid/outside/nonfinite positions, center and tiny edge placement, selection, preservation of existing visual config, history undo/redo and JSON persistence. Existing field and business integration tests remain in aggregate CI. Native browser pointer behavior is a separate acceptance gate, not substituted by these unit handler checks.

## Reproducible browser acceptance

1. `node --disable-warning=ExperimentalWarning scripts/seed-manufacturing-review.ts --library-drag` once in a fresh checkout.
2. `node --env-file=.tmp/library-drag-review/.env server/src/index.ts` serves built web assets on **8807**. Synthetic accounts and credentials are printed by the generator. Use manufacturing_admin.
3. Open report `r_manufacturing_review` in the editor. Existing business fixtures unchanged, synthetic only.
4. Native mouse drag `[data-component-type="card"]` into `.canvas-page`. Assert one selected new object, expected centered/clamped page-coordinate position. Drag onto an existing `[data-visual]`: a second object is created; original object's bindings stay unchanged.
5. Undo/redo once each, save/reload and verify retained object IDs/type/coordinates. Drag outside canvas and Escape during drag: no object added. Click or Enter library button still inserts.
6. Repeat at non-default zoom, edge position, empty and tiny canvas. At 1440 and 1366 desktop widths inspect actual layout; at 375 check click/touch alternative without claiming native desktop drag on mobile.
7. Drag an existing field onto a visual and into a well, confirming normal binding remains functional.

[Native Chromium evidence](screenshots/2026-11-17/next/library-drag/README.md) is archived. GitHub CI and dev promotion remain independent gates. Do not treat this slice as templates/multi-select/grouping or full Stage 5 completion.
