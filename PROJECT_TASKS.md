# B · Next 任务状态

- [x] 原始上传 ZIP 保持、A/B 工作区隔离、候选代码持续提交。
- [x] 灰白蓝界面及浅/深主题，重新组织工作台、作者工具、数据与发布阅读。
- [x] 同一合成制造关系库与 4 页真实看板，浏览器实测及可重建初始化。
- [x] 目录/图表/模型/布局持久化、联动、权限内分析、页面和行权限。
- [x] 干净源码解压安装、构建、HTTP 启动、自动化和并发性能试验。
- [x] 实际 SQLite、MySQL 8.4.10、PostgreSQL 17.11，均在隔离测试数据上。
- [ ] 实际 SQL Server：本机无可用实例与 Docker，保留可重跑门禁。未标记为通过。
- [ ] 商业部署的生产数据、目标浏览器/真机、压力和安全准入，不在本次选型宣称范围。

## 长期维护任务

- [x] 私有工作仓库已建立，B 发布快照先于优化导入，旧交付保持不变。
- [x] CI / 仓库安全配置已在首批 AI/dev 迁移验证，历史 PR #1 保留；本轮不修改仓库设置。
- [ ] P0-01：发布、草稿和分析查询返回前复核授权。已整合至本地 AI 分支；本轮浏览器截图及发布门禁待父任务执行，不迁移数据。
- [ ] P1-01：保持行级跳转携带字段的引用完整性，补充真实 NULL 与失效引用回归。
- [ ] P0-02：修复发布快照与草稿取数的授权上下文；既有合成回归随本地 AI 整合重跑，结果见 TEST_REPORT.md；浏览器截图及发布门禁待父任务执行。
- [x] P1-02：合成看板在实际 Chromium 连跑两轮，各 7 项通过。见 [测试与证据](docs/browser-regression.md)。

完整排序、验收条件和暂停规则见 [优化待办](IMPROVEMENT_BACKLOG.md)。状态只有在证据匹配时更新：已验证不代表已合并。

执行方式和可核实的用量见 [执行记录](docs/execution-log.md)。

## 2026-11-17 · 可视化设计器阶段四

- [x] UI4-01：同看板交互按钮与唯一筛选参数。269 本地测试、真实 Chromium 1440/1366/375 px、991→3,000 和页面权限通过；[截图](docs/screenshots/2026-11-17/next/buttons/README.md)。GitHub AI/dev 已验证为 `7e1251b2d8e59a5050f03a0651178e6fd6ac86b6`，main 未修改。
- [ ] UI4-02：其他按钮事件（刷新、跨看板/应用路由、外链、导出、弹窗、授权 API）独立评估实现，不将未完成项算入 UI4-01。
- [x] UI4-03：纯文字弹窗按钮。271 测试与真实 Chromium 的编辑/保存预览/发布、1440/1366/375、Escape/焦点/全屏/参数及权限通过；[截图](docs/screenshots/2026-11-17/next/dialog/README.md)。AI/dev `b75a7fe4d307bab6310bbd7baeb5d6ca9b44c5e7`，远端三项检查通过，main 未变。
- [x] UI4-04：授权本页真实回源已交付；真实SQLite变更/会话隔离、Chromium三尺寸与Excel、317测试和AI/dev 84dc332三项远端成功；main未改。见 [说明](docs/ui-stage4-data-refresh.md)。
- [x] UI4-05：已发布页的同页明细表 Excel 按钮。273 测试和真实 Chromium 下载/权限/991→3,000 对账通过；截图已归档，AI/dev `9283e039ab01529b734ad8886fbf14da96eb09b2` 三项检查通过，main 未改。见 [范围和证据](docs/ui-stage4-excel.md)。

## 2026-11-17 · 阶段五

- [x] UI5-01：组件库原生桌面拖入画布，新增选中对象而不覆盖绑定；坐标校验/缩放/边界/撤销重做/点击兼容。274 测试、真实 Chromium 1440/1366 原生拖放及 375 点击/字段绑定通过，AI/dev `99f2e2f8bca0773d86aaddb21f6bde2a5a6f8407` 三项检查通过，main 未改。见 [记录](docs/ui-stage5-library-drag.md)。

- [x] MR-01：已发布看板手机单列阅读切换。仅安全组件页，保留原始坐标/取数/权限，复杂组合清楚回退。277 测试、真实375px对比/PNG/无重复请求/桌面验收通过；AI/dev `c3d1d68280ebb4d2f3dc4daf4127a3d22028a861` 三项检查通过，main 未改。见 [范围](docs/ui-mobile-reader.md)。

- [x] UI5-02：组件库收藏/最近插入，当前浏览器按账号隔离；与分类搜索组合，仅成功插入计入最近。279 测试、真实同浏览器退出/登录账号隔离及截图通过；AI/dev `aff06ca7100a48bcd5d441cc8f30e670a1a33c0f` 全部检查通过，main 未改。见 [记录](docs/ui-stage5-library-preferences.md)。

- [x] UI5-03：设计器位置/尺寸锁定。选中后锁定/解锁，混合锁定组不移动，支持历史与保存；内容、样式、层级和删除仍可编辑。282 测试、修正后的真实鼠标/键盘/混合选择与截图验收通过；AI/dev `cc51705828f10e5d2247dd4ddd013054334e22fb` 三项检查通过，main 未改。见 [记录](docs/ui-stage5-position-lock.md)。

- [x] UI5-04：当前浏览器按账号保存个人外观样式，仅同类型 KPI/部分标准图表，严格外观字段白名单并保留数据/标题/位置/锁定。285 测试、真实1440/1366/375及同浏览器账号隔离/无数据改变验证通过；AI/dev `7d77d1b2924bde9b72a55df1a10b99baa11739a4` 三项检查通过，main 未改。见 [记录](docs/ui-stage5-style-templates.md)。

- [x] CH-03：独立气泡图类型，复用原散点链路但要求真实 X/Y/面积，正面积比例与边界语义、专用样式及权限查询。288 测试、真实渲染/悬停/范围/边界像素截图通过；AI/dev `620863a634cf6e045c20503ffe69b2d8459912df` 三项检查通过，main 未改。见 [说明](docs/ui-bubble-chart.md)。

- [x] UI4-06：授权整份 PDF 按钮（已保存筛选），复用原渲染器并为按钮/已发布 PDF 菜单增加服务端秘密 HMAC 权限快照绑定、逐查询校验和下载前复核。实现/真实API与PDF结构测试通过；浏览器/截图/远端门禁待父任务。见 [范围](docs/ui-stage4-pdf.md)。 已完成：真实PDF全量6页/限域1页/无权限0文件与三项远端检查通过；AI/dev d36ae293a4de4ceda0513253fa7994fcbcee2531，main未改。

- [x] CH-04：目标进度卡已完成；实际89.1%/部门88.9%、零/空、手机真实截图和三项远端检查通过；AI/dev 6625028c9fbae22831506cf1753f26897fd257b5，main未改。见 [说明](docs/ui-progress-card.md)。

- [x] UI4-07：静态HTTPS外链已完成；真实无来源/无opener/无业务参数及手机截图通过，AI/dev 80f13272ebed917689be784621bfdd29a7ba2f62 三项检查通过。main未改。

- [x] UI4-08：授权跨看板按钮已完成；真实无参数跳转3000、owner API撤权/恢复与三项远端检查通过；AI/dev 4b8804b71a3994bc570b9aac83faf1d14ce72a3c，main未改。见 [说明](docs/ui-stage4-report-link.md)。

- [x] UI6-01：本页临时筛选重置已交付；真实0→670/原清除2000/固定及ACL保护、306测试与三项远端通过；AI/dev ea99bc53e82bd04ee00ef8f46718da6ba51e3129，main未改。

- [x] CH-05：已交付，真实Chromium截图、309测试及AI/dev c2d22a3三项远端检查通过，main未改。

- [x] UI1-02：已交付，真实Chromium截图、311测试及AI/dev 9f751bc三项远端检查通过，main未改。

- [x] UI1-03：已交付，真实Chromium截图、314测试及AI/dev 58d2cd0三项远端检查通过，main未改。

- [x] UI5-05：持久化成组/解组与整组移动，锁定兜底/复制隔离/保存重开；已交付 dev 0d096a1，323自动化、真实Chromium及GitHub三项通过。[说明](docs/ui-visual-groups.md)。

- [x] CH-06：瀑布图已交付，真实Chromium、326测试与GitHub三项通过；AI/dev ccc2602，main未改。

- [x] CH-07：真实TOP/BOTTOM排名卡本地候选，SQL限界/空值末尾/竞争并列排名、原生选择与手机单列；已交付 dev af73a81，331自动化、真实 Chromium 与 GitHub 三项通过。[说明](docs/ui-ranking-card.md)。


- [x] UI4-09：同页按钮单值映射、独立可移除来源条件与后端失败关闭；本地候选，真实已交付 dev 5abad09，336自动化、真实Chromium和GitHub三项通过。见 docs/ui-page-filter-button.md。

- [x] UI5-06：设备预览已交付，真实浏览器/340测试及AI/dev49fa282三项远端通过，main未改。 [范围说明](docs/ui-device-preview.md)。


- [x] UI4-10：明确受理的同源跨报告单键参数，服务器源值证明/会话opaque上下文/目标逐请求严格过滤；真实浏览器及远端通过，已交付 AI/dev 2fb900f7。[说明](docs/ui-report-parameter.md)。


- [x] UI5-07：基于现有白名单的个人纯样式交换，不含业务配置；AI/dev 193fb877、348测试与真实浏览器导入导出/三张截图已交付。见 docs/ui-style-transfer.md。
- [x] CH-08：两阶段桑基图与边联动已交付 AI/dev 872eec94，后续修复8beb56fb；真实Chromium及远端门禁通过。多阶段/循环不在首版范围。[说明](docs/ui-sankey-chart.md)。

- [x] UI-F01 已交付 AI/dev 88876a9：11 工具评估、Pro Max 隔离生成与 UI 基础首批（现有主题、密度、图标和键盘搜索），353 项及真实三尺寸浏览器，真实证据与远端门禁均已验证。
- [x] UI-F02：锁定 Playwright + axe 浏览器质量门禁，真实合成看板与图表流程；已交付 AI/dev a47d1aa，远端门禁已验证。
- [x] UI-F03：独立真实组件 Storybook 目录，分离生产构建，已交付 AI/dev 5dd1ec5；托管门禁 d79448d 已验证。

- [x] UI-F05 已交付 AI/dev 69d4445：修复九处导航/顶栏文字对比度，复用语义 token；358 自动化与两主题三视口真实浏览器通过，UI 7 通过/2 计划跳过；[截图与边界](docs/screenshots/2026-11-17/ui-shell-contrast/README.md)。远端门禁已验证。
- [ ] UI-F07：人工复核 axe incomplete（登录插图、viewer-toolbar ARIA、动态表格），扩展编辑器/屏幕阅读器验收；不得把自动未判定当作通过。


- [ ] UI5-08：纯草稿revision竞争有界恢复，权限/数据源/发布拒绝保持；整合全量364测试、精确36b13caca真实Chromium/新三张截图及原生4项通过，待远端门禁；见 docs/ui-draft-query-recovery.md。

- [x] UI-F04：阅读端优化已交付 AI/dev 71fbd0d，真实验收及远端门禁已验证。
- [x] UI-F06：业务流程质量门禁已交付 AI/dev 438bfcf，真实验收及远端门禁已验证。
- [x] 视觉基线门禁：8fc6de7 已通过精确 GitHub CI 并同步 dev。官方 Ubuntu/Chromium 拍摄审核两张，日常比较只读，不自动更新；生成分支合并后已清理。
- [ ] UI5-08：草稿自动保存查询恢复的组合实测通过，待本候选精确远端晋升。
- [x] UI5-07：基于现有白名单的个人纯样式交换，不含业务配置，待原生浏览器/远端。见 docs/ui-style-transfer.md。
- [ ] CH-08：两阶段真实桑基图本地候选，授权单SQL/阶段类型ID/正权重/双条件边选择/缺失截断提示。待真实Chromium与远端门禁。[说明](docs/ui-sankey-chart.md)。

- [ ] CH-09：真实箱线图本地候选，同表精确频数/R7/IQR与严格ACL；当前集成368自动化和原生Chromium三尺寸/联动/全等键盘/拒绝通过，待远端门禁。[截图](docs/screenshots/2026-11-17/next/boxplot/README.md)。[说明](docs/ui-boxplot-chart.md)。

## 数据连接工作区 · 本地集成候选

- [x] 窄屏真实详情导航、返回焦点、可见连接动作与保存筛选保留；不改变桌面双栏或后端。
- [x] 包含箱线图基线的本地候选 372 项测试、1440/1366/375 真实 Chromium + 合成 SQLite 流程与截图。见 UI_TEST_REPORT.md。
- [ ] 远端整合 CI/UI/视觉门禁与 AI/dev 发布，待主协调流程确认；本记录不代表已经推送。

## 模型关联导航 · 本地完成，待发布门禁

- [x] 确认原有表搜索/诊断并未提供通用关联列表；实现独立关联搜索、端点/基数/状态和键盘导航，复用原 RelPanel。
- [x] 374 项测试与真实 Chromium 1440/1366/375；修复视觉检查发现的手机状态行裁切；完整已保存报告不变断言通过。
- [ ] 远端 AI/dev CI、完整 UI/视觉门禁及发布，由主协调流程确认；本条不表示已推送或部署。

## 草稿指标保存定位 · 本地完成，待发布门禁

- [x] 复用原 measures 返回 ID，授权目录真实定位、保留搜索、键盘焦点、紧凑结果卡片及收起。
- [x] 374 项测试；1440/1366/375 实际创建/保存/刷新，发布 JSON 不变，查看者拒绝写入与真实截图。
- [ ] AI/dev 整合 CI、完整 UI 与视觉门禁、提交推送和用户任务汇报由主协调流程执行；未改 main 或生产。

### 图表设计器组件库搜索改进 · 2026-11-17

- [x] 复用原有组件插入和收藏，增加搜索清除、筛选重置、键盘焦点和无结果说明。
- [x] 完成全量本地 CI 与三尺寸真实浏览器截图；[证据](docs/screenshots/2026-11-17/component-search/README.md)。
- [ ] 在 GitHub 完成精确候选门禁后同步测试分支。
