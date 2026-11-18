# Smart Analysis for a restricted designer

The reviewed base is local commit `730f401865b145ca2a4196a68ffbce57a2361717`, tree `66b2740bc372d06bb47963253792091dcb923861`. The earlier `abcc796` browser trace recorded a 403 from the automatic common-columns GET. Its pre-fix FieldsPane and the reviewed base have the same Git blob, `10c3ddce83d115f9db2386605c3581ecea13cf0e`.

FieldsPane now checks the signed-in user's global editor role before refreshing source-wide technical column flags. A viewer with design permission uses the flags in the saved, permission-filtered model. The regression signs in with the existing manufacturing seeder's per-run credentials. It configures the department grant and the saved sales-page filter through the admin API, then opens the fixture's business SQLite file read-only for the reference query.

## Locally verified on Node 24.22.1

| Check | Observed result |
| --- | --- |
| `npm run ci` | ESLint, both TypeScript checks, Vite build, 383 tests passed with zero failures or skips, and backend/SQLite/built-asset readiness passed. The checkout used a separate copy of the existing installation with an identical lockfile. |
| Independent sales query | The SQLite query grouped order-line net cents by order month for department 1 and order IDs up to 2000. It returned 11 months. Removing each constraint produced a distinguishable control result. |
| Smart Analysis | The HTTP response reported `local-rules`. Its min, max, mean, first and last values, change, percentage and MAD candidates matched the independent result. January was ¥4,445,272.37, November was ¥1,228,249.86 and the change was −¥3,217,022.51. January, June and November were the three candidates for review. |
| Scoped reads and writes | The design-capable viewer received only the sales page and a model with the denied finance column removed. Analysis left the owner's complete draft intact. Inserting the suggested line in the saved draft, querying its preview and reversing the edit via HTTP preserved the owner's model, other pages and entire publication. All 11 saved-preview rows matched SQLite. |
| Direct authorization | The global editor received 200 for source common columns. The restricted designer received 403 for common columns, finance-page analysis and publishing. The ordinary viewer could read the publication and received 403 for draft reads, draft writes, saved preview and analysis. |

Reproduce the local checks from the checkout root with the locked project dependencies installed.

```sh
npm run ci
npm run test:ui -- smart-analysis.spec.mjs --project=chromium-1440 --grep 'SQLite analysis'
```

The second command uses Playwright's HTTP client and runs without launching a browser. The local API checks and the two browser cases live in the same native suite. [Smart Analysis regressions](../../../../../scripts/ui-tests/smart-analysis.spec.mjs)

## Browser evidence · completed on the cloud desktop

The first restricted shell launch aborted before navigation. The native desktop run subsequently passed **9 / 9** tests (no skips) in Chromium 156.0.8078.79. It covered three cases at each of 1440, 1366 and 375px: scoped HTTP flows, the restricted designer’s actual chart insertion/preview/undo, and the global editor’s automatic and manual metadata refresh. A restricted designer triggered no source-wide common-columns request through the UI; the backend permission remains unchanged. All six genuine captures below are JPEG encodings of the original PNGs at the original size.

| Width | Analysis | Saved preview |
| --- | --- | --- |
| 1440 | [Result](scoped-analysis-1440.jpg) | [Preview](saved-chart-preview-1440.jpg) |
| 1366 | [Result](scoped-analysis-1366.jpg) | [Preview](saved-chart-preview-1366.jpg) |
| 375 | [Result](scoped-analysis-375.jpg) | [Preview](saved-chart-preview-375.jpg) |

Run the following command on the Dot desktop. It builds this checkout, starts its own loopback fixtures and exercises the corrected designer flow and manual editor metadata refresh at 1440, 1366 and 375 pixels. For each width, the designer case reloads the saved chart in the selected viewport and reconciles its real query with SQLite. After all cases pass, the script collects the analysis dialog and saved-preview PNGs in a fresh ignored `.tmp/smart-analysis-desktop.*` directory for visual inspection. [Desktop runner](run-desktop.sh)

```sh
bash docs/screenshots/2026-11-18/next/smart-analysis-scope/run-desktop.sh
```
