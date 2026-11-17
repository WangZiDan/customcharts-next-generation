# Storybook development dependency remediation

Date: 2026-11-17. Scope: local component-development tooling only.

## Finding

A full (including development packages) npm audit of Storybook 10.6.7 reported four moderate dependency-chain entries: the React Vite adapter, its `@joshwooding/vite-plugin-react-docgen-typescript@0.7.0`, nested `glob@13.0.7`, and `minimatch@10.2.6`. These entries represent two underlying advisories, not four independent application exploits:

- [GHSA-3g3m-2fjr-6pw4](https://github.com/advisories/GHSA-3g3m-2fjr-6pw4): Glob AbortSignal cancellation bypass, affected versions 9.0.0 through 14.0.1.
- [GHSA-g3hv-75wg-m249](https://github.com/advisories/GHSA-g3hv-75wg-m249): minimatch globparts denial of service, affected versions 7.0.0 through versions below 11.0.1.

Release was held rather than suppressing findings or treating a high-only threshold as a full pass. `npm audit fix --force` was not used: its suggested Storybook 8 downgrade would not preserve the evaluated toolchain.

## Narrow fix and compatibility evidence

The root package manifest overrides only the docgen plugin's `glob` edge to **14.0.6**. This reuses the patched glob version already present elsewhere in the locked dependency graph; its existing compatible `minimatch@11.0.8` resolution is retained. The three obsolete nested entries (glob, minimatch and path-scurry) are removed by regenerated lock resolution. Application dependency versions are unchanged. This crosses glob's declared major range deliberately and narrowly, with the following compatibility checks rather than a blanket global override:

- The actual plugin implementation imports `globSync` and calls it with a pattern string and `{ absolute: true, cwd, ignore, nodir: true }`.
- Official glob 13.0.1 and 14.0.6 tarball declarations retain the same overloads for that API. Glob 14.0.6 supports the project's Node 24 runtime.
- `scripts/storybook-dependencies.test.mjs` resolves glob from the installed plugin, verifies the exact pin, and exercises its actual **ESM export** with absolute paths, ignored subdirectories, globstars, braces, Unicode filenames, directory exclusion and no matches.
- `npm run build:storybook` now runs this contract before building the catalog.

The alternate plugin 0.9.1 replaces glob with tinyglobby, but its published TypeScript peer range excludes the project's current TypeScript 7.0.x. It was rejected rather than forcing an incompatible peer graph or changing TypeScript to accommodate an unrelated tool.

Primary package evidence: [glob 14.0.6 metadata](https://registry.npmjs.org/glob/14.0.6), [plugin 0.7.0 metadata](https://registry.npmjs.org/@joshwooding/vite-plugin-react-docgen-typescript/0.7.0), [plugin 0.9.1 metadata](https://registry.npmjs.org/@joshwooding/vite-plugin-react-docgen-typescript/0.9.1), [upstream glob API](https://github.com/isaacs/node-glob).

## Verified checks

- Clean ordinary `npm ci`: passed, 450 packages installed, no force/legacy-peer-deps/audit suppression.
- Full `npm audit --json`: **0 vulnerabilities in all severities**. [Recorded machine-readable result](storybook-dependency-audit.json).
- Dependency contract: 2 passed, 0 failed.
- ESLint, Storybook TypeScript checks, application build: passed.
- Application tests: 353 passed, 0 failed, 0 skipped.
- Post-remediation native Storybook build: passed, including the two dependency contract tests. Real Chromium rerun: **28 checks passed**, no page/console errors; 1440/1366/375 light/dark component-library checks included. [Post-remediation browser evidence](../screenshots/2026-11-17/storybook-security/) is separate from business workflow evidence.

The npm audit result is a point-in-time advisory check, not a guarantee that dependencies have no unknown vulnerabilities. The catalog remains local-only and synthetic; no production deployment or database access is implied.

## Maintenance / rollback

Keep this override scoped to the docgen plugin. Remove it only after an official compatible adapter/plugin release eliminates the vulnerable chain and passes clean install, full audit, contract/build and browser checks. Update the version contract deliberately when replacing the pin. If validation regresses, withhold the catalog change from dev; do not restore the known-vulnerable dependency graph to an approved release. Stable main is untouched.
