# UI4-03: plain-text dialog button

## Implemented scope

The existing real button now offers **跳转同看板页面** or **打开文字弹窗** in the selected-object inspector. It saves a discriminated additive action in the same report and publication document; switching kind clears the previous kind's fields, rather than retaining hidden navigation targets/mappings. Navigation behavior and all prior bounds remain in place.

Dialog configuration: common button text/icon/colors/font plus title up to 120 characters and plain-text body up to 6,000 characters. Empty title is a valid editing/persistence state and renders accessible fallback **说明**; empty body renders **暂无补充说明。**. Invalid object shapes are rejected, and a dialog with navigation fields is not accepted. Published visual/page ACLs still govern visibility. Dialogs do not interpolate fields, render HTML/Markdown/links, execute script or request a URL/API.

Runtime uses native `<dialog>.showModal()` with `aria-labelledby`, a native **关闭** button and a portal into the trigger's fullscreen overlay, native fullscreen element or body. This avoids the report's scaling/clipping. The dialog uses actual report surface/text/border colors, works with long wrapped text and keeps viewport width/max-height limits. Native modal behavior makes the background inert. Tab stays in the modal; Escape is stopped before the viewer's fullscreen listener. Native cancel and Close return to the trigger; there is no redundant native close listener that would accidentally close a reopened dialog during StrictMode effect replay. Editor click only selects the component. Reader and saved-design preview execute it.

No report/model/schema migration, new package, remote service or production operation. Other action kinds remain separate work.

## Refresh assessment, not a completed feature

The viewer refresh control currently clears client cache and increases its token, but server SQL results have a 45-second TTL. Server cache partition includes datasource, user and policy revision, not report/page. Clearing that partition would affect other reports; bypassing cache on arbitrary visual requests would create extra load privileges. This increment deliberately leaves cache behavior unchanged rather than claiming a stale requery is fresh. A future refresh action needs a separately tested bounded/rate-limited, report/page/actor-scoped generation design with existing query admission and response authorization guards. No global invalidation or unrestricted bypass was introduced.

## Automated checks

Actual SQLite/Fastify save/reopen/publish retains dialog text and strips inaccessible visuals; existing typed-navigation queries still produce department 1 **991**, conflict with mandatory department 2 **0**, hidden page **404**. Pure shape/limits and native React handler tests pass. SSR tests verify escaped authored HTML-like text, no generated link, native dialog naming/Close and dark/light report colors, including empty-title fallback. SSR is not browser focus or fullscreen evidence. Final complete CI result is in TEST_REPORT.md.

## Real-browser gate (completed)

Fixture in this worktree: `.tmp/dialog-review`, generated once by `node scripts/seed-manufacturing-review.ts --dialogs`; do not reseed over it. Start `node --env-file=.tmp/dialog-review/.env server/src/index.ts`, port **8805**. Credentials are the same disposable synthetic manufacturing accounts; neither database nor credentials are copied into new evidence files.

- Open `/view/r_manufacturing_review?page=button_source`. Button visual `dialog_source` labeled **查看数据说明** opens native dialog **合成订单统计口径**. Literal `<b>…</b>` and `https://example.invalid` must stay text with no rendered HTML/link/network request.
- Editor: configure action kind, clear/retype title without losing the body or switching kind, edit body/label; verify **已保存**, reload, saved-design preview and publish. Designer click alone cannot open the dialog. New kind selection does not retain navigation fields.
- Viewer: Enter opens; Tab/Shift+Tab cannot escape; Escape and **关闭** close and return focus. Reopen repeatedly, including under StrictMode; no stuck overlay or immediate close.
- Select department **1**, navigate **查看部门订单** → target count **991**. Target `dialog_target` opens/closes without losing the navigation context or count. Clearing context still yields **3,000**.
- Test inside native/fallback fullscreen: portal remains visible, first Escape closes modal without the viewer handler exiting fullscreen, focus returns to the trigger. A subsequent Escape may exit fullscreen normally.
- Department user can open source `dialog_source` or sales `dialog_sales`, cannot access target page. Hidden visual ACL is covered by actual API test.
- Inspect 1440×900, 1366×768 and 375×844, including long content scroll and report dark theme. Save real screenshots under `docs/screenshots/2026-11-17/next/dialog/`. [Archived Chromium evidence](screenshots/2026-11-17/next/dialog/README.md). The exact runtime was accepted at all three widths including fullscreen Escape and scoped viewing; long-content/dark browser exercises are supplementary, not counted as completed.

Execution channel: Dot internal native subagent in isolated detached worktree. Not a new Codex/Work child; no extra Credits. Parent owns browser evidence, GitHub CI and promotion. The previous UI4-01 button task is already verified on AI/dev `7e1251b2d8e59a5050f03a0651178e6fd6ac86b6`, with `main` unchanged.
