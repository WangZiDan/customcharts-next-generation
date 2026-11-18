# CustomCharts Next 执行方式与用量记录

从 2026-11-17 起，维护优先使用 Dot 自身云端执行，不降低开发或测试标准，不重复委派可复用的工作。普通任务由 Dot 自身完成，复杂代码开发优先考虑 Codex，复杂多步骤任务可使用 ChatGPT Work，均合理使用现有 Pro 额度，但未经授权不购买额外 Credits，不开启付费增补。这里记录实际发起的任务，不根据执行方式推断账单。

- **Dot 自身执行**：Dot 在自身云端环境中读写代码、构建、测试和操作 GitHub。若用 Dot 原生子代理分担，注明具体工作；不把它记成另外发起的 ChatGPT Work 或 Codex 任务。
- **ChatGPT Work 委派**：通过独立的 ChatGPT Work 任务执行的工作，记录任务用途、对应 PR／结果及可核实的 Pro 用量。
- **Codex 委派**：通过独立的 Codex 任务执行的工作，记录任务用途、对应 PR／结果及可核实的 Pro 用量。
- **GitHub Actions**：单独记录仓库远端 CI 的结果，与 Dot / Work / Codex 的执行记录分开。

没有另行发起该类任务时写「未调用」。拿不到可归因的额度或账单数据时写「无法核实」，不写成「消耗 0」。不在仓库记录私有用量截图、认证信息或客户数据。

## 已核实的维护记录

以下是可核实的 GitHub 建仓和首轮维护过程，不追溯推断早期 A/B 交付的额度。

| 日期 | 工作 | Dot 自身执行 | ChatGPT Work 委派 | Codex 委派 | GitHub Actions |
| --- | --- | --- | --- | --- | --- |
| 2026-11-17 | 初始 B 版导入及 [CI 与仓库安全 PR #1](https://github.com/WangZiDan/customcharts-next-generation/pull/1) | 核对 246 个交付文件、建私库并导入。Dot 原生子代理协助 CI；Dot 核验 214 项本地测试和安全扫描 | 未调用 | 未调用 | 构建、依赖审计与仓库安全检查通过 |
| 2026-11-17 | [查询返回前复核权限 PR #2](https://github.com/WangZiDan/customcharts-next-generation/pull/2) | Dot 原生子代理实现与测试；Dot 审查、推送、验证 233 项本地测试 | 未调用 | 未调用 | 采用修正后的 CI，构建及仓库安全检查通过 |
| 2026-11-17 | [维护表格跳转字段完整性 PR #3](https://github.com/WangZiDan/customcharts-next-generation/pull/3) | Dot 原生子代理实现与测试；Dot 审查、推送、验证 222 项本地测试 | 未调用 | 未调用 | 采用修正后的 CI，构建及仓库安全检查通过 |
| 2026-11-17 | 发布快照授权 P0-02 | Dot 自身云端核对仓库、实现及运行本地 CI；235 项测试通过 | 未调用 | 未调用 | 对应 PR 运行结果以 GitHub 为准 |

上述任务未购买额外 Credits。账号额度的具体变化无法核实。后续重要改动在同一 PR 中更新本记录或在 PR 中列明执行方式，随后补入正式记录。

## 2026-11-17 · 当前 AI 分支授权防护整合

- 实际渠道：父任务委派本次 **Codex** 任务，使用现有 Pro；不是 ChatGPT Work。未购买额外 Credits；可归因的具体额度无法核实。
- 在 Dot 云端既有 checkout 的 `ai/continuous-optimization` 核对 `ec364a0` / tree `430e05314d955a5b3331c4fb2de076a2c9962a37`，以合并保留 #2/#4 祖先；源码与 #4 一致，文档保留以前里程碑及新的 dev/截图规则。
- 本轮实跑 `npm run ci`（235 通过、0 失败/跳过，含真实后端启动）、跟踪文件策略（261 文件）和依赖审计（0 漏洞）；具体结果及浏览器清单见 TEST_REPORT.md。
- 本地提交由本 Codex 任务完成；未推送、未创建 PR、未改变 dev/main、仓库设置或生产。父任务负责精确提交的真实浏览器截图、远端验证与发布；本轮 GitHub Actions 未运行。下一步为该父任务门禁，不能把本地自动化等同于验收完成。

## 2026-11-17 · P1-01 本地整合与合成浏览器夹具

- 实际执行：父任务委派 Codex，使用已有 Pro；未另发 Work、未派子代理、未购买 Credits，具体用量无法核实。
- 在既有 AI checkout 从干净 197738a merge #3 4828986 为 6ee3ed1，保留祖先和 P0；扩展原 manufacturing seed 的显式 opt-in、新目录拒绝覆盖、正常/缺字段表格与目标查询。
- 实跑 npm run ci：243 通过，0 失败/跳过；合成 fixture API 自检退出 0。P0 浏览器本地证据已由父任务捕获并有现成链接；本任务不复用为 P1 证据。
- 本任务只提交本地 AI；未推送、未开 PR、未改远端分支/设置、未部署或用真实数据。本轮 GitHub Actions 未运行。父任务负责实际浏览器点击、截图、远端核验及 dev 推广；当前不宣称 P1 完成。
- 跟踪文件策略 267 文件通过、暂存 whitespace 检查通过、依赖审计 0 vulnerabilities；无生成库或认证输出入库。

- 2026-11-17 P1-02：原 Codex 委派创建浏览器测试脚本，Dot 修复实际浏览器发现的选择器问题、合并与实跑，未另调 Work 或购买 Credits；实际额度不可见。

## 2026-11-17 · P1-03 数据源异步测试恢复

- 父任务实际委派 Codex，在已有 AI checkout 实现连接测试代次控制、8 项确定性回归及维护浏览器脚本的定向 opt-in；未另派子代理或 Work，未购买 Credits，具体 Pro 用量无法核实。
- 实跑定向单元/SQLite 19 通过；npm run ci 251 通过、0 失败/跳过，类型、构建和真实运行门禁通过。Python 语法检查通过。没有运行 Chromium，也没有新增截图证据。
- 只提交本地 AI；父任务负责真实浏览器暂停/编辑/重试截图、远端推送与 dev 门禁。当前尚未满足该浏览器验收，不宣称完成整个 P1-03。未使用外部数据库、生产、账户设置或额外收费服务。
- 提交前 `npm run lint`、Python AST 检查、`node scripts/check-tracked-files.mjs`（279 文件）及 `git -c core.whitespace=cr-at-eol diff --cached --check` 均通过；无数据库、会话或生成配置入库。

## 2026-11-17 · P2-01 owned manufacturing benchmark

- 父任务委派现有 Pro Codex，在既有本地 AI checkout 基于 de7037d 扩展 benchmark/统计测试/性能文档；未派子代理、未使用 Work、未购买 Credits 或其他服务，具体账户用量不可见。
- lint/build/test:ci 253 通过；修正初始开发测量暴露的取整 oracle 后，独占临时 SQLite 与真实 loopback Fastify 最终测量 2301 load / 18408 query 全成功。失败初测与最后结果均有本地原始日志，详细方法、结果、限制见 PERFORMANCE_REPORT.md。
- 只做本地现有 AI 提交，无远端 mutation、PR、设置、分支删除或 dev/main 改动；无生产或外部 DB 服务。本任务不运行浏览器/截图，父任务按报告场景完成桌面证据及后续门禁。没有架构调优或新增依赖。

## 2026-11-17 · P2-02 数据库兼容矩阵

- 实际渠道：父任务委派现有 Pro Codex 执行；本任务未再委派代理、未调用 Work、未购买 Credits，具体额度变化无法核实。
- 基线：AI `a21e4f4`，tree `7329e57e55a46b7427b625315e6b97d53d277311`，干净 checkout。父任务提供远端 AI `55ffba9345ee929dfadadb2f719d49cc7f95a6a5`，本任务未联网核验或修改远端。
- 先检查旧 wrapper 的 A/B 硬编码路径及 socket 启动限制，再用临时 wrapper 对当前树建立新合成 fixture。SQLite 11、MySQL 16、PG 12 独立检查通过；CI 253 通过、跟踪文件策略通过。服务和夹具已清理；只复用既有官方 runtime，未安装软件或接受 EULA。
- SQL Server 未发现可用服务运行时；仅记录真实编译测试，不把未执行项写成成功。完整命令、日志位置、wrapper 摘要和复现步骤见 DATABASE_TEST_REPORT.md。
- 本地仅文档提交，父任务保留真实 Chromium、截图、远端 CI 与 dev 推广职责。本任务无远端/生产操作。


## Stage 1 UI Codex 委派 · 2026-11-17

实际 Codex 委派实现于隔离 detached worktree `customcharts-next-ui`；基线树 `7329e57e55a46b7427b625315e6b97d53d277311`。使用已授权现有 Pro Codex；未另开 Work、未购买额外 Credits/增补、未引入付费服务；可归因额度/账单无法核实。未调用子代理。实现/259 项 CI/浏览器 socket 阻塞详见 [任务记录](ui-stage1-navigation.md)。本任务只本地提交；父任务负责截图验收和集成。

## 2026-11-17 · 后续设计器实际执行渠道

- Stage 2 组件库、Stage 3 热力图与趋势指标卡实现分别使用用户已授权的 Codex 子任务；Dot 完成实际 Chromium 页面/截图、GitHub 发布门禁及 dev 推广。未使用 Work，未增加 Credits，无法核实准确消耗量。
- UI4-01 首个同看板按钮增量由 Dot 内部原生子代理在隔离本地工作区实现，并非另开的 Codex 或 Work 委派。纯类型解析、真实 SQLite/Fastify 和 React 事件检查已执行；实际浏览器、远端 CI、合并 dev 由父任务继续，不能把本地测试当作最终交付。未新增依赖、远端分支、付费服务或生产操作。

## 2026-11-17 · UI4-03 plain-text modal, refresh cache assessment

Dot 内部原生子代理在新的隔离 detached 工作区继续，没有新建 Codex/Work 任务、没有新增依赖或付费服务，也没有额外 Credits。先确认原刷新只清客户端、服务端 TTL 为 45 秒，按父任务预授权改做纯文字弹窗，不冒称刷新已解决。实际修改/测试与夹具见 [记录](ui-stage4-dialog.md)。父任务保留真实 Chromium、截图、远端 CI 和 dev 推广职责。既有 UI4-01 已完成浏览器和 GitHub 三项检查，AI/dev 已验证为 7e1251b，main 未改。

## 2026-11-17 · UI4-05 scoped detail-table Excel action

Dot 内部原生代理在独立本地 detached 工作区实现；没有新 Codex/Work 任务、无新增依赖/额外 Credits 或付费服务。复用既有 Excel/查询/权限模块，实际 SQLite/API 和 XLSX 内容测试；父任务负责真实浏览器下载对账、截图、GitHub 与 dev 门禁。此前 UI4-03 已验证到 AI/dev b75a7fe（远端三项通过），本任务不自行修改远端或生产。

## 2026-11-17 · UI5-01 library drag insertion

Dot 内部原生代理在独立 detached 工作区完成单项拖放增量；未新建 Codex/Work 委派，无新增依赖、付费服务或 Credits。实际修改现有拖放/编辑历史，不是模拟点击；本地测试与合成端口 8807 夹具见 [记录](ui-stage5-library-drag.md)。父任务负责真实鼠标浏览器检查、截图与 GitHub/dev；不触及 main 或生产。

## 2026-11-17 · MR-01 mobile reading

Dot 内部原生子代理在独立 detached 工作区执行；无新 Codex/Work 委派、新依赖、额外 Credits 或付费服务。复用同一 ReportCanvas 与 VisualView，只派生显示布局，不更改已保存文档或数据授权。父任务负责真实375px前后、桌面与导出证据及远端门禁。

## 2026-11-17 · UI5-02 component preferences

Dot 内部原生子代理在独立 detached 工作区实现，未新建 Codex/Work 委派、依赖、付费服务或额外 Credits。只读写当前浏览器的账号隔离组件类型偏好，不触及业务数据或服务端权限。真实浏览器、截图、GitHub/dev 由父任务负责。

## 2026-11-17 · UI5-03 positioning lock

Dot 内部原生子代理在独立 detached 工作区检查既有代码后实现缺失的位置锁定。无新 Codex/Work 委派、依赖、额外 Credits、生产或权限操作。复用编辑历史、移动 API 和现有保存发布链路；父任务负责实际鼠标/键盘浏览器截图及 GitHub/dev 门禁。

## 2026-11-17 · UI5-04 personal style templates

Dot 内部原生子代理在独立 detached 工作区执行。先检查既有格式刷/卡片模板，复用格式解析/合并与历史，不重复实现刷子或整组件模板。无新 Codex/Work 委派、依赖、额外 Credits 或付费服务；父任务负责真实浏览器和远端门禁。

## 2026-11-17 · CH-03 bubble chart

Dot 内部原生子代理先发现原 Scatter 已有可选大小字段，按父任务确认复用其链路，新增严格正面积语义与必填槽，而非重复开发完整渲染器。无新 Codex/Work 委派、依赖、付费服务或额外 Credits。真实 SQLite/ECharts 测试由本任务执行，父任务负责 Chromium/截图/远端。

## 2026-11-17 · UI4-06 guarded PDF

Dot 内部原生子代理在隔离工作区复用已有 PDF 渲染和写入器。根据权限审查增加既有服务端秘密 HMAC 比较元数据与逐查询/下载前复核，不新增授权。无新 Codex/Work 委派、依赖、付费服务或额外 Credits。真实 SQLite/API及结构PDF/Poppler检查已执行；父任务负责真实浏览器截图PDF和远端门禁。

## CH-04 目标进度卡
- Dot内部原生代理，在独立本地工作区复用查询和卡片呈现路径，未新调用Codex/Work、未购买Credits。
- 新增实际与目标两度量、明确完成率/差额/边界、真实SQLite与React测试。父任务负责浏览器截图、GitHub、dev门禁；本地不推送。

## UI4-07 静态外链
- Dot内部代理，在独立本地工作区实现无参数静态链接；无新增Codex/Work委派、额外Credits或服务。
- 父任务负责真实浏览器与截图/推送dev，当前本地未推送；没有生产操作。

## UI4-08 授权跨看板
- Dot内部原生代理直接开发，无新增Codex/Work委派/额外Credits；独立本地工作区。
- 沿用授权目录/发布接口/Viewer路由，未新增权限或生产变更。父任务承担截图与GitHub/dev门禁。

## UI6-01 本页临时筛选重置
- Dot内部原生代理在隔离工作区实现；没有新增Work/Codex调用、额外Credits、权限或生产变更。
- 实际CI306通过，fixture真实SQLite/API通过；父任务负责浏览器证据与GitHub/dev门禁。

## CH-05 Radar
- Dot内部代理在隔离工作区实际实现；复用已有ECharts6/聚合/安全模块，无新依赖、Work/Codex委派、Credits或生产操作。
- 父任务提供官方选项/变更记录核对，负责原生浏览器、截图和GitHub/dev门禁；本地不推送。

## UI1-02 手机筛选条
Dot内部原生子任务执行；未创建Work/Codex委派、未使用新增依赖或购买Credits。独立工作区从验证后的reset证据基线构建，未推送远端，未改main。全量本地CI与原生浏览器/远端检查分别记录。

## UI1-03 手机单列文本
Dot内部子任务独立worktree实现；没有新Work/Codex委派、额外Credits、依赖、生产或数据迁移。真实浏览器由根任务执行，未推远端。

## UI4-04 真实回源候选
- Dot内部代理隔离工作区；父任务审查认可单实例小范围代次端点，无新授权绕过/基础设施/Work/Codex/额外Credits。
- 复用queryBudget、SQL缓存容量/TTL及既有请求和响应授权保护。只修改合成SQLite测试行验证回源，不接触生产。
- 到期不主动触发错误查询；新请求明确拒绝过期，不退旧缓存。组合最新手机证据基线后重新CI，由父任务截图/发布。
- 组合手机标题证据c58155b后重新全量CI317通过；只在独立工作区rebase，无根工作区/远端改动。

## UI5-05 持久化组件组合
Dot内部子任务在独立工作区编码与测试；没有Work/Codex新委派、依赖或额外Credits，没有生产/数据库迁移。记录中历史Radar与手机任务已按根任务核实的SHA同步，当前任务仍为待浏览器与远端门禁。

### CH-06 瀑布图候选
Dot内部原生代理执行代码、真实Fastify/SQLite与ECharts SVG测试；未新委派Work/Codex，未购额度。隔离worktree，自原始类型检查确认无重复实现；父任务负责浏览器与GitHub门禁，未自行推送。

CH-06合并复验：隔离rebase到分组证据989a0af，保留两套脚本开关与双方文档，真实生成groups/waterfall夹具并全量CI326通过。无远端操作，无新增Work/Codex或购买。原8842服务当前不运行。

### CH-07 排名卡
Dot内部原生代理在独立detached工作区执行；不新委派Work/Codex、不购买额度。真实SQLite/Fastify/React SSR与排序测试，三种外部方言仅已有生成逻辑检查；父任务负责浏览器/截图和远端门禁。

CH-07原生门禁捕获草稿TOP3错误5项，Dot内部定位并修复请求白名单和查询identity，补actual host→Fastify/SQLite测试及hook依赖测试。没有重启父任务8844服务，没有将原错误视为通过。

### UI4-10 跨报告单键参数
按父任务批准在隔离worktree由Dot内部原生执行，未新委派Work/Codex、未购买额度。真实SQLite/Fastify先验证来源存在性和目标授权交集，再补客户端内存交接/意图渲染门禁。独立审查要求的源固定范围、服务器export/refresh组合拒绝、同报告意图切换均补实现和回归；原生截图及远端不由此代理执行。

UI4-10组合：从独立341测试候选rebase到ce7c32b设备预览证据，保留强制saved draft/readOnlyPreview门禁，并新增设备预览history标记存在也不读取transfer的组件测试。旧fixture保留、重建8849；未启动服务或推送。上一项设备预览已由父任务核实AI/dev49fa282及340本地/三远端成功。

## CH-08 两阶段桑基
- Dot 内部工程代理在独立工作区从639e67b实施，非Codex/Work委派，无新依赖或额外Credits。
- 初轮全量发现组件库数量断言33→34需更新，已按真实新增renderer修正，未将失败当通过。保留原EOL、合成夹具旧版备份。
- 实际本地SQL/HTTP/SVG测试；真实Chromium/远端仍由根任务门禁。
- Sankey 原候选1a31216冻结347通过，按父任务指示rebase到a9c334c，仅文档尾部冲突并保留双方记录；组合CI350通过，原生浏览器/远端待验收。8853服务未启动。

## 2026-11-17 · UI-F01 工程评估与基础

- 实际执行：Dot 自身云端（包含原生子代理协助各工具研究、隔离 Pro Max、基础 CSS 和可复现浏览器初稿；Dot 本地补测、生产配对测量、Chromium与验收）。没有另发 Work 或 Codex 任务，未购买 Credits，账号用量不可核实。Pro Max 对 Codex 目标生成文件仅在隔离目录进行，不是 Codex 使用记录。
- 完整 CI 353 通过；真实 Chromium + Fastify/SQLite 三个 CSS 视口对比，通过键盘、主题、密度与无根溢出。截图与验证见 [UI-F01](screenshots/2026-11-17/ui-foundation/README.md)。远端质量门禁单独在 GitHub 记录。

## 2026-11-17 · UI-F02 真浏览器回归体系

- Dot 自身云端、含原生子代理实现，未调用 Work/Codex 任务、未购买额外 Credits。真实本地 Chromium 与 Fastify/SQLite、合成夹具，4 通过 / 2 有意跳过 / 0 失败；组合构建和 353 单元/本地集成通过。见 [UI 测试报告](../UI_TEST_REPORT.md)。托管浏览器运行以 GitHub 门禁为准。

## 2026-11-17 · UI-F04 阅读器键盘和对比度修复

- Dot 自身及原生子代理，未另发 Work/Codex 或购买 Credits；完整 CI 356、真 Chromium 双主题三尺寸、Playwright/axe 复测、报表副本不变。见 [UI-F04](screenshots/2026-11-17/ui-a11y/README.md)；桌面其他对比度节点留待后续。

## 2026-11-17 · UI-F03 真实组件目录

- Dot 自身云端（原生子代理实现，Dot 重解锁与复测）；无 Work/Codex 委派或额外 Credits。独立 Storybook 原生构建、28 项真实 Chromium、353 项应用集成、生产资产逐文件 hash 比较；不发布公网组件目录。

## 2026-11-17 · 业务浏览器回归用例

- Dot 云端和原生子代理编写与验证，不另发 Work/Codex 任务、不购买 Credits。真实三宽度合成数据测试，区域/对象保持；组合 CI 356、组合 UI 10通过2预期跳过。 [截图和机器记录](screenshots/2026-11-17/ui-business/README.md)。

## 2026-11-17 · 桑基图真实指针联动与窄屏重绘

- Dot 云端与原生子代理，未调用另行 Work/Codex 任务或购买 Credits。以真实图形复现并修复生命周期错误，组合 CI 358、组合 Chromium 13过2预期跳过；实际合成 SQLite SUM 和绘图状态测试。见 [浏览器证据](screenshots/2026-11-17/chart-linkage-fixed/README.md)。

## 2026-11-17 · UI-F05 导航文字对比度

- Dot 原生云端执行与原生子代理，未另行启动 Work/Codex 任务或购买 Credits。合入桑基修复后组合 CI 360、真实 Chromium 16通过2预期跳过，含浅深色三尺寸稳定对比度；仅修导航语义色，不改报表文档。

## 2026-11-17 · 独立组件中心的持续集成浏览器检查

- Dot 云端和原生子代理；未启用外部服务、另发Work/Codex或购买 Credits。精确组合本地360应用、2依赖API契约、1静态目录隔离、4真实Chromium组件检查；保留旧Python套件，托管结果以同一GitHub提交为准。

## 2026-11-17 · 实际视觉对照门禁

- Dot 云端/原生子代理，没有另发 Work/Codex 或购买 Credits。真实本地方法测试和独立 GitHub Ubuntu 24.04 基线生成；审核压缩包及源校验、实际图像后纳入两个窄范围金图。默认不自动更新，托管实际比较结果看精确提交的 UI quality。

## 2026-11-17 · 草稿自动保存与查询恢复

- Dot 云端及原生子代理，未另发 Work/Codex 任务或购买 Credits。每次新查询仍按服务器授权检查，非纯草稿版本变化不自动重试。完整本地 CI 364，真实 Fastify/SQLite + Chromium 验证 409 后一次恢复及发布不变。仅使用合成数据。见 [实际浏览器记录](screenshots/2026-11-17/next/draft-recovery-integration/README.md)。
## CH-09 箱线图
- Dot内部工程代理，在cbd5f63隔离工作区实现；非Work/Codex委派，无新依赖/额外Credits。
- 只读发现现有无度量SQL仍GROUP BY会去重，向根任务提出精确原值频数方案，获得批准后实现；未冒充原始行。
- 已执行真实SQLite/HTTP/ECharts SVG及全量CI，首轮seed count类型错误修正后重跑；真实浏览器/远端门禁由根任务独立执行。
- 原生QA A/B指针已通过、C细线不能命中，因此补可见分组选择而非跳过或放大假箱。Dot内部修复、CI354通过；harness更新鼠标/Enter两路径，待原生复测。
- 根任务在原生终端完整重验efeb3592成功；内部工程代理逐张检查实际像素并仅压缩为JPG、保存合成数值白名单证据。未复制日志/凭据、未生成图冒充。354自动化，真实Chromium pageerror0；不声称手机布局/浏览器作者流程或远端已完成。
- CH-09 当前UI优先集成：Dot内部工程代理将原箱线3提交合入18ddc552隔离候选。保留seed新CLI、EChart同步策略、所有UI/恢复文档；冲突未改变统计或权限。完整CI368通过、文件策略783通过。新合成目录已实际对账，原生复验独立runner准备完毕；无远端push/branch/main/生产操作，无新依赖或Credits。
- 根任务原生复验296e998成功后，内部代理检查当前真实截图并替换为6张紧凑JPG和脱敏来源摘要；旧图保留Git历史，不复制原日志/凭据。代码未改、CI368不变、原生门禁通过；发布顺序等待根任务，未push。

## 2026-11-17 · 数据源列表/详情与筛选上下文

- Dot 自身云端及原生子代理执行；未另外调用 Work/Codex，未购买 Credits。组合全量 CI 372 项；真原生 Chromium 在 1440/1366/375 测试实际 SQLite 探测、结构、创建编辑、筛选和焦点；不改连接密码、后端权限或数据库格式。[实拍](screenshots/2026-11-17/datasource-integration/README.md)。

## 2026-11-17 · 模型关联搜索导航

- Dot 自身云端及内部工程代理执行；未另外委派 Work/Codex，未购买 Credits。复用现有 React/CSS 和 RelPanel，无新增依赖或后端变更。
- 实际全量 CI 374 通过，原生 Chromium 三尺寸验证。初次完整 JSON 断言发现既有进入编辑器时技术列归一化，逐路径核对 baseline/candidate 后建立稳定参照，未忽略 revision/timestamp；最终导航后全量差异为空。
- 视觉审查发现手机状态行局部裁切，局部增加结果区高度并加入真实边界检查后重跑。仅归档真实最终 JPG、合成结果 JSON 与说明，不归档原始日志或凭据。[证据](screenshots/2026-11-17/model-relationship/README.md)。本代理未推送远端或部署。

- 2026-11-17 · 指标草稿保存后定位：Dot 原生云端开发及实际浏览器/SQLite 验证；未另启 Work 或 Codex 委派，未购买额外额度。三尺寸交互图见 `docs/screenshots/2026-11-17/metric-location/`。

- 2026-11-17 · 图表设计器组件库搜索：Dot 原生云端开发、Chrome 前后实测与 CI；未另启 Work/Codex，未购买额外额度。[证据](screenshots/2026-11-17/component-search/README.md)。

## 2026-11-17 · 看板目录与筛选焦点

- Dot 自身云端/内部工程代理实现并在原生 Chromium 验证；未另外委派 Work/Codex、未购买 Credits。以本地已验证图表搜索候选 008e8d4 为祖先。
- 五行产品焦点调整，无新依赖/后端/查询变更。374 Node 通过；真实 1440/1366/375 前后行为与 3 项 Node Playwright 检查通过。保存真实焦点截图和脱敏结果，不将筛选控件状态检查夸大为聚合数值认证。[证据](screenshots/2026-11-17/viewer-rail-focus/README.md)。未自行推送。

- 2026-11-17 · 图表失效指标显式替换：Dot 原生云端完成代码与三视口真实 SQLite/Chromium 测试；未另行启动 Work/Codex 或购买额度。[验收范围及原图校验值](screenshots/2026-11-17/measure-recovery/README.md)。

- 2026-11-17 · 登录与首次设置标签：Dot 原生云端开发和真实三视口测试，未另启 Work/Codex 或购买额度。[证据](screenshots/2026-11-17/login-labels/README.md)。

- 2026-11-17 · 系统数据集键盘切换：Dot 原生云端开发、三尺寸真实 SQLite/Chromium 验证，无单独 Work/Codex 或额外购买。[验收证据](screenshots/2026-11-17/dataset-keyboard-tabs/README.md)。

### 2026-11-17 dataset keyboard test credential hardening
Dot native only. Isolated per-test crypto credential rekeys the existing synthetic editor hash; original seeder unchanged and its output discarded. Server environment does not receive plaintext. A real seed/helper test validates hash, plaintext absence and session revocation. CI381 pass; real Chromium3/3 pass16.541s at17:08:24.177Z. Final same-size screenshots/provenance refreshed. No separately launched Work/Codex, purchase, push, dev/main merge or deployment.

## 2026-11-17 · UI-F07 明细表键盘排序

- Dot自身云端及内部工程代理，未另发Work/Codex任务或购买Credits。以已清理凭据的本地数据集候选f0d983b为基线；新浏览器测试复用受路径/标记约束的临时编辑员重置工具，运行时随机凭据不落盘/日志。
- 实际CI381通过；先纠正NULL维度显示文本的测试预期，再通过截图发现并修复局部焦点轮廓被裁切，精确63164e7全量重跑后三尺寸及3项Playwright通过。仅归档真实最终JPG、脱敏结果和范围说明；无自行推送/生产操作。[证据](screenshots/2026-11-17/table-sort/README.md)。

## 2026-11-18 · Codex delegated fixture credential hardening

Actual parent-delegated Codex cloud task on verified abcc796 archive, in a new isolated checkout. Generated per-run manufacturing credentials and updated Node/Python/visual/benchmark consumers and manual instructions; no authentication product changes. CI382 and real benchmark pass. Chromium startup denied by environment, official pinned browser absent, audit registry stalled; no new screenshots or hosted-gate pass claimed. No push/dev/main/production action. [Exact scope and evidence](fixture-credentials.md).

## 2026-11-18 · 纺织预览夹具凭据

- 父任务已实际委派独立 Codex 云端任务。启动任务时明确请求 GPT-6.2 Astra、max 推理及 Standard 速度；任务回执未报告底层模型快照。本地隔离检出基于交接树 `cdf7b220906403882d617a65ec9cf1e6bcb35d42`，从锁文件 SHA-256 相同的本地检出复制已有依赖。CI、两个模式的 HTTP 验证和父任务的真实云桌面 Chromium 截图均通过。[验收记录](screenshots/2026-11-18/next/textile-viewer-credentials/README.md)

## 2026-11-18 · 智能分析受限设计者

- Dot 父任务委派 Codex 在独立检出工作，启动时明确请求 GPT-6.2 Astra 与 max 推理，未核实底层模型快照，未购买 Credits。本地 CI 和真实 SQLite 对账通过，应用实际返回的分析方法为 `local-rules`。父任务在云桌面执行原生 Chromium，三尺寸 9/9 通过并归档六张实拍。[验证记录](screenshots/2026-11-18/next/smart-analysis-scope/README.md)
