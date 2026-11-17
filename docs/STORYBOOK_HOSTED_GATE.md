# Executable hosted component-catalog gate

## What this change adds

The existing `UI quality` workflow previously built Storybook but only executed the application browser specs. It now runs `npm run test:storybook` after the existing matching Playwright Chromium installation. No dependency, paid service, new infrastructure or public deployment is introduced.

The Node Playwright catalog suite runs against the **actual built** `web/storybook-static` files. Its worker owns a temporary loopback HTTP server bound to `127.0.0.1` on an OS-assigned port and closes it afterwards. The server has no application API, database, SPA fallback, directory listing or write routes; decoded paths and real filesystem targets must remain inside the build root. A path-resolution unit test covers traversal, malformed encodings, NUL, backslashes and escaping symlinks. HTTP browser checks verify missing/private paths and POST rejection.

Runtime checks:

- Actual existing dialog story finishes its `play` interaction; open, native keyboard Escape, focus restoration, reopen and cancel.
- Real component-library search and selection at 375 CSS pixels in light and dark themes, with a horizontal overflow assertion.
- Browser exceptions, console errors (including caught story-play failures) and external network attempts fail the tests.
- Runtime metadata and real screenshots are written to `.tmp/catalog-test-results`. This is distinct from authenticated application screenshots and SQL compatibility evidence.

The original Python 28-check catalog suite remains available unchanged. The smaller Node suite is a deterministic hosted gate, not a claim to have run the Python suite in GitHub Actions.

## Local reproduction

```sh
npm ci
npm run typecheck:storybook
npm run build:storybook
npx --no-install playwright install chromium
npm run test:storybook
```

Existing local environments may explicitly set `CC_BROWSER_CHROMIUM` to a system Chromium path. The workflow does not set that override and uses the lockfile-matched Playwright browser. Local system-browser results and hosted results must be recorded separately. A local pass does not prove a remote Actions run has finished.

## Visual baseline proposal: not implemented

This change captures actual screenshots but **does not** add pixel-diff regression assertions. Do not describe the captures as verified visual baselines.

For a future visual-diff gate:

1. Pin one supported Playwright browser/container version, OS image digest and font package set, alongside existing Node and lockfile pins. A hosted runner label alone is not a complete rendering environment pin.
2. Fix viewport, device scale, locale, timezone, color scheme, reduced motion and synthetic fixture IDs/data. Disable only known decorative animation; wait for fonts and real chart rendering rather than hiding failures with arbitrary long sleeps.
3. Generate the initial screenshots by running the real built catalog in that exact environment. Inspect them, review a PR, and store approved snapshots and runtime provenance. Never fabricate initial baselines or auto-approve all images on first failure.
4. Use Playwright `toHaveScreenshot` for selected stable components, with narrowly justified pixel tolerances. Keep exact text/interaction assertions separately. Upload reviewed expected/actual/diff artifacts only for clearly synthetic content under a defined retention policy.
5. Baseline changes require an intentional review; renderer/browser/font upgrades regenerate through the same controlled process. Do not accept snapshots captured on an unrelated developer machine as equivalent.

No `--update-snapshots`, empty-baseline auto-acceptance, or unverified cross-machine pixel thresholds are introduced here.

The exact integrated source after the navigation contrast correction also passed 360 application checks, normal catalog typecheck/build, two dependency contract checks, the static confinement unit check and four real catalog browser checks (3.0 seconds on local Chromium). [Integrated evidence](screenshots/2026-11-17/catalog-hosted-gate/results.json). Hosted job outcomes are independently verified on the corresponding GitHub commit, not inferred from this local run.
