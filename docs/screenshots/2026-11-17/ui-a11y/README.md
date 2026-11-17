# Targeted accessibility corrections

Synthetic manufacturing fixture only: generated customers, orders and metrics, not customer data. Browser captures are produced by the running React/Fastify application, not illustrations.

Source under verification: `98e54933c851215a2471ad8e4c189be23bd2b312`, based on QA candidate `2e83ef3d4748d61c25303b5466c18fd4ad71dc9c` plus focused accessibility corrections. This evidence directory concerns three findings, not whole-product WCAG certification.

## Changes

- Native catalog search has explicit keyboard instructions; expanded state belongs to the new disclosure button, not a plain textbox. Search still uses authorized catalog entries and native links.
- Reader action text uses an adjusted semantic light-theme blue. The dark palette is unchanged.
- Detail, matrix and parent-child grids are named, keyboard-focusable scroll regions only while their visible content overflows. Resize/content observers update this state; native arrow-key scrolling is retained. Authored report colors/configuration are not rewritten.
- The search disclosure icon is centered inside the density-sized control after screenshot inspection identified a top-aligned icon.

## Reproduction

Run `npm run ci`, build the application, then execute `python3 scripts/browser-ui-a11y.py` and `npm run test:ui`. The targeted script requires a system Chromium executable (`CC_BROWSER_CHROMIUM` optional). Node Playwright tests use the configured browser; the recorded environment uses system Chromium, not Playwright's matched browser binary. Both harnesses create isolated synthetic SQLite fixtures.

## Screenshot reading

`light-1440.jpg`, `light-1366.jpg`, `light-375.jpg` and corresponding `dark-*` captures show the published report and focused detail-grid scroll area. Light authored report content intentionally remains light inside dark workspace chrome. At 375px the existing fit-width overview remains scaled down; the visible “手机单列阅读” toggle is the separate reading mode. These images do not claim that a dense desktop canvas is readable without using that mode or zooming.

Previous baseline: [mobile viewer](../ui-quality/viewer-375.jpg), [desktop viewer](../ui-quality/viewer-1440.jpg), [baseline axe findings](../ui-quality/axe-viewer-baseline.json).

## Verification status

Exact centered-candidate run completed using Chromium 156.0.8078.79. Full CI: 356 passed, zero failed/skipped, including lint, both TypeScript checks, production build and native backend readiness verification. Node UI suite: 4 passed, 2 intentional authoring-at-non-desktop skips, zero failures. The targeted script passed light/dark × 1440/1366/375 checks with no page errors. Reader toggle contrast was 5.798:1 (light) and 6.014:1 (dark). Report response remained structurally identical after JSON parsing, including revision 1 and saved document.

Actual axe results are preserved in `axe-results.json`: no aria-allowed-attr or scrollable-region-focusable violations remain in the three tested viewer widths. The 375px viewer has no reported violations in this sampled state. Desktop viewer still reports color-contrast on nine shell-text selectors; this is **not** a zero-violations or full-compliance claim. Login/toolbar and dynamic content include manual-review/incomplete findings.

Inspected screenshots confirm centered search disclosure, visible reader toggle and focused grid outline, and preserved authored report palette in both workspace themes. No production data, secrets, cookies, or authorization state are included in this sanitized evidence.

## Scope and remaining checks

The targeted script verifies contrast for the reader toggle, disclosure semantics/keyboard behavior, actual overflowing-grid focus and scrolling, absence of document-level horizontal overflow, page errors, and unchanged full report response including revision. It exercises a detail-table fixture; it does not independently certify every matrix/parent-child interaction.

The Node UI suite records axe findings rather than treating every rule as a release gate. Its strict gate covers accessible names for selected controls. Passing tests must not be read as zero axe violations. Desktop shell text contrast and manual-review/incomplete findings remain tracked separately. Screen-reader testing and whole-product accessibility conformance are not claimed.
