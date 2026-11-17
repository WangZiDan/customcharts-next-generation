# P1-02 · opt-in Chromium regression

Status: **passed twice** on the integrated candidate in the Dot cloud desktop, with Chromium 156.0.8078.79 and Playwright 1.62.0. The original Codex task created the harness; Dot corrected selectors and ran the browser. No Work, extra Credits or hosted browser service.

## Run locally

Prerequisites: existing Node 24.10+ project toolchain, Python 3, installed Microsoft Python Playwright and a system Chromium executable. This task reused environment-provided Playwright 1.62.0 (`Microsoft/playwright-python` package metadata) and `/usr/bin/chromium`; it installed no Python/browser dependency and added no npm dependency. Existing npm lockfile resolutions were checked against `registry.npmjs.org`. No automatic browser download or hosted CI integration is added.

```sh
npm ci --cache=/tmp/cc-github-npm-cache
npm run build
npm run test:browser
```

If Chromium is elsewhere, set `CC_BROWSER_CHROMIUM` to its executable. Use an isolated local development environment that permits Chromium's local process sockets. The harness launches headless Chromium with Playwright's container-compatible sandbox setting; it must not be pointed at production. It accepts no server URL or existing profile.

The runner creates a fresh temporary manufacturing fixture, strips inherited `CC_*` and dedicated database test settings, chooses a loopback port, starts the real backend and serves the real built frontend. Browser requests outside that exact loopback origin are blocked and fail the run. The seeder's optional directory argument must point to an existing, empty, non-symlink directory; normal manual seeding keeps its existing default. Generated databases, envfile and browser context are disposable. The owned backend is terminated before fixture cleanup on success/failure.

## Actual Chromium assertions

- Log in through the UI; repeatedly edit an existing monthly-sales chart description and check the final persisted value.
- Create exactly one empty column chart; move it twice right and once down, checking the saved +8/+4 coordinates.
- Interrupt draft PUT requests, require the visible save-failure state and unchanged backend name; restore requests and require a subsequent edit to save.
- Rename the products table in the model UI and check persisted model metadata.
- Close the browser context, log in in a fresh context, and verify chart, layout, model and dashboard name survive reopening.
- At 390×844, require the editor to fit the viewport and its inspector to open/close.
- Reject uncaught page errors and unexpected non-loopback page requests.

UI actions perform every edit; authenticated read-only API calls check persisted state independently. There are no unconditional sleeps between browser actions: locators and save-state expectations wait for specific outcomes. The short startup polling delay applies only to owned backend readiness.

This first increment does not bind data to the newly created chart, assert rendered ECharts values, change model relationships/measures, test drag gestures, certify published/mobile viewing, test other browser engines, or connect to external database services. Those remain follow-up coverage. The observed selector ambiguities in Chromium were corrected; two clean runs are evidence, not a guarantee of stability across all environments.

## Evidence and historical execution limit

Each run prints a unique `/tmp/customcharts-browser-evidence-*` directory containing `result.json` (phase, checks, status and failure stack). A failure after page creation also captures `failure.txt` and `failure.png`, only from the disposable synthetic UI. No cookies, storage state, request headers or database snapshots are exported. Evidence stays outside git; remove it locally when no longer needed. Exit status is nonzero on failure; startup failures must never count as passed browser tests.

Observed in this task:

- `npm ci --cache=/tmp/cc-github-npm-cache`: success, 355 packages installed from the existing lockfile.
- `npm run ci`: success; lint, both workspace typechecks and Vite build; 40 local test files, 214 passed, 0 failed/skipped; real backend/SQLite/static-assets runtime check passed.
- Synthetic manufacturing seeding and owned backend readiness: passed before Chromium launch.
- Actual `/usr/bin/chromium` launch: failed before any page or assertion ran. Runtime diagnostic: `FATAL:chrome/browser/process_singleton_posix.cc:297 ... socket() failed: Operation not permitted (1)`; process exited SIGABRT. An explicit escalated retry requesting local Chromium process sockets failed identically. This was a runtime environment restriction, not an automatic approval-review rejection and not a discovered application bug.
- First harness setup attempt used an invalid session-cookie name; corrected to `cc_session_browserqa`. No product change was required.
- Lint/build and tracked-file checks rerun after implementation; Python source syntax checked. External SQL Server/MySQL/PostgreSQL tests and dependency audit were not run for this increment.

Resolution: use the normal cloud desktop terminal to run the same project harness without changing machine security settings. Dot scoped the chart-description selector to a textbox and selected the visible model workflow action. Then run twice on the integrated candidate; both runs passed all seven checks. A successful run also saves local before/reopen/narrow viewport images. See [reviewed real browser evidence](screenshots/2026-11-17/next/browser-regression/README.md). The original shell-level socket restriction is historical and does not imply an application failure.
