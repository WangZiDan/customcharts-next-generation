# Authentication visible-label focus

## Evidence and bounded fix

The requested login-artwork review found that artwork already has `aria-hidden`, global reduced-motion styling exists, and errors already use `role="alert"`. No decorative-art fix or compliance claim is invented.

An adjacent concrete interaction gap was found: login/setup field captions were plain `span` content in the existing Field component. Inputs had correct `aria-label` names but clicking the visible captions did not focus them. This matters for pointer/touch activation and is separate from the earlier accessible-name work.

Only `web/src/auth.tsx` changes product behavior: native labels link to React `useId`-derived input IDs, including optional display name and password confirmation in first-run setup. Existing aria-label strings, autocomplete, password input types, submit/error flow and authentication services are unchanged. Shared Field, charts and viewers are not altered. No dependency or stylesheet change.

## Validation scope

- Unit tests render both login and setup branches and assert one native label per named input, unique IDs and unchanged autocomplete.
- `login-labels.spec.mjs` runs against real Fastify/SQLite at 1440/1366/375. Before capture uses an independent unmodified `9800872d5781d8da51f56ad53c18b04829b661ad` worktree and asserts that clicking each visible caption does NOT focus the field. Initial autofocus is explicitly moved away before every check.
- Candidate tests click actual captions, assert focus and accessible names, check no horizontal overflow, scan login with axe, then authenticate using a synthetic existing viewer account via keyboard.
- The test fixture's first-run mode creates a **new throwaway platform SQLite directory**, not a real account/database. It verifies all four caption clicks, existing mismatch alert, no account created on mismatch, and successful corrected setup. Fixture cleanup removes the synthetic account/database.
- Screenshots are taken before entering credentials; no secrets are put in screenshots or results. Login artwork axe incomplete findings remain manual review, not silently treated as passes. No screen-reader certification or all-product accessibility claim.

2026-11-17 native verification: all 378 Node tests, lint, web/server types, production build and runtime readiness PASS. Baseline 6/6 confirms the original label-click gap; changed 6/6 real browser tests PASS (19.3 seconds). Three full login axe scans have zero violations; incomplete rule IDs/targets remain explicitly recorded. [Screenshots and provenance](screenshots/2026-11-17/login-labels/README.md). Hosted tests and promotion are separate release gates.
