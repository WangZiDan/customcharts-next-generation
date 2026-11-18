# UI quality foundation test report

Date: 2026-11-17. Source baseline: dev `88876a9` (UI foundation). The initial isolated pilot ran on the previous product UI.
Execution: Dot-native cloud implementation and native Linux terminal Chromium execution. No Work/Codex delegation or paid service was used by this task.

## Implemented

- Pinned development-only Playwright 1.65.1 and @axe-core/playwright 4.14.0 (resolved axe-core 4.14.1).
- Isolated, disposable synthetic manufacturing SQLite startup and real UI login.
- Responsive published dashboard with real data (1440/1366/375), panel open/close and focus return.
- Desktop chart creation, UI measure binding to sales_yuan, live canvas render, autosave and reload persistence.
- Browser page/console-error and external-request rejection.
- Axe baseline attachment and strict naming/labels/alt checks in login/viewer.
- Fixed actual missing accessible names on username/password and setup display-name/confirmation inputs. Shared Field has no htmlFor interface, so explicit aria-label matches each existing visible label. No visual/CSS redesign is claimed.
- Separate GitHub UI-quality workflow; remote execution not yet verified in this local report.

## Verification

- npm run build: PASS (server and web TypeScript checks; actual Vite frontend build). Backend is native TypeScript, not a fabricated compiled server build.
- npm run lint: PASS.
- npm run test:ci: PASS, 353/353, no skips.
- npm audit --audit-level=high: PASS, 0 vulnerabilities at check time.
- Browser final results and evidence: see attached run JSON and screenshot index below.

Initial harness failures were corrected: session cookie name failed server validation; early navigation visibility check raced async catalog loading; direct input.check hit the custom checkbox decoration. Tests now use a valid isolated cookie name, viewport-specific navigation and actual label click plus checked-state assertion. The genuine axe login-label finding was fixed in product source, not suppressed.

## Accessibility is not fully passed

Login scan after correction has no automatically detected violations in tested login state. The full viewer scan remains a baseline; the strict naming subset is not full WCAG compliance. Observed 375px findings:

| Rule | Impact | Target / detail |
| --- | --- | --- |
| aria-allowed-attr | critical | Global search input has aria-expanded without suitable role |
| color-contrast | serious | Reader navigation span 4.46:1, required 4.5:1 |
| scrollable-region-focusable | serious | .grid-wrap needs keyboard-focusable scrolling |

Rule IDs, affected selectors and incomplete/manual-review results are retained in machine-readable evidence. Full raw reports remain reproducible with the test command and are not committed. These are follow-up tasks, not silently waived. Editor/setup screen accessibility, screen-reader manual tests, chart alternatives and dark-mode coverage remain incomplete.

## Bundle and environment

Dependency-only build was byte-identical to baseline according to file hashes, raw and compressed counts. After four accessible auth labels, aggregate JS changed from the foundation baseline 1,748,939 to 1,749,063 bytes (+124); gzip 579,196 to 579,212 (+16). CSS stays 174,709 bytes / gzip 35,462. Test tooling is not imported into the production bundle.

Sandbox process sockets blocked Chromium launch. The same isolated command ran through the permitted native Linux terminal. Official matched browser download was attempted, but CDN download failed. Therefore this run uses explicit system /usr/bin/chromium, not the official pinned Playwright browser; exact version is in result evidence. Hosted workflow installs Playwright's matching browser and still requires separate verification.

## Remaining coverage

Typed CustomerId jumps, same-page filter/linkage assertions, complete metrics configuration, other chart types and broad regression flows remain next cases. No external SQL Server/MySQL/PostgreSQL compatibility is claimed. Existing Python browser QA is preserved. No main merge or production deployment performed.

## Final native run

PASS: 4 tests; 2 intentionally skipped desktop-only authoring combinations; 0 failures; 44.4 seconds. Chromium 156.0.8078.79 (explicit system executable); Node v24.22.1. The 1440/1366/375 viewer cases all pass, and the 1440 authoring creation/binding/reopen case passes. Runtime browser version is authoritative in [results.json](docs/screenshots/2026-11-17/ui-quality/results.json).

Real captured evidence: [login 1440](docs/screenshots/2026-11-17/ui-quality/login-1440.jpg), [viewer 1440](docs/screenshots/2026-11-17/ui-quality/viewer-1440.jpg), [viewer 1366](docs/screenshots/2026-11-17/ui-quality/viewer-1366.jpg), [viewer 375](docs/screenshots/2026-11-17/ui-quality/viewer-375.jpg), [bound chart](docs/screenshots/2026-11-17/ui-quality/bound-chart-1440.jpg), [reopened chart](docs/screenshots/2026-11-17/ui-quality/reopened-chart-1440.jpg). This was a semantic login-label repair; no before screenshot is claimed, and no visual redesign is implied.

## UI-F04: focused viewer accessibility remediation

- [Real targeted verification and screenshots](docs/screenshots/2026-11-17/ui-a11y/README.md): Chromium passed keyboard search/disclosure and native table scrolling; 1440/1366/375 in both themes; focused reader toggle contrast 5.798:1 (light) and 6.014:1 (dark); saved document and all returned metadata including revision unchanged.
- Full local CI 356 passed / 0 failed / 0 skipped; the integrated Node Playwright suite passed 4, with 2 intentional non-desktop authoring skips. Baseline above is historical, not a stale current defect list. New [axe results](docs/screenshots/2026-11-17/ui-a11y/axe-results.json) show no invalid textbox ARIA or unfocusable scroll regions in sampled views; zero violations reported at 375px in that snapshot.
- Desktop still has 9 shell-text contrast selectors, and some toolbar/dynamic content needs manual review. This is not full accessibility compliance and not a claim about all pages or matrix/report combinations.

## 2026-11-17: business-flow follow-up (released UI and catalog app baseline)

The exact combined suite ran **10 passed, 2 intentionally skipped, 0 failed**, 78.6 seconds, including **all six new business cases**. All two-flow × 1440/1366/375 cases use separate synthetic SQLite backends, Node24.22.1 and explicit system Chromium156.0.8078.79. No production application code or dependencies changed in this follow-up.

- Authorized customer navigation: select customer1 → source20 → configured button → actual authorized destination query20 and 20 unique rendered order rows, all customer_id1 and id≤2000. No parameter in destination querystring; context secrets are not recorded.
- Same-page action and linked count/table: authored department1 gives670 → map current department value to customer filter → six unique matching rows retaining department1/customer1/fixed cap → repeated activation has one filter chip → reset670. URL and published definition remain unchanged.
- These extend the earlier coverage gap for **positive authorized** typed customer navigation and button/slicer-driven linked outputs. They do not claim arbitrary chart point-click interactions, hostile-token testing, all ACL permutations or complete accessibility.
- Lint, TypeScript/frontend build passed; Node unit/integration tests **356/356** passed. The original smoke suite also ran as part of the exact combined check.
- [Actual machine-readable results](docs/screenshots/2026-11-17/ui-business/results.json), [1440 customer target](docs/screenshots/2026-11-17/ui-business/customer-target-1440.jpg), [375 customer target](docs/screenshots/2026-11-17/ui-business/customer-target-375.jpg), [same-page before](docs/screenshots/2026-11-17/ui-business/filter-before-1440.jpg), [after](docs/screenshots/2026-11-17/ui-business/filter-after-1440.jpg), [restored](docs/screenshots/2026-11-17/ui-business/filter-restored-1440.jpg).

## Chart-pointer regression: real mobile failure, not release-ready

2026-11-17: real Sankey-edge selection tests completed at1440/1366 but375 failed the runtime-error guard. All numeric assertions reached69→20→15→69, but ECharts emitted `Cannot read properties of undefined (reading 'getRawIndex')`, displayed a red error toast and malformed graph. Therefore result is **2 passed /1 failed**, not a successful responsive feature. [Failure screenshot](docs/screenshots/2026-11-17/chart-linkage-failure/mobile-runtime-error.jpg) and [results](docs/screenshots/2026-11-17/chart-linkage-failure/results.json) preserve evidence. Follow-up underlying lifecycle diagnosis/fix required; no error suppression permitted. Values are SUM(weight), not row counts.375 currently disables single-column Sankey; actual fit-width canvas was tested with a real mouse pointer.

## Sankey lifecycle fix: final real responsive verification

The preceding mobile failure is repaired by a bounded lifecycle change: synchronous ECharts option updates only when entering, updating or leaving Sankey. Ordinary chart families retain previous lazy scheduling. Diagnostic stack showed old edge `mouseout` reaching Sankey `getDataParams` after the model changed but before deferred graph-store rebuild. No event/error suppression or data/configuration changes were made.

**Final strengthened run:** started `2026-11-17T14:45:44.310Z`, **3 passed, 0 failed/skipped, 48.0s** at1440/1366/375. Tests use actual hover-confirmed edge pointer clicks and verify SUM(weight)69→20→15→69, both endpoint filter conditions, clear, same URL, no page/console errors, and actual final-right-stage painted pixels before screenshots. [Final result](docs/screenshots/2026-11-17/chart-linkage-fixed/results.json).

The same production fix also passed three repeated375 runs (41.6s); that earlier repetition preceded the stronger screenshot readiness guard and is reported separately in [repeat summary](docs/screenshots/2026-11-17/chart-linkage-fixed/repeated-mobile-summary.json), not substituted for the final run.

[375 before repair: error toast](docs/screenshots/2026-11-17/chart-linkage-failure/mobile-runtime-error.jpg) → [375 real selected A→B](docs/screenshots/2026-11-17/chart-linkage-fixed/chart-edge-ab-375.jpg) → [375 cleared and fully rendered](docs/screenshots/2026-11-17/chart-linkage-fixed/chart-cleared-375.jpg). The final selected screenshots are real browser captures, inspected for complete graph rendering rather than merely successful card totals.

Lint/typecheck/build passed; **355 Node tests passed**, including two update-policy tests. No dependency changes. This is not mobile touch certification:375 uses desktop Chromium pointer and fit-width layout, and Sankey single-column remains disabled. Narrow-screen readability remains a product limitation. Full combined/post-integration CI and unrelated chart regression remain parent release gates.

Exact integrated run (released business-regression baseline): **13 Playwright passes, 2 intentional desktop-only skips, 0 failures**, with **358** complete Node tests. The linked JSON now represents that integrated run, not the previous focused pilot. No chart-related runtime errors found in the tested states.

## UI-F05: scoped desktop shell contrast correction (local verified candidate)

- Exact source `13fe6a0`: only rail/topbar secondary and active-link tokens now reuse semantic workspace text/accent. Authored report colors and viewer toolbar remain unchanged.
- Full CI: 358 passed, zero failed/skipped. Native Chromium 156.0.8078.79 UI suite: 7 passed, 2 planned non-desktop authoring skips. Both themes were measured at 1440/1366/375 with three identical samples per rail state; published report response remained unchanged.
- Secondary rail ratios light/dark 8.047/8.922; selected publication link 5.607/6.376; desktop breadcrumb 7.498/10.372. All exceed 4.5:1.
- Actual sampled shell and full login/viewer axe scans report zero violations. Incomplete findings remain: desktop login artwork contrast, viewer-toolbar ARIA, dynamic table-row contrast. No whole-product compliance claim.
- [Before/after screenshots, exact scope and sanitized machine evidence](docs/screenshots/2026-11-17/ui-shell-contrast/README.md). These current observations supersede the UI-F04 nine-node contrast defect list above, not its preserved historical evidence. Local validation does not claim GitHub/dev promotion.

The exact combined post-Sankey run passed all **360** application checks and **16** real browser checks, with 2 expected non-desktop authoring skips. Evidence refreshed from that Chromium. No broader manual WCAG verification is claimed.

## Bounded visual-comparison method (Ubuntu goldens pending)

Separate `npm run test:ui:visual` adds real `toHaveScreenshot` comparisons for dense1440 navigation and375 active filter controls. No dependencies, runtime code or workflows changed. Animation/caret suppression, document-font readiness, stable real-query assertions and a zero-differing-pixel limit are configured; there are no masked controls. This is a focused slice, not whole-product visual coverage.

**Actual local method validation:** explicitly separate Debian13/system-Chromium fallback generation2/2 passed14.2s; fresh comparison2/2 passed14.0s. The fallback expected images remain untracked under `.tmp/visual-fallback/`. [Method results](docs/screenshots/2026-11-17/ui-visual-method/method-results.json) and [actual navigation capture](docs/screenshots/2026-11-17/ui-visual-method/navigation-actual.png), [actual filter-controls capture](docs/screenshots/2026-11-17/ui-visual-method/filter-controls-actual.png) are task evidence only, not accepted Ubuntu goldens.

Build/typecheck/lint and356 existing Node tests passed. No approved Ubuntu24.04 pinned-browser baselines exist yet; official visual gate is **not ready or passed**. The official mode rejects other OS/browser, missing/unreviewed manifests and Node/font/render-setting drift. Runner image build is diagnostic only. Snapshot auto-update is disabled; explicit candidate mode plus --update-snapshots=all is required for generation. [Controlled private CI branch generation/artifact/review procedure](docs/ui-visual-baselines.md) is provided for root integration. No .github workflow files were edited and main remains untouched.

## 2026-11-17 — scoped hosted visual candidate workflow (local validation)

- Added only `.github/workflows/ui-visual-candidate.yml`; existing UI workflow is unchanged. Runs on pushes to the exact temporary `feature/ui-visual-baseline` branch only, with read-only contents permission and three upstream-verified full-SHA actions.
- YAML parsed with Python PyYAML; assertions passed for trigger, permissions, action pins, fail behavior, three-day artifact retention and no stored checkout credentials. Every shell block passed `bash -n`; `npm run lint` passed. No new browser run is claimed: application and visual test source are unchanged from the genuine 2-generation/2-comparison method evidence above.
- Artifact allowlist includes two PNGs, candidate environment manifest, exact source commit/tree and source-file hashes. No database, trace, auth storage or logs uploaded. No CI-generated automatic review or baseline commit.
- Hosted Ubuntu execution, artifact download, visual review and official comparison gate remain pending root integration. No push, main change, production deployment or purchase occurred.

## Reviewed visual baselines

An actual Ubuntu 24.04 GitHub Actions candidate captured two review regions with the lockfile-matched Playwright Chromium. The two PNGs, compatibility manifest, exact SHA/tree and package/test source hashes were verified and visually reviewed. Default CI comparison does not update snapshots and must pass on its own release commit. Local fallback assets were not accepted. [Provenance and scope](docs/ui-visual-baselines.md).

## Connection workspace focused integration · 2026-11-17

Exact candidate `cf0d5cc99f7f059b4c56476c9be2e0681bf991af` retains boxplot baseline `f9ee235`. Local `npm run ci`: lint/types/build, 372 tests (0 failed/0 skipped), runtime PASS. Actual Chromium 156 focused before/after at 1440/1366/375: real synthetic SQLite connection checks, metadata, keyboard selection, mobile return focus, filtered-action isolation, create/edit and selective filter preservation PASS; no page errors. Reader connection API remains 403. [Exact screenshots and scope](docs/screenshots/2026-11-17/datasource-integration/README.md). Integrated hosted full UI/visual gates remain pending; lower candidate 16-pass/2-planned-skip Playwright result is not substituted for integrated evidence. No external database or complete accessibility certification.

## Model relationship navigation · 2026-11-17

Exact source `4602e3f63025dace7ef1b26109c1eede44eadf1e`: full local CI **374 passed, 0 failed/skipped**, lint/types/build/runtime PASS. Real Chromium 156 at 1440/1366/375 verifies keyboard/pointer opening of existing RelPanel, focus return, enabled/disabled/no-match search and preserved independent table search. Mobile complete-row bounds checked after visual correction. No page errors. Entire settled report JSON (model/doc/revision/timestamp included) remains unchanged at every width. Existing once-on-entry technical-column normalization was diagnosed and checked before establishing the reference, not excluded from final comparisons. [Actual images, JSON and scope](docs/screenshots/2026-11-17/model-relationship/README.md). Hosted full UI/visual gates pending release coordination; no new SQL or external-database certification.

## 2026-11-17 — 新建草稿指标的保存结果定位

- 基线 `e31f34df2aac3c108e47051f525351af72b74056`；使用原 POST 返回 ID，在重新读取的授权目录中定位真实草稿指标。未修改后端、发布机制、权限、依赖或数据库结构。
- `npm run build`（含前后端 TypeScript）与 ESLint 通过；`npm run test:ci` **374 通过 / 0 失败 / 0 跳过**。
- 实际原生 Chromium 三尺寸 UI 最终运行：**3 通过 / 0 失败 / 0 跳过，16.679 秒**，开始于 `2026-11-17T16:13:05.780Z`。真实隔离 Fastify/SQLite，无 API mock。系统 Chromium 是显式回退，不冒充托管官方二进制运行。
- 验证 POST201/真实 ID、草稿指标仅增加一项、revision、保留搜索与聚焦、无重复、收起后查询、刷新持久化；全量已发布 JSON 不变；查看者无新建按钮且真实 POST403，拒绝后完整草稿与发布 JSON 仍不变。两个角色浏览器运行时/console error 零；1440/1366/375 无横向溢出。
- 视觉检查后将保存结果区改为紧凑详情，避免单卡片 auto-fill 网格的空列；最终三尺寸重新通过并截图。[8 张选录的真实交互截图、结果 JSON 及范围](docs/screenshots/2026-11-17/metric-location/README.md)。保存前后是同一候选真实交互，不冒充旧源码对照。
- 尚未推送、合并 dev 或运行整合托管门禁。仅验证查看者写入拒绝，不扩大为全部编辑员权限或四数据库兼容认证。

## 2026-11-17 · 图表设计器组件库搜索

- 真实 Fastify、合成 SQLite、Chromium 已跑旧版对照 3 项与候选流程 3 项，均覆盖 1440/1366/375；最终候选运行 19.9 秒。Node CI 374 项、类型检查、构建、ESLint 与服务运行检查通过。
- 无结果可以复位筛选；键盘先聚焦结果，再确认插入；中文输入组合不触发快捷键。核验 375px 原有组件抽屉插入后可本地重新打开，没有跳过手机流程。
- [前后实际截图、SHA 来源和界限](docs/screenshots/2026-11-17/component-search/README.md)。验证限于该任务，不是整站无障碍合规或其他数据库验收。
- 上一项草稿指标由 GitHub [提交 8eaa1e5](https://github.com/WangZiDan/customcharts-next-generation/commit/8eaa1e55ee6d30df77f1fdc511796b57504e8108) 实际同步 AI/dev；[托管 UI/视觉回归](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44124524139) 已通过。

## Viewer rail keyboard entry · 2026-11-17

Local chart-search ancestor `008e8d4`, exact source `bbc8fe5`: all **374 Node tests**, lint/types/build/runtime passed. Real Chromium 156 before/after at 1440/1366/375 reproduces baseline focus/Escape defect and verifies focused entry, repeated Escape/return, nonmodal Tab, pointer use, real page selectors and reader filter application/reset. New focused Node Playwright regression **3 passed**, with shared console/page/external-request checks. Published model/doc/publishedAt unchanged; no PUT/PATCH/DELETE requests. Filter-control state verified, not independent aggregate reconciliation. [Genuine images/results and exact limits](docs/screenshots/2026-11-17/viewer-rail-focus/README.md). Hosted full integration gates pending root coordination.

图表设计器组件库搜索验收已完成：[提交 cf78166](https://github.com/WangZiDan/customcharts-next-generation/commit/cf781667522d3b078588655966e94a511cca0105) 已同步 AI/dev；[托管浏览器与视觉](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44126504204)、构建、安全均通过。

## 2026-11-17 — 缺失指标绑定的显式恢复

- 本地源切点 `347f56ee42bdbb74d09971f7c1f33f96b53f7c99`。已有红色失效字段井和查询警告，不重复开发；补充缺失指标值项的显式替换，避免删除再添加丢掉 itemId 相关配置。
- Build（含前后端类型检查）、ESLint 通过；最终 `test:ci` **376 通过 / 0 失败 / 0 跳过**。新增两个纯逻辑测试验证原子替换与拒绝无效候选/维度井等状态。
- 强化后的真实隔离 SQLite/Fastify + 原生 Chromium 测试：**1440/1366/375 共 3 通过，50.110 秒**，开始于 `2026-11-17T16:41:16.410Z`。系统 Chromium 显式回退，不冒充托管浏览器门禁。
- 打开菜单和选择替代项后完整报告 JSON 不变；显式应用后目标图表仅 measureId 改变，模型与发布 JSON 不变；撤销/重做/重新打开均验证持久化。零候选状态显示说明而不提供应用操作。浏览器 runtime/console error 为零。
- 恢复后实际浏览器查询结果 **183830209.57**，与独立授权发布参考查询相同；不是仅凭 `¥` 占位或截图推断查询成功。
- [6 张精选真实交互截图、JSON 结果与边界](docs/screenshots/2026-11-17/measure-recovery/README.md)。375px 沿用现有设计器抽屉和缩放画布，抽屉会覆盖部分预览；本任务不宣称重新实现手机设计器布局。
- 未修改后端、API/schema、权限或依赖，未推送/合并 dev/main；待根线程整合 CI 与远端 UI 门禁。仅覆盖被删除的指标定义，不宣称已处理所有指标表达式内部字段失效。

上一个独立任务「查看器目录与筛选键盘焦点」已通过 [GitHub 浏览器与视觉门禁](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44127722716) 及构建、安全检查；[提交 fae3bc4](https://github.com/WangZiDan/customcharts-next-generation/commit/fae3bc45613a0852992f51a1d7d207b5f2c1640e) 已同步 AI/dev。

## 2026-11-17 · Authentication label interaction follow-up

Login artwork was already hidden from accessibility APIs; reduced-motion and alert behavior existed. No invented artwork fix. A separately reproduced visible-label click gap is fixed only in auth markup with native label/input associations. Real baseline6/6 and candidate6/6 login/setup interactions at1440/1366/375 pass; 378 Node tests plus lint/types/build/runtime pass. Full login axe scans report zero violations; incomplete findings and screenshot provenance are retained in [evidence](docs/screenshots/2026-11-17/login-labels/README.md). First-run setup executes only in automatically deleted throwaway platform SQLite. UI-F07 artwork/manual screen-reader review remains open; hosted CI not yet claimed.

上一项失效指标原位替换已实际同步到 AI/dev：[提交 6b98916](https://github.com/WangZiDan/customcharts-next-generation/commit/6b989165706f8a42ee192870b7773b42e292bd99)，[GitHub 浏览器与视觉门禁](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44129610536) 与构建、安全检查通过。

## 2026-11-17 — 系统数据集表选择的键盘标签页

- 切点 `df680e2d9704f3b20789386d6c9b819b29ccf761`，只修改 SystemDataset 表选择器及纯键位辅助函数。补充左右循环/Home/End、单一 Tab 入口和 tab/panel ARIA 关联；自动激活已加载表，不改搜索/可见性/草稿状态。
- `npm run build`（前后端类型检查）、ESLint 通过；`test:ci` **380 通过 / 0 失败 / 0 跳过**，包括两个新增键盘规则测试。
- 真实 Fastify/SQLite + 显式原生系统 Chromium，1440/1366/375 **3 通过，15.208 秒**；开始 `2026-11-17T16:57:50.663Z`。不是托管官方 Chromium 验证。
- 键盘左右/首尾/循环、选中/焦点/TabIndex/面板关联、Tab 进入输入框、搜索与隐藏字段筛选跨表保留、草稿往返保留全部通过。保存前数据集完整 JSON 不变；显式保存后仅首表显示名改变、revision+1；重开恢复真实标签，取消无新写入，制造看板发布 JSON 全量不变。
- 浏览器 runtime/console error 零。检查真实截图，375px 原标签自然换行；未增加全局样式或滚动跳转。[6 张真实操作截图及结果](docs/screenshots/2026-11-17/dataset-keyboard-tabs/README.md)。
- 无 API/schema/权限/依赖变更，未推送或合并 main/dev；等待整合门禁。不宣称全站无障碍或全部读屏器测试通过。

登录与首次设置标签任务已实际同步 AI/dev：[提交 694bae4](https://github.com/WangZiDan/customcharts-next-generation/commit/694bae43c202159343655a0206856fb9be36ce7e)，[托管浏览器与视觉门禁](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44131154397) 与构建、安全检查通过。

### 2026-11-17 — 数据集测试凭据加固后的精确复验

- 从 `07d977fd8da850da3c4d3f932f87babde2bc57e9` 接续。新增数据集测试移除固定密码，采用每测试 Node crypto 32字节随机值；只传给受路径/合成标记约束的临时账号哈希重设助手，服务器环境不含该值。原种子脚本未修改，避免影响历史测试。
- 实际隔离助手验证：正确随机值校验哈希成功、其他随机值失败、旧会话已撤销；输出/环境文件/验证文件/数据库无随机明文。新增测试及 README 无固定凭据，未将旧值搬移到新文件。
- Build/typecheck、ESLint 通过；`test:ci` **381/381 通过**。最终真实 Chromium 三尺寸 **3/3通过，16.541秒**，开始 `2026-11-17T17:08:24.177Z`，保存/重开/发布不变断言全部重新运行。
- 原始 PNG 重新采集，六张最终 JPEG 同像素尺寸编码，文件名+原 PNG 哈希归档，不含临时路径或凭据。截图为登录后的合成业务页；见原数据集证据目录。
- 历史其他测试仍使用原合成默认账号；本次不宣称全仓库凭据治理完成。未上传、推送或合并，尚待整合远端门禁。

## Detail-table keyboard sort · 2026-11-17

Exact source `63164e7` on local dataset remediation `f0d983b`: CI **381 passed**, lint/types/build/runtime passed. Native Chromium 156 before/after at 1440/1366/375 and focused Node Playwright **3 passed**. Native buttons, active-header aria-sort, Enter/Space/pointer parity, visible inset outline, dimension/measure original cycles, totals/reset and 79 rendered NULL-region rows last in both directions verified. Published model/doc/time unchanged; no PUT/PATCH/DELETE during actions. Synthetic editor used published viewer with fresh owned-fixture credentials. Authoring persistence and independent SQL NULL-count reconciliation are not claimed. [Images, results and limits](docs/screenshots/2026-11-17/table-sort/README.md). Remote release gates pending parent coordination.

系统数据集键盘表选择与随机测试凭据改造已实际同步 AI/dev：[提交 b3b909f](https://github.com/WangZiDan/customcharts-next-generation/commit/b3b909fe1bf12933a06a9f9f24583060a1a7237f)，[托管 UI/视觉门禁](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44134404418) 与构建、安全通过。

## 2026-11-18 · P0 看板入口重构

- 代表性合成 SQLite 夹具含六个真实发布快照，读者只看到五个；未授权报告 HTTP 403，销售看板实际查询 3,000 单。没有生产数据或配置。
- `npm run test:ci`：385 通过、无跳过，包含 lint、类型检查、前端构建和后端启动。真实 Chromium 156：12 个 Node Playwright 用例、5 项 Python 导航检查通过，覆盖 1440/1366/375；改前的对照用例也在三种宽度通过。
- 同样五个授权看板，侧栏链接由 10 减到 5。目录首行桌面从 464px 提升至 95px，移动端从 522px 提升至 104px；以上不是改前任意快捷链接的位置。通过真实 UI 检验初始页、收藏、最近访问、键盘、深链接、加载／出错／重试及深浅主题。
- [六张改前改后和测量数据](docs/screenshots/2026-11-18/next/p0-dashboard-navigation/)。本地真实截图不是官方 CI 像素基线；固定 Chromium 的官方视觉比较尚未验证，未改基线或阈值。
- 完整高危依赖审计未通过（既有 picomatch 高危公告及传播链），未绕过或降低审计；不合入 dev。
- 执行：Codex 云端任务请求 GPT-6.2 Astra、最大推理、标准速度，负责实现和本地非浏览器验证；Dot 复核、实跑 Chromium、截图和发布。未额外调用 Work 或购买 Credits。
