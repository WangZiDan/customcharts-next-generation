# Repository-native UI quality checks

This complements (does not remove) `npm run test:browser` and the existing Node integration tests.

## Run safely

```sh
npm ci
npm run build
npx --no-install playwright install chromium
npm run test:ui
```

Node 24.10+ is required by the application. `@playwright/test` is pinned to 1.65.1 and `@axe-core/playwright` to 4.14.0, both development-only. No service account, paid browser service or production database is required. The runner generates synthetic manufacturing data in a fresh owned temporary directory, launches its own loopback Fastify instance, checks readiness, and removes only its own fixture after teardown. It never reuses an arbitrary running server or inherited `CC_*` configuration.

If browser download is unavailable, explicitly set `CC_BROWSER_CHROMIUM` to an installed trusted Chromium executable. This is a fallback rather than proof of compatibility with Playwright's pinned browser; the JSON result records browser version and source. Browser binary installation may require system libraries on a fresh Linux machine.

## Evidence

JSON report and screenshots are generated beneath `.tmp/ui-test-results/`. Auth storage state, traces and videos are not written. Test accounts and report values are synthetic. Review screenshots before copying a selected set into `docs/screenshots/<date>/<task>/`; generated screenshots do not by themselves constitute visual regression assertions.

Tests assert real DOM state and persistence, reject page exceptions, console errors and unexpected external browser requests, and exercise widths 1440, 1366 and 375. Creation/binding/reopen currently runs at desktop only; responsive authoring coverage remains separate in the existing Python suite.

Axe scans record all violations and incomplete checks for WCAG 2 A/AA and WCAG 2.1 AA. A limited strict guard enforces button names, input labels, select names and image alternatives in the scanned login/viewer states. Remaining baseline findings are not a pass or a WCAG certification. Keyboard/screen-reader usability, semantic chart alternatives and human review remain required. Do not suppress findings globally to obtain a green build.

## Licensing

- Playwright: Apache-2.0, preserve license and applicable notices.
- axe-core and @axe-core/playwright: MPL-2.0, preserve notices and comply with covered-file source obligations when redistributing/modifying.
- Neither package is imported by application runtime code. Browser binary notices are separate from npm package licenses.

## Deliberately unclaimed

This initial slice does not certify external SQL Server/MySQL/PostgreSQL instances, all button/CustomerId navigation scenarios, complete chart linkage, all editor accessibility states, screenshot pixel baselines or full WCAG compliance. Those need dedicated cases and actual execution, not inferred pass status.
