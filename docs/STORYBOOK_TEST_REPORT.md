# Isolated component catalog validation

Date: 2026-11-17. Base: integrated UI-quality baseline plus the scoped Storybook candidate. The isolated pilot used the tools evaluation baseline.
Executor: native Dot cloud execution, with actual Chromium launched from the desktop environment. No Work/Codex external delegation or purchased credits.

## Gates

- `npm ci`: passed with the combined Playwright, axe and Storybook lockfile (450 packages installed after scoped security remediation); ordinary application versions unchanged.
- ESLint: passed after excluding generated `web/storybook-static/` output, just as existing dist output is excluded. The initial run incorrectly linted generated vendor code; no product lint rules were relaxed.
- `npm run typecheck:storybook`: passed for catalog configuration, stories and imported production components.
- `npm run build`: passed, including server/web TypeScript checks and the existing Vite frontend build.
- `npm run test:ci`: 356 passed, 0 failed, 0 skipped after incorporating the viewer accessibility fixes. These are existing application regression tests, not proof that every new story interaction ran.
- `npm run build:storybook`: passed in the normal desktop execution environment with no source or runtime shim. A restricted tool-shell build initially failed at Node's `os.networkInterfaces()` metadata access; a scratch-only diagnostic fallback build was not used as final validation and is not shipped.
- Static catalog emits size warnings for its isolated ECharts/storybook bundles. They are development-catalog assets, not added to the application's entry point. Compared with the same app after the viewer accessibility fixes with an identical runtime environment, all production Vite JS/CSS paths and SHA-256s matched exactly. This measures emitted assets, not user performance.

## Browser checks

`scripts/storybook-smoke.py` is the real Chromium harness. It covers all 16 story renders plus disabled/loading states, filter input/reset, dialog open/reopen/cancel/confirm/Escape and focus restoration, dropdown selection, real ECharts canvas, real table rendering, zero target, and component-library interactions at 1440/1366/375 in light/dark themes.

Initial browser runs detected a transition timing bug in the story's synthetic `play` assertion: it checked dialog visibility during the existing entry animation, failed, and therefore never executed the close action. A targeted real-browser console trace identified the exact failing `toBeVisible()` assertion. The story now waits for visible state, exercises its explicit cancel button and waits for unmount; native Escape and focus restoration are tested separately by Playwright. Visual inspection of the first actual chart/table screenshots additionally found that these production renderers require a positioned parent; the initial catalog wrapper allowed them to escape their container. Dedicated relative chart/table frames and DOM containment assertions were added. The component-library test search term was corrected to the actual existing label 柱形 rather than assuming a 柱状 alias. Final normal-desktop Chromium rerun: **28 checks passed**, including all 16 stories, zero page errors and zero non-resource console errors. Ten genuine screenshots are saved in [the evidence directory](screenshots/2026-11-17/ui-component-catalog/), with [machine-readable results](screenshots/2026-11-17/ui-component-catalog/results.json). Chart/table screenshots were visually re-inspected after containment fixes; mobile dark/light and desktop library screenshots show the intended responsive layout. This is a new catalog, so no fabricated before screenshot is supplied.

## Limits

No customer data, database credentials, account impersonation, application login, connector request, report publication, permission bypass or public deployment is involved. Fixtures are visibly labelled synthetic. This catalog is not an end-to-end database compatibility test, full accessibility audit, full coverage of all chart types, or production performance result. Authenticated application flows remain separate.

## Dependency security gate

The initial four moderate dependency-chain findings blocked release. See [the remediation and compatibility evidence](security/STORYBOOK_DEPENDENCY_REMEDIATION.md). A clean ordinary install and full npm audit now report zero vulnerabilities; two exact docgen/glob ESM contract tests are enforced by `build:storybook`. Native post-remediation Storybook build and all 28 browser checks passed again. [Separate post-remediation screenshots/results](screenshots/2026-11-17/storybook-security/) show the actual catalog still running.

## Final integrated verification after dependency remediation

- Ordinary clean `npm ci` installed 450 packages; the full audit found **0** vulnerabilities at check time. The previous moderate chain and tested scoped resolution are recorded in [security notes](security/STORYBOOK_DEPENDENCY_REMEDIATION.md). The added ESM glob compatibility contract passed 2 checks.
- With the released viewer-accessibility source as the application base: full app CI **356** passed, Storybook typecheck/build and real Chromium **28** passed; latest story captures above are from this combination. The complete set of emitted application JS/CSS paths and hashes remained unchanged versus that same base. At that verification stage the hosted step built the catalog only; it did not execute the separate local Python Chromium harness. The subsequent Node hosted runtime gate is documented below.

## Node hosted runtime gate (subsequent task)

The workflow now invokes `npm run test:storybook` using its existing matching Chromium installation. The gate adds one filesystem-confinement unit test and four runtime checks covering dialog Escape/focus restoration, 375px light/dark component-library interactions and read-only HTTP boundaries. It does not run the Python 28-check suite in hosted CI and does not implement screenshot-diff baselines. [Reproduction and visual baseline proposal](STORYBOOK_HOSTED_GATE.md). Remote Actions status must be verified after push; local native validation is recorded separately.

Local native verification of this gate: clean install **450 packages**, full audit **0** vulnerabilities, application CI **356/356** plus runtime verification, docgen contract **2/2**, Storybook typecheck/build, static-file confinement **1/1**, and new Node Chromium catalog tests **4/4** passed. The tested browser is the explicitly selected system Chromium, not a claimed hosted Playwright binary run. [Three real captures and scoped results](screenshots/2026-11-17/catalog-hosted-gate/) were inspected. No production application source or dependency versions changed.
