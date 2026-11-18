# Textile published viewer credential verification

The legacy viewer and dashboard previews each use two synthetic accounts. This run used the repository's generated SQLite orders, Fastify backend and built frontend. The local candidate started at tree `cdf7b220906403882d617a65ec9cf1e6bcb35d42`. The verified seeder's SHA-256 is `78064352837dc14bfe60b5cf540359d61681426f79367e3f44a8108d516d21cd`.

## Backend verification

| Check | Observed result |
| --- | --- |
| `npm run ci`, Node 24.22.1 | ESLint, both TypeScript checks, Vite build, 383 tests passed with zero failures or skips, and real backend / built-asset readiness |
| Fresh seed and reseed of each preview | Both generated passwords matched the stored hashes. POSIX mode was 0600. The test checked process output, the service environment and the account database for plaintext. It also covered a legacy preview without a retrieval file and a busy or invalid credential destination. |
| Live `/api/auth/login` and `/api/publications` in both modes | `review_admin` signed in as editor and `review_viewer` as viewer. The publications API returned `canWork` only for the editor. The three menus retained 3, 3 and 4 published pages. After reseeding, both previous passwords and both previous sessions received HTTP 401. |
| Published queries for `REVIEW-FICTION-001` | The order table narrowed from 16 rows to 2. The dashboard's distinct order count and its order table each narrowed from 8 to 1. |

The [CI regression](../../../../../server/test/viewer-review-credentials.test.ts) exercises both normal seeder entry points in a disposable source copy. The [desktop runner](verify.mjs) starts the actual server on a reserved loopback port and reads passwords from the private file. Its `--backend-only` mode also runs without a browser.

## Chromium capture

The first restricted shell launch aborted before navigation. The cloud desktop rerun passed in native Chromium 156.0.8078.79 (1440 × 1000) after signing in as the fixture viewer with the rotated credentials. The actual legacy table narrowed from 16 rows to 2; the dashboard KPI and order table narrowed from 8 to 1. Neither flow had browser or API errors.

- [Legacy published orders after filtering](viewer-orders-filtered-1440.jpg)
- [Textile dashboard before applying the filter](textile-dashboard-1440.jpg)
- [Textile dashboard after applying the filter](textile-dashboard-filtered-1440.jpg)

From the checkout root on the cloud desktop, run the following commands with Node 24.10 or newer and the project's installed dependencies.

```bash
npm run build
node docs/screenshots/2026-11-18/next/textile-viewer-credentials/verify.mjs
```

The runner starts a fresh Chromium profile, signs in through the login form, opens both published views from the menu and filters each to `REVIEW-FICTION-001`. It saves `viewer-orders-filtered-1440.jpg`, `textile-dashboard-1440.jpg` and `textile-dashboard-filtered-1440.jpg` in this directory after all assertions pass. The viewport is 1440 × 1000. A run with `--backend-only` leaves this directory alone.

Only disposable synthetic data was used. The existing high-severity picomatch audit continues to block promotion to `dev`.
