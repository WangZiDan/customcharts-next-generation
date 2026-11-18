# Controlled visual regression baseline process

Status: the ordinary visual comparison gate is active and never updates snapshots. The separate candidate workflow is opt-in on one temporary branch; a candidate becomes a baseline only after explicit visual review.

## Scope and determinism

`npm run test:ui:visual` runs two real UI regions with `toHaveScreenshot`, zero pixels exceeding Playwright’s default perceptual threshold, light theme, zh-CN locale, UTC, DPR1, 1440×900 desktop and375×900 narrow layout. It waits for real synthetic SQLite queries and document fonts. CSS animations and caret are disabled. No control, label or data is masked. Desktop compares the dense main navigation; narrow compares the three active filter controls after670→6. It does not compare animated charts, timestamps or claim full-page coverage.

Official comparison rejects custom executables, non-Ubuntu24.04, mismatching Playwright1.65.1/Chromium version, changed Node version or changed font-file hash. A changed environment requires explicit regeneration/review, not tolerance widening. The Ubuntu label alone is not an immutable image pin: browser/OS/font fingerprints guard rendering drift; hosted image build is recorded diagnostically rather than forcing rejection for unrelated runner updates.

## Root integration plan: controlled candidate generation

On the authorized temporary private branch `feature/ui-visual-baseline` (never main), `.github/workflows/ui-visual-candidate.yml` runs only when that exact branch is pushed, with `runs-on: ubuntu-24.04`, the repository's reviewed/pinned checkout and setup-node actions, Node24.22.1, and the exact requested Git SHA. No write permission, push or production deployment. No PR, main, dev or AI-branch event can start generation. Only the explicit temporary baseline branch may generate candidates; it never approves or commits them.

After checkout and Node setup, the exact shell steps are:

```sh
npm ci
npm run build
npx --no-install playwright install --with-deps chromium
CC_VISUAL_GENERATE=1 npm run test:ui:visual -- --update-snapshots=all
mkdir -p .tmp/visual-candidate
cp -R docs/visual-baselines/ubuntu24-playwright1651 .tmp/visual-candidate/
cp .tmp/ui-visual-results/report.json .tmp/visual-candidate/generation-report.json
git rev-parse HEAD > .tmp/visual-candidate/source-sha.txt
```

The implemented workflow uses an allowlist rather than the broad copy example: exactly two PNGs, environment manifest, source commit/tree, source-file hashes, run ID and SHA256SUMS. It uploads from runner temporary storage, named `ui-visual-candidate-<sha>-<attempt>`, with three-day retention. No database, report/log, auth storage or trace is uploaded, including on failure. Generation failures fail the job; the workflow never approves, commits or pushes generated files.

Recover the artifact from that exact run using GitHub Actions' artifact download UI (or your existing authorized GitHub CLI). Verify source-sha.txt, browser/Node/OS/font/image metadata, generation exit status and the two PNGs. Inspect every control/label and compare intended design, not just whether a file exists.

After review, copy the reviewed directory into `docs/visual-baselines/ubuntu24-playwright1651/`, change environment.json `review` from candidate to `reviewed`, and record reviewer/date/decision in the PR. Explicitly stage the two PNGs with `git add -f` because repository policy ignores generic screenshots. Do not alter the recorded environment fingerprint or pretend the Debian/system-browser fallback is Ubuntu evidence.

Run ordinary comparisons in the **same** controlled Ubuntu/Node/browser/font environment:

```sh
npm ci
npm run build
npx --no-install playwright install --with-deps chromium
npm run test:ui:visual
```

Default `updateSnapshots: none` means a missing or different golden fails instead of being rewritten. Ordinary CI must never set CC_VISUAL_GENERATE or --update-snapshots. New intended UI changes require a new manual candidate/review cycle. Keep current real functional browser jobs independent; snapshots do not replace behavior assertions.

## Explicit local fallback: method validation only

```sh
CC_BROWSER_CHROMIUM=/usr/bin/chromium CC_VISUAL_LOCAL_FALLBACK=1 CC_VISUAL_GENERATE=1 npm run test:ui:visual -- --update-snapshots=all
CC_BROWSER_CHROMIUM=/usr/bin/chromium CC_VISUAL_LOCAL_FALLBACK=1 npm run test:ui:visual
```

These snapshots and manifest stay under ignored `.tmp/visual-fallback/`. They prove that comparisons run in that local environment only. **Never copy them into the official golden directory or claim hosted visual CI passed.** Curated actual captures can be included separately as task evidence, clearly labeled non-golden.

References: [Playwright visual comparisons](https://playwright.dev/docs/test-snapshots), [Playwright CI](https://playwright.dev/docs/ci-intro), [GitHub artifact handling](https://docs.github.com/en/actions/tutorials/store-and-share-data).

## Candidate workflow validation and action provenance

Local authoring base: `74f21611c5e861092717b3a17e1b56d5203eff6f` (visual method) on `7a6a041` (validated business integration). Actual hosted source SHA/tree and test/lockfile hashes are captured at runtime, so later root integration is not mislabeled as this local cut. No hosted execution is claimed by adding the YAML.

The exact action release commits were verified against upstream release links on 2026-11-17:
- [checkout v7.0.1](https://github.com/actions/checkout/commit/3d3c42e5aac5ba805825da76410c181273ba90b1).
- [setup-node v7.0.0](https://github.com/actions/setup-node/commit/820762786026740c76f36085b0efc47a31fe5020).
- [upload-artifact v4.6.2](https://github.com/actions/upload-artifact/commit/ea165f8d65b6e75b540449e92b4886f43607fa02).

Ubuntu24.04 and Node24.22.1 match the intended comparison environment. The browser comes from the exact lockfile Playwright release. No extra font pack is installed: required Playwright OS dependencies plus runner fonts are hashed by the fixture, with the runner image recorded diagnostically. This is drift-detected reproducibility, not an assertion that the mutable hosted runner image is immutable. The normal comparison gate must use the same setup and fail closed on actual font/browser/environment drift.

After a successful run, the root may review both genuine screenshots as routine technical QA, then set the manifest to reviewed in a separate commit and record the review decision. Owner approval is not required for that ordinary quality check. Enable the separate normal comparison gate only after that review, never by auto-approving within this candidate job. Retire the temporary branch after integration.

## Reviewed baseline provenance and active comparison

Verified source `1632e5199800fa6522409ce2d0562ddfa6f958df`, exact tree `db7048358b8bca269afdb6c6a436eb1a0cae872e` and full artifact checksum from the [Ubuntu candidate run](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44111868624). The archive was allowlisted and verified against its internal checksums before both actual PNG regions were inspected and accepted. Chromium 159.0.8154.6 is the official Playwright 1.65.1 binary on Ubuntu 24.04; local Debian/Chromium images are never used as official baselines. Identical browser-test source and package-lock checksums were confirmed before incorporation. The comparison workflow enables no automatic replacement. When a visual check fails, only actual/expected/diff PNGs from it are eligible for the three-day private artifact using the [official Node 24 artifact action](https://github.com/actions/upload-artifact/releases/tag/v7.0.2).

- [Reviewed 1440px desktop navigation region](visual-baselines/ubuntu24-playwright1651/desktop1440/dense-navigation.png).
- [Reviewed 375px active filter controls](visual-baselines/ubuntu24-playwright1651/mobile375/active-filter-controls.png).

This tests just two representative regions in light mode; it is not a baseline for every page, system, language or theme. Unreviewed baselines and font/browser drift fail explicitly. Existing real interaction tests and task captures continue independently.

## 2026-11-18 compact navigation baseline review

Ordinary [UI quality run 44245972615](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44245972615) on `dba46342761e66136986a0a1715bce0fd7305228` passed 76 SQLite-driven Chromium checks (two planned skips) and all four catalog checks. Its mobile snapshot passed; the desktop rail failed because the compact sidebar intentionally changed from 224 to 204 px and moved the first authorized dashboard above Explore.

The [candidate run 44248210201](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44248210201) generated both regions from the same source SHA and exact tree, with the same Ubuntu 24.04, Node, Chromium and font fingerprint as the previous baseline. Verified the exact archive and file checksums and opened both unaltered PNGs. The new desktop rail preserves the dashboard name, direct entry, favorite control, density and theme. Its PNG is byte-identical to the actual image from the failed ordinary run; the mobile candidate is byte-identical to the existing golden and is not replaced. No tests, pixel tolerances, security audit, or workflow trigger changed. Candidate success is not a release result: the new commit must pass the ordinary comparison with updates disabled.
