# B · Next 变更记录

## 2026-11-19 · 指标内部字段失效可定位、可修复（P1-03）

- 度量值里的某个字段不在模型里时，提示会指出是哪个指标、哪个字段，并提供「编辑指标」入口；不再显示点了也无效的「移除失效字段」。阅读者看到「请联系报表作者修正该指标」。
- 字段井把这类指标标为失效；编辑弹窗标出失效字段、修正前不能保存，并修复了失效时无法选中第一个字段的问题。移除表的确认框列出会被一起删除的度量值。
- 不自动替换，不改变权限、口径或发布快照。**待远端验收。** 1440／1366／375 实测截图保存在本地。

## 2026-11-19 · 箱线图页面支持手机单列阅读（CH-09）

- 含箱线图的页面在手机上可切换单列阅读，不再被误判为“自由布局组件”而只能把原始画布缩到约 26%。单列中箱线图高 380px，分组选择按钮与统计说明完整可见；连线、叠放等页面仍回退原始画布。
- 不改变已保存布局、统计口径、权限或查询。**待远端验收。** 375／1366／1440 实测截图保存在本地。

## 2026-11-19 · 跨看板受理字段变更确认

- 替换或清空页面已有的跨看板受理字段时，先显示原字段、新字段及重新发布后的影响。同类型字段也可能改变业务含义，不再静默替换；首次绑定保持直接操作。
- 取消不写草稿，确认可独立一步撤销；页面、模型或编辑上下文变化后拒绝应用旧确认。只显示当前授权模型的本地标签，不查询、不列出上游看板名称或标识，不改变固定筛选、权限及发布边界。
- 确认框显式关联触发下拉框；真实原生键盘选项变更和未聚焦的自动选择事件分别验证，Escape 后返回触发控件，未放宽焦点断言。
- **开发分支候选，待完整验收。** 已取得专项 Chromium 实测与真实旧版对照证据；完整门禁状态见 [测试报告](TEST_REPORT.md)。[1440／1366／375 三视口真实截图](docs/screenshots/2026-11-19/next/receiver-parameter-review/README.md)。未部署生产。

- 独立初始提交以上一轮 CustomCharts 交付源码为基线，原始用户附件保持不动。
- 探索、设计、数据图谱、数据连接和协作分区；三步设计；阅读筛选、页面书签、授权图谱与管理员指标配置、发布协同。
- 相同、可重建的全行业链合成夹具；四页看板，数据源、关系、指标、发布、权限覆盖。
- SQL 缓存包含访问／读者条件；SQLite 四 Worker 队列可处理整页初始请求；并行运行可分离会话。
- 打包所有源文件、锁文件、说明和生成脚本；排除 `node_modules`、缓存、工作数据、密钥和生成数据库。
- 未部署生产。旧基线记录见 [历史变更](docs/enterprise-changelog.md)。

## 2026-11-18 · 复制页面与组件时保持本地按钮引用

- 页面副本、组合复制和一起粘贴的按钮会指向同批复制的新来源切片器或 Excel 明细表，不再继续引用原组件。同页只复制按钮时保留有效原目标；跨页漏带依赖组件时说明原因且不写草稿，原剪贴板仍可继续使用，不会误连目的页的同 ID 对象。跨看板受理页、原页面、发布快照和权限不改；复制与定位保持一步撤销。[三个视口的真实前后截图](docs/screenshots/2026-11-18/next/copied-button-references/README.md)

## 2026-11-18 · 更换切片器字段前提示跨看板参数影响

- 清除或更换被本页跨看板参数按钮引用的切片器字段时，先列出按钮、原字段和新字段。同为数值的字段之间切换也提示，因为业务含义可能变了。取消不写草稿，确认可一步撤销；不自动改写按钮或远端受理页，发布和权限维持原样。[三尺寸真实截图](docs/screenshots/2026-11-18/next/slicer-binding-dependencies/README.md)

## 2026-11-18 · 删除组件前检查会失效的同页按钮

- 从工具栏、右键菜单或 Delete／Backspace 删除切片器、明细表时，如果仍有可见的本页按钮引用它，设计器列出受影响的跨看板参数或 Excel 按钮。取消不写草稿，确认只占一步撤销；不自动更改按钮动作、别页或发布数据。删除无关组件或把依赖按钮一起删除时不弹窗。[三尺寸对照原图](docs/screenshots/2026-11-18/next/delete-button-dependencies/README.md)

## 2026-11-18 · 切换组件类型前提示依赖它的同页按钮

- 字段可保留也不代表按钮还能工作：如果切换会让跨看板参数按钮失去原同页切片器，或让 Excel 导出按钮失去原明细表，转换确认框会列出受影响的按钮和下一步。只检查当前草稿里能看到的按钮；不改写、不执行动作，不触碰发布版本或读者权限。取消零写入；撤销恢复原组件与按钮就绪状态。[三种视口的截图与验证范围](docs/screenshots/2026-11-18/next/chart-button-dependencies/README.md)

## 2026-11-18 · 更改图表类型前列出会丢失的字段和设置

- 从双数值的簇状柱形图改成饼图时，设计器先列出放不下的字段，以及依赖这些字段的排序、前／后 N 项。取消不写草稿；确认可撤销或重做。能保留字段、排序和前／后 N 项的转换仍然一步完成。只影响编辑器，既有发布和权限不变。[桌面确认框](docs/screenshots/2026-11-18/next/chart-conversion-guard/1440-warning.png) · [手机确认框](docs/screenshots/2026-11-18/next/chart-conversion-guard/375-warning.png) · [三尺寸前后对照与真实查询](docs/screenshots/2026-11-18/next/chart-conversion-guard/README.md)

## 2026-11-18 · 按钮配置：明确目标失效、读取失败和下一步

- 按钮的「构建」面板现在区分真正未配置的目标、已存但不再可选的目标、读取失败和账号无权读取。重读目标列表不覆盖旧选择；同看板跳转、同页筛选和 Excel 导出分别说明哪些字段或目标必需。手机上键盘选中跨看板受理页时可读完说明。「配置已齐」只指作者配置，不放宽发布读者的权限或数据检查。[手机改前](docs/screenshots/2026-11-18/next/button-action-readiness/before-stale-375.png)／[改后](docs/screenshots/2026-11-18/next/button-action-readiness/after-stale-375.png) · [三尺寸原图、保存重开与权限复核](docs/screenshots/2026-11-18/next/button-action-readiness/README.md)

## 2026-11-18 · 模型小地图不再挡住手机上的订单字段

- 超过 6 张表时，720 px 及以下的模型编辑页默认收起小地图，桌面仍默认展开。可用鼠标、Enter 或空格切换；查看小地图不改变模型、保存状态或当前选中的表。手机展开时为 128 × 96。[手机改前](docs/screenshots/2026-11-18/next/model-minimap/before-located-375.png)／[改后](docs/screenshots/2026-11-18/next/model-minimap/after-located-375.png) · [三尺寸实拍与测量](docs/screenshots/2026-11-18/next/model-minimap/README.md)

## 2026-11-18 · P1 柱形图／条形图键盘联动

- 已发布的单维度、单系列簇状柱形图和条形图可从标题处用键盘选择、多选或清除类别，与鼠标点击复用相同筛选。保留大类别数图表的原有缩放，区分 SQL NULL、空字符串和同名文本。修复文本集合筛选忽略空字符串及手机端更新图表时的指针错误。[三尺寸实拍与测试数据](docs/screenshots/2026-11-18/next/cartesian-keyboard-linkage/README.md)

## 2026-11-18 · 从模型搜索用键盘定位表和关联

- 搜索表或关联后按 ↓ 或 Enter，焦点移到首个可用结果。用方向键浏览，再按 Enter 或空格定位表或查看关联。Esc 回到当前搜索。手机上可以看到完整的搜索框和结果焦点环。[三尺寸前后实拍与焦点复核](docs/screenshots/2026-11-18/next/model-keyboard-find/README.md)

## 2026-11-18 · 设计器可直接重试保存草稿

- 自动保存未得到确认时，设计器持续显示「重试保存」。按 Enter、空格或点击即可保存当前草稿，焦点随保存状态更新，撤销记录保留。手机顶栏滚到最右也能看到重试。在服务器版本已变化时，设计器保留本页修改，并提示在新标签页核对最新草稿。[三尺寸前后实拍、真实版本冲突与 SQLite 核对](docs/screenshots/2026-11-18/next/draft-save-recovery/README.md)

## 2026-11-18 · 从组件库插入后定位新组件

- 在手动缩放的画布上，从组件库点击或用键盘插入普通组件、个人样式后，画布会滚到该组件。桌面保留组件库焦点，手机可直接绑定字段。手动拖放仍按落点放置。[三尺寸前后实拍、字段焦点与草稿核对](docs/screenshots/2026-11-18/next/insertion-reveal/README.md)

## 2026-11-18 · P2 从组件库插入个人样式

- 在组件库打开「个人样式」，可按名称与组件类型找到当前账号保存的外观。点击或用键盘激活一个样式即创建对应组件，一次撤销可移除它。手机插入后可直接选择字段。[三尺寸前后实拍与 SQLite 核对](docs/screenshots/2026-11-18/next/template-insertion/README.md)

## 2026-11-18 · P2 智能分析结果复核

- 设计器按指标显示参与计算和未计入的行数、范围、均值及日期首末值。异常候选逐项列出分组标签、返回行号和数值。原始文本可用键盘展开，插入草稿仍需确认。[三尺寸前后截图与 SQLite 核对](docs/screenshots/2026-11-18/next/smart-analysis-results/README.md)

## 2026-11-18 · P2 从页面与图层定位组件

- 点击图层或用键盘激活结果，设计器会切换到对应页面并在画布中显示该组件。组合按原规则选中，窄屏收起浮动抽屉，焦点回到「组件与图层」。[三尺寸前后实拍与测量](docs/screenshots/2026-11-18/next/outline-reveal/README.md)

## 2026-11-18 · P0 看板与设计器工作区

- 紧凑密度沿用当前账号的设置，同时作用于门户、发布看板和设计器。桌面设计区增宽 74 px、增高 58 px，1366 × 768 的报表默认显示比例由 51.15% 升至 57.19%。探索页移除了看板目录重复占用的内边距。[同页前后截图与完整测量](docs/screenshots/2026-11-18/next/work-area-density/README.md)

## 未发布 · 分支迁移

- 采用 main／dev／ai 三条长期分支；第一批仅纳入既有 CI 与仓库安全检查。权限、钻取及浏览器工具的旧分支保留等待逐项验证。

- 实际运行：[合成销售看板](docs/screenshots/2026-11-17/next/branch-migration/after.jpg) · [事业部切片器交互](docs/screenshots/2026-11-17/next/branch-migration/interaction.jpg)。

## 未发布 · 长期维护

- P0-01：草稿、已发布看板、导出与分析结果返回前复核当前会话、授权范围和关联版本。查询进行中发生撤权或版本切换时，不返回旧结果。
- 建立 P0–P3 优化待办；按现行三分支策略验证与审查，不修改数据结构，不自动合并或部署。

- P0-02：已发布查询、导出和内置业务记录根据发布快照的数据源和模型应用权限；未发布的切源不改变已发布结果的访问范围。无数据库结构变更。

## 未发布 · 2026-11-17 授权防护整合（已有本地浏览器证据）

- 从已核对的本地 `ec364a0`（tree `430e05314d955a5b3331c4fb2de076a2c9962a37`）整合 PR #2 `d3c7e23` 及其子 PR #4 `06baea1`，保留两条父系。复用已验证的查询响应边界与发布快照权限实现，不重建系统、不改数据库结构。
- 合并后的代码自动化通过：235 项本地测试、lint、双工作区类型检查、构建、真实 HTTP 启动、文件策略与依赖审计；详情见 TEST_REPORT.md。
- P0 本地实际截图已由父任务捕获，见本节下方授权防护链接；具体覆盖以 TEST_REPORT 为准。历史记录不推断当前远端发布状态。
- 文档沿用现行三分支与截图门禁，新增每项独立任务结束立即主动通知的完整字段。

- P0-01/P0-02 实际运行：[部门读者](docs/screenshots/2026-11-17/next/authorization-bundle/department.jpg) · [全量授权读者](docs/screenshots/2026-11-17/next/authorization-bundle/authorized.jpg)；详细测试见 [验收记录](TEST_REPORT.md)。

## 未发布 · P1-01 行级跳转字段完整性

- 本地 merge 纳入 #3 的共享字段解析器、表格错误提示及权限裁剪修复：缺失映射拒绝跳转，真实 NULL 保留 isNull，禁止部分映射退化为更宽查询；保留 P0 整合祖先。
- 扩展既有合成夹具，显式 `--drillthrough` 在新目录提供正常与缺字段双表及过滤目标；[浏览器操作清单](docs/drillthrough-review.md)。243 本地测试及 fixture API 自检通过，详见 TEST_REPORT。
- P1 截图未捕获，待父任务实际 Chromium 验收；已有 P0 图片不能替代。仅本地 AI 提交，未推送、未改 dev/main、未部署。

- 表格跳转：[有效行携带条件](docs/screenshots/2026-11-17/next/drillthrough-integrity/interaction.jpg) · [字段缺失留在原页](docs/screenshots/2026-11-17/next/drillthrough-integrity/blocked.jpg)。

- P1-02：加入可重复的浏览器回归，验证图表编辑、失败恢复、模型保存和 390px 画布；[真实运行截图](docs/screenshots/2026-11-17/next/browser-regression/README.md)。

## 未发布 · P1-03 数据源测试响应归属

- DataSourceDialog 在编辑表单、取消或卸载时作废旧连接测试；旧成功、错误及 finally 不再覆盖当前提示或停止新请求的加载状态。编辑后可立即重试，当前失败仍可恢复。保留验证、标签和 SQLite 凭据裁剪。
- 新增 8 个确定性异步回归，完整 CI 251 通过；复用维护中的浏览器工具新增显式 opt-in SQLite 延迟响应模式。[验收操作与截图计划](docs/browser-regression.md#p1-03--connection-response-recovery-opt-in)。已实跑 Chromium，见 [修复前后与实际重试截图](docs/screenshots/2026-11-17/next/connection-recovery/README.md)。指标绑定不在这次改动中。

## 未发布 · P2-01 可复现性能与并发报告

- 扩展现有制造 benchmark 为独占临时 SQLite + 真实 loopback Fastify，拒绝任意端口/数据路径；记录首批及 1/2/4/16 并发 warm 波次、完整请求结果、百分位、吞吐及错误分类。
- 金额/订单/数量以独立 SQL 对账，保留每个成功响应的校验与失败记录；新增 2 个确定性统计回归。没有引擎/依赖/架构改动或 CI 延迟阈值。
- lint/build/test:ci 253 通过；实际 2301 load、18408 query 全通过。[测量与限制](PERFORMANCE_REPORT.md)。未测试外部服务端数据库；截图由父任务另验，本地 AI 提交未发布。

- P2-01 [真实运行的基准看板](docs/screenshots/2026-11-17/next/query-performance/after.jpg)与 [性能数据](PERFORMANCE_REPORT.md)。未改变产品样式或引擎。

## 未发布 · P2-02 数据库兼容证据刷新

- 在当前 Next 源码上重跑隔离 SQLite（11）、MySQL 8.4.10（16）及 PostgreSQL 17.11（12）检查，刷新覆盖边界与复现方法，纠正外库 gate 文档中过时的环境描述。
- 完整 CI 253 本地测试通过；无产品/依赖/架构改动。SQL Server 仍无获准运行时，保留实库未验证，明确 3 项直接编译断言和真实实例 16 项验收步骤。
- 当前 Chromium 截图由父任务另行验收，尚无本轮截图；未推送、未变更 dev/main 或部署。

- 数据库复验：[SQLite 连接和字段目录实际截图](docs/screenshots/2026-11-17/next/database-matrix/after.jpg)。


## Stage 1 · 本地待浏览器验收

已实现全局授权目录搜索、收藏/最近直达、可收起主导航、本地密度偏好及紧凑看板命令栏；第二阅读栏默认关闭，保留目录/书签/筛选。尚无本增量截图；Chromium managed exec socket 限制，父任务需桌面终端实跑后再推广。详见 [范围与验收](docs/ui-stage1-navigation.md)。

- UI 阶段一：[三种宽度的真实前后对比及搜索截图](docs/screenshots/2026-11-17/next/ui-stage1-navigation/README.md)。

## Stage 2 · 本地设计器组件库（浏览器待验）

- 左侧新增可搜索的 25 类现有组件库及页面/图层切换；中间保留真实画布，右侧专注字段、类型与格式。组件库使用既有 addVisual，不会转换当前选中图表；移除重复的四个快捷新增入口。
- 原有保存结构、字段拖放、撤销/重做、查询与权限未改；窄屏侧板可独立开启，插入后进入构建面板。图标仅为类型示意，无虚构业务数据。
- 新增确定性测试与可选 Chromium 组件库流程，主动适配原默认浏览器新增动作。npm run ci：261 通过、0 失败/跳过；本轮未执行 UI 浏览器或截图。实际文件、范围、后续模板/导入/渲染器/事件边界和复现步骤见 [Stage 2](docs/ui-stage2-library.md)。仅本地 AI 提交，无远端操作。

- UI 阶段二：[真实三栏与三个视口对比](docs/screenshots/2026-11-17/next/ui-stage2-library/README.md)。

## 未发布 · Stage 3 首批：双分类轴热力图

- 新增真实 `heatmap` 类型与第 26 个组件：共享 X/Y 类别井、单数值井、既有 SQL/ACL 查询、ECharts canvas 模块、主题/色阶/数值标签配置、空数据与绑定错误提示。旧 JSON 不迁移。
- 单元格保留零和缺失区别；查询最多 5,000 行，渲染最多每轴 200 类与 20,000 网格；Top N 按单元格。单格交叉筛选复用现有宿主，明确不支持多格元组和层级下钻。
- 新增真实外部 SQLite 制造业关系对账、ACL、响应上限、非有限值、Fastify 保存重开/发布测试与 `--heatmap` 隔离夹具；[准确边界和浏览器步骤](docs/ui-stage3-heatmap.md)。完整 CI 263 项通过，详见 TEST_REPORT。
- 本任务无浏览器截图：父任务负责真实 canvas/预览/发布与 1440/1366/375 验收及截图；本地实现不等于 dev 发布验收。无远端操作、部署、真实数据或额外 Credits；其他新图表与按钮动作仍排队。

- 阶段三首个增量：真实热力图。[编辑、发布、联动和三种宽度实际截图](docs/screenshots/2026-11-17/next/heatmap/README.md)。

## 2026-11-17 · Stage 3 trend KPI local candidate

Added a real date-grained trend KPI with latest value, previous-valid-period comparison and accessible SVG sparkline; bounded latest-120 query through existing ACL/BI engine, metric library eligibility 27, heatmap preserved. See [behavior, code locations and reproducible browser sequence](docs/ui-stage3-trend-kpi.md).

Validation: `npm run ci` passed (266 tests, 0 failures/skips; ESLint, both TypeScript workspaces, Vite build and real runtime/SQLite checks). Focused query/ACL/date/save/reopen/publish and React formatting tests passed. Opt-in `--trend` fixture independently reconciled published monthly orders for full and department roles. Python browser harness syntax checked; tracked-file guard passed. Real browser screenshots remain pending parent Chromium acceptance at `docs/screenshots/2026-11-17/next/trend-kpi/` (directory/evidence not yet created). No browser pass, external DB certification, remote push, dev promotion or deployment claimed. Other card types and typed actions remain planned.

- 趋势指标卡：试验 SQLite 和真实 Chromium 验证组件插入、重开发布、1440／1366／375px、部门权限。[运行截图](docs/screenshots/2026-11-17/next/trend-kpi/README.md)。

## 2026-11-17 · UI4-01 same-report interactive button (local candidate)

- Added real navigation-button component, designer property panel and persisted publication configuration; optional explicit single-value typed context mapping retains destination query permissions.
- Malformed/missing/conflicting mappings fail closed. Published scoping removes denied-field buttons and inaccessible page actions. Editor mode only selects; reader/saved preview supports native button activation.
- 269 local automated tests and complete CI pass. Browser screenshots, remote CI and dev promotion remain the parent gate, not claimed here. See [scope and reproducible acceptance](docs/ui-stage4-buttons.md).

- 交互按钮同页组导航：[设计配置、选值、目标结果及权限的真实 Chromium 截图](docs/screenshots/2026-11-17/next/buttons/README.md)。

## 2026-11-17 · UI4-03 plain-text dialog button (local candidate)

- Added configurable native dialog action to existing interactive buttons, with bounded plain text, report-theme colors, responsive portal, keyboard close/focus return and fullscreen-aware event handling. Existing navigation and parameter behavior retained.
- Empty titles preserve editing state and render “说明”; HTML-like content and URLs stay plain text. Dialog save/reopen/publish and visual permission scoping are covered by real SQLite/Fastify tests.
- Full CI: 271 passed, zero failures/skips. Actual browser focus/fullscreen/screenshots and remote promotion remain the parent gate. [Scope and acceptance](docs/ui-stage4-dialog.md).
- Refresh is not implemented: current server 45-second cache needs bounded report/page/user-scoped refresh design; no cache bypass or global invalidation added.

- 开发说明弹窗动作：真实 Chromium 验证三视口、全屏 Escape、焦点与筛选保持。[截图](docs/screenshots/2026-11-17/next/dialog/README.md)。

## 2026-11-17 · UI4-05 current-page Excel button (local candidate)

- Added configurable export of an existing same-page detail table from a published view only. Reuses production table query/XLSX path with the target's filters, navigation context, authored configuration and server permissions.
- Denied/missing/preview targets cannot initiate export; duplicate activations are suppressed and changed context cancels pending downloads. Server permission denial/revocation produces no file. No arbitrary SQL, URL, cross-report or full-database export.
- Full CI 273/273 passes; real SQLite/API workbook IDs match independent SQL, including target-owned filters. Parent verified true Chromium downloads at three widths, 991 filtered/3,000 cleared and no-export denial. Screenshot/remote promotion remains parent responsibility. [Report](docs/ui-stage4-excel.md).

- 同页明细表 Excel 按钮：[配置、下载和无导出权限截图](docs/screenshots/2026-11-17/next/excel/README.md)。

## 2026-11-17 · UI5-01 component library drag

- Add native desktop drag-to-insert at scaled canvas drop position, including over existing visuals without changing their bindings.
- Preserve keyboard/click insertion and field dragging; clear canceled drag state, validate position/type, fit tiny pages, reuse undo/redo and saved document format.
- Acceptance/fixture: [UI5-01](docs/ui-stage5-library-drag.md). Browser screenshots and remote promotion pending parent verification.

- 组件库拖入画布：[修改前后、缩放与真实字段绑定截图](docs/screenshots/2026-11-17/next/library-drag/README.md)。

## 2026-11-17 · MR-01 compact mobile reading

- Add explicit phone reading toggle for safely reflowable published pages, preserving original keyed components, filters and desktop configuration.
- One-column readable cards/buttons/tables/simple charts; clear fallback for connectors, freeform and overlapping composition.
- Desktop/designer/PDF remain fixed; PNG capture temporarily uses original geometry. [Scope and browser gates](docs/ui-mobile-reader.md).

- 看板手机单列阅读：[同屏前后、筛选和回退实拍](docs/screenshots/2026-11-17/next/mobile-reader/README.md)。

## 2026-11-17 · UI5-02 library preferences

- Account-scoped local favorites and latest12 successful library insertions, integrated with category/search and desktop drag/keyboard/tap.
- Accessible sibling star controls; canceled dragging doesn't count. Malformed/denied storage handled without breaking insertion.
- No backend/schema/permissions change or report content stored. [Scope and acceptance](docs/ui-stage5-library-preferences.md).

- 收藏和最近使用：[前后、重开和手机实拍](docs/screenshots/2026-11-17/next/library-preferences/README.md)。

## 2026-11-17 · UI5-03 visual positioning lock

- Discoverable native lock/unlock toolbar control, designer-only badge and protected xywh; content/style remains editable.
- Atomic mixed positioning guard across pointer, keyboard, resize, align/distribute and flow arrangement; undo/redo and saved optional metadata.
- No published BI/ACL semantics change. [Scope and acceptance](docs/ui-stage5-position-lock.md).

- 组件位置锁定：[前后与多选、发布实拍](docs/screenshots/2026-11-17/next/position-lock/README.md)。

## 2026-11-17 · UI5-04 personal appearance presets

- Save/apply/delete bounded account-local named appearance presets for KPI cards and selected standard charts, same-type only.
- Explicit safe-leaf allowlist excludes business content/identifiers, field format, URLs and actions; applying preserves target configuration/geometry/lock and supports undo.
- Existing brush/card-template systems unchanged; no backend or dependencies. [Scope](docs/ui-stage5-style-templates.md).

- 个人样式模板：[前后、重开及窄屏截图](docs/screenshots/2026-11-17/next/style-templates/README.md)。

## 2026-11-17 · CH-03 bubble chart

- Add explicit required X/Y/area bubble binding and positive-area square-root diameter semantics, dedicated size/opacity controls and invalid-row warnings.
- Reuse existing scatter renderer/query/ACL while preserving old Scatter behavior; escaped raw-value tooltip, selections and5000 cap.
- Real synthetic SQL reconciliation and browser fixture8817. [Scope and values](docs/ui-bubble-chart.md).

- 独立气泡图：[配置、实际渲染、悬停与权限验证截图](docs/screenshots/2026-11-17/next/bubble/README.md)。

## 2026-11-17 · UI4-06 guarded PDF button

- Add published-only authorized whole-report PDF action with explicitly saved-filter/original-geometry semantics.
- Reuse capture/PDF pipeline, fresh scoped snapshot and client query nonce; server-keyed session-bound comparison fingerprint enforces each PDF query and final download authority.
- Existing published PDF menu shares guard; draft menu, PNG and Excel unchanged. [Scope/acceptance](docs/ui-stage4-pdf.md).

- 授权 PDF 按钮及发布菜单复用：[截图与下载验证](docs/screenshots/2026-11-17/next/pdf-button/README.md)。

## CH-04 目标进度卡（本地候选）
- 新增独立实际/目标双数值卡，真实聚合、差额与完成率、无目标不伪造进度；保留原仪表和指标卡。
- 设计器组件库/字段槽/格式/保存发布接入，简单手机阅读支持。
- [口径、测试与浏览器步骤](docs/ui-progress-card.md)。截图与GitHub/dev门禁待执行。

- 目标进度卡：[真实绑定、筛选和手机截图](docs/screenshots/2026-11-17/next/progress-card/README.md)。

## UI4-07 静态外部链接（本地候选）
- 按钮新增作者显式HTTPS地址，域名指示、目的地确认、键盘操作和no-referrer/noopener新标签。
- 不插值/传递业务数据；拒绝IP、本地名称、凭据、参数、端口、非HTTPS与动态占位符。域名实际解析/外站重定向不作安全承诺。
- [实现边界和验收](docs/ui-stage4-external-link.md)，截图/远端待父任务。
- 原生浏览器发现确认框初始焦点可能落到外链；修复为 showModal 后显式聚焦关闭，避免默认连续 Enter 离开看板，保留 Escape/触发按钮焦点恢复。

- 静态外链按钮：[设计器和三视口确认实拍](docs/screenshots/2026-11-17/next/external-link/README.md)。

## UI4-08 授权跨看板按钮（本地候选）
- 从授权发布目录选择目标，不保存/传递名称、页面、过滤或业务参数；发布来源剔除无权限/不可用目标配置。
- 点击重查目标权限后走既有Viewer，目标再独立验证；在途防重复和过期结果。
- [详细边界与验收](docs/ui-stage4-report-link.md)，截图/远端门禁待父任务。

- 跨已授权看板跳转：[源/目标、尺寸和撤权实拍](docs/screenshots/2026-11-17/next/report-link/README.md)。

## UI6-01 重置本页临时筛选
- 新增发布阅读按钮动作，恢复作者切片器默认，移除本页临时阅读/跳转筛选与点选/下钻。
- 保留固定条件、强制权限、其他页条件与原清除按钮语义；不强制刷新缓存，不修改保存配置。
- [实现与验收](docs/ui-stage6-reset-filters.md)；[真实交互截图](docs/screenshots/2026-11-17/next/reset-filters/README.md)。

## CH-05 雷达图（本地候选）
- 新增真实3–8数值轴、可选比较类别，复用BI聚合和权限，最多12类且缺失不伪零。
- 负值、零值、独立轴范围提示、完整格式tooltip与同页类别联动；专属圆形/多边形、填充/线宽/点设置。
- [语义、官方依据、测试和验收](docs/ui-radar-chart.md)。真实截图和远端门禁待父任务。

- 雷达图：[真实 Chromium 1440/1366/375、样式保存重开发布、点选 3,000→996、授权范围与缺失提示](docs/screenshots/2026-11-17/next/radar/README.md)。

## UI1-02 手机筛选条操作区（本地候选）
- 分离窄屏筛选操作行和长条件列表，修复清除动作与条件重叠；44px控件、固定条件锁标识、可访问列表。保留原筛选/ACL逻辑。
- [范围与原生验收](docs/ui-mobile-filter-bar.md)。浏览器截图和远端门禁待根任务。

- 手机筛选条：[真实 Chromium 320/375/1366/1440、前后对照、长条件和深色](docs/screenshots/2026-11-17/next/mobile-filter-bar/README.md)；组合 CI 311通过，隔离数据权限和保存快照不变。

## UI1-03 手机单列文本防裁切（本地候选）
- 长标题按文本/字号/换行预留有界高度，溢出采用安全对齐和可滚动、不压缩的纯文本子块；原画布/保存/导出尺寸不变。
- [实现与验收](docs/ui-mobile-plain-text.md)，真实浏览器与远端待根任务。

- 手机单列文字：[真实 Chromium 320/375/1366/1440 与原尺寸 PNG](docs/screenshots/2026-11-17/next/mobile-plain-text/README.md)；314项自动化通过，保存快照不变。

## UI4-04 真实回源刷新（本地候选）
- 新增授权已发布页刷新按钮与有界、限频、会话/页/发布/ACL绑定的缓存代次，真正读取源而非清客户端假刷新。
- 保持筛选/权限与其他页/用户缓存；过期/旧代次不自动退旧缓存，UI显示pending/cooldown/过期。
- [单实例范围与验收](docs/ui-stage4-data-refresh.md)。旧顶栏软刷新、PDF保存筛选语义不变；截图/远端门禁待验。

- 回源刷新：[真实 Chromium 1440/1366/375、普通缓存不变、受限范围和 Excel](docs/screenshots/2026-11-17/next/source-refresh/README.md)；组合 CI 317通过。

## UI5-05 持久化组件组合（本地候选）
- 多选成组/解组、整组选中和移动，位置锁/几何兜底、撤销重做，复制重映射组标识，图层组合提示。
- 不改变查询/ACL/发布原几何；首版无嵌套或组缩放，对齐/自动整理先解组。[验收与边界](docs/ui-visual-groups.md)。

- 持久化组件组合：[真实 Chromium 1440/1366/375、拖动复测、独立副本与发布权限](docs/screenshots/2026-11-17/next/visual-groups/README.md)；全量 CI 323 项通过。

## CH-06 瀑布图候选
新增有序类别+正负变化聚合、准确跨零矩形、完整范围总计与缺失停止说明；绑定/格式/颜色/柱宽/保存发布/类别联动。新增SQLite/SVG回归与8842合成夹具。实际浏览器与dev门禁待验，见docs/ui-waterfall-chart.md。

- 瀑布图：[真实 Chromium 1440/1366/375、实际跨零、联动、总计、缺失与授权遮蔽](docs/screenshots/2026-11-17/next/waterfall/README.md)；组合CI 326 项通过。

## CH-07 排名卡候选
增加单次授权SQL的TOP/BOTTOM排名、名次徽标与格式化值、原生类别选择；NULL末尾不补零、并列竞争名次/限界提示。作者配置方向/数量/字号/颜色，简单手机单列支持。8844合成夹具和实际自动化测试；原生截图及远端待验。见docs/ui-ranking-card.md。

CH-07原生门禁纠错：修复草稿排名查询参数被省略与即时查询key遗漏；只加direction/count，不因颜色/字号重查。新增真实序列化草稿API及hook key回归，待原生复验。

- 排名卡：[真实 Chromium 1440/1366/375，草稿 TOP3→BOTTOM2、保存发布、键盘与触控、NULL和并列截断](docs/screenshots/2026-11-17/next/ranking-card/README.md)；全量331项通过。

## UI4-09 本页按钮筛选候选
新增显式 typed 单值映射动作、阅读页来源条件和本页恢复；服务器仅收紧不相容查询，不改 ACL。真实 SQLite 合成 670→6；实际浏览器和 dev 门禁待验。见 docs/ui-page-filter-button.md。

- 同页筛选按钮：[真实 Chromium 1440/1366/375、670→6、精确明细和只清本页](docs/screenshots/2026-11-17/next/page-filter-button/README.md)；组合 CI 336 项通过。

## UI5-06 设备预览候选
新增固定同源真实iframe视口与只读保存草稿查看模式；原有编辑/普通预览/发布不变。五种预设、手机原版/安全单列、键盘关闭恢复焦点；动作及下载禁用。见 docs/ui-device-preview.md，原生截图待验。

- 设备预览：[真实 Chromium 核验5种CSS视口、375触控与只读权限](docs/screenshots/2026-11-17/next/device-preview/README.md)；完整 CI 340项通过。

## UI4-10 跨看板单键参数候选
新增目标页明确受理声明、授权同源目录、真实源值证明、opaque上下文和目标服务器mandatory过滤。源固定条件不作为客户端临时条件发送；上下文模式服务器禁止导出/回源混用。普通无参跨报告跳转不变。无迁移/新服务；原生和远端尚待门禁。详见docs/ui-report-parameter.md。

- 客户键跨看板：[真实 Chromium 1440/1366/375、精确20行、会话隔离、缺失和撤权拒绝](docs/screenshots/2026-11-17/next/customer-parameter/README.md)；组合 CI 345项通过。

## UI5-07 个人纯样式交换候选
新增单模板JSON导出、严格文件检查、独立预览和确认新增；不覆盖、不自动应用、不交换字段/数据/交互。保持原账号隔离和应用撤销。见 docs/ui-style-transfer.md，真实截图待验。

- 个人样式交换：[实际文件、下载回读、前后外观、账号隔离和Chromium三尺寸](docs/screenshots/2026-11-17/next/style-transfer/README.md)；组合 CI 348项通过。
## CH-08（本地候选，未发布）
- 增加两阶段桑基数据绑定、授权聚合、编辑样式与持久化、双字段边选择；缺失/非正与截断提示。
- 真实SQLite/HTTP与ECharts SVG验证；真实浏览器截图、GitHub/dev由根任务验收，不提前标记。

- 两阶段桑基图：[真实 Chromium 1440/1366/375、3条合65、单边双字段联动和权限](docs/screenshots/2026-11-17/next/sankey/README.md)；组合CI 350项通过。

## UI-F01 · 工作区设计系统与键盘导航

- 逐项评估 11 个工具，隔离实跑 Pro Max 生成设计参考；保留现有 CSS 与 Lucide，不引入运行时依赖。
- 工作区引入语义密度、图标和焦点样式；Tab 可直达主区，Ctrl+K 搜索支持方向键、Home/End 和 Escape；保持原权限目录、原生链接和中文输入。移动导航触控目标、双主题及 reduced-motion 通过实际浏览器检查。
- [真实 Chromium 前后与交互证据](docs/screenshots/2026-11-17/ui-foundation/README.md) · [设计系统](UI_DESIGN_SYSTEM.md) · [工具评估](UI_TOOLING_EVALUATION.md)

## 2026-11-17 — UI quality foundation and accessible login

- Added pinned dev-only Node Playwright/axe, isolated synthetic SQLite browser fixtures and separate UI-quality CI workflow; kept existing Python regression.
- Added 1440/1366/375 viewer checks and desktop chart create/bind/save/reopen checks. Fixed missing accessible labels on auth inputs, found by the real axe scan.
- Local: lint/typecheck/build, 353 Node tests, dependency audit passed; real Chromium: 4 passed and 2 intentional desktop-authoring skips. Full accessibility does **not** pass: remaining viewer findings are documented.
- [Test report](UI_TEST_REPORT.md), [real screenshots and machine-readable findings](docs/screenshots/2026-11-17/ui-quality/). Remote CI not yet verified; no main merge or production deployment.

## UI-F04 · 阅读器无障碍三项重点修复

- 全局搜索展开状态移到真实按钮，保留键盘/原生链接；阅读操作文字对比度达标；表格仅在溢出时提供具名可聚焦滚动区。
- 真实 Chromium 浅深三尺寸检验和实际 axe 复测；测试不改动已有报表和 revision。桌面仍有 9 个对比度节点，继续单独处理。 [实拍与记录](docs/screenshots/2026-11-17/ui-a11y/README.md)。

## UI-F03 · 原生 Storybook 组件中心

- 16 个原生组件 stories：按钮、筛选、导航布局、弹窗、组件库、ECharts、指标卡与表格。使用独立、可复现的合成 props，不访问业务 API。
- 开发依赖锁定 10.6.7。真实 Chromium 28 项通过，包含 1440/1366/375 浅深、键盘和交互；完整应用 353 项，生产 JS/CSS SHA-256 与上轮一致。见 [组件目录](UI_COMPONENT_CATALOG.md) 与 [截图](docs/screenshots/2026-11-17/ui-component-catalog/README.md)。

## 未发布 · 2026-11-17 Storybook 开发依赖安全修复

- 全量 npm audit 发现并阻止了组件中心的 4 项中等依赖链告警（2 个底层漏洞），未忽略开发依赖或强制降级 Storybook。
- 仅对 docgen 插件的 glob 依赖限定 14.0.6，复用既有已修复 minimatch 11.0.8，移除 3 个旧嵌套依赖；应用依赖版本不变。
- 新增并执行 2 项 ESM API 兼容性测试，每次组件中心构建自动运行。干净 npm ci、全量 audit（全部严重级别 0）、353 项应用回归、类型检查和构建通过；真实组件浏览器复测 28 项通过。
- [修复依据、许可证来源与限制](docs/security/STORYBOOK_DEPENDENCY_REMEDIATION.md) · [真实图表运行截图](docs/screenshots/2026-11-17/storybook-security/echarts-1440.jpg) · [375px 深色截图](docs/screenshots/2026-11-17/storybook-security/library-dark-375.jpg)。组件截图使用明确标识的合成数据，不代表真实数据库兼容性验证。未发布生产。

## 2026-11-17 — Real business browser regressions

- Promoted authorized single-customer report navigation and same-page filter action into repository-native Playwright, using fresh synthetic SQLite fixtures at1440/1366/375.
- Real six business cases passed in combined 10-pass / 2 intentional-skip run (78.6s): customer target20 unique authorized orders; linked count/table670→6→670; published definition unchanged. No app runtime or dependency modifications.
- Test seeder flags can now target an explicitly empty owned temporary directory while preserving previous invocation behavior.
- [Run report](UI_TEST_REPORT.md), [screenshots/results](docs/screenshots/2026-11-17/ui-business/), [test guide](docs/ui-business-regression.md). No remote CI/push/dev merge claimed by this local task.

## 2026-11-17 — Sankey pointer lifecycle regression repair

- Actual edge-pointer testing found a375px ECharts stale-edge mouseout failure (`getRawIndex`). Preserved genuine failing screenshot and result instead of suppressing the error.
- Made entering/updating/leaving Sankey synchronous while retaining lazy updates for other charts; no query/configuration or dependency replacement.
- Real pointer A→B/A→A/clear now yields SUM(weight)69→20→15→69 at1440/1366/375. Final3/3 browser checks passed with painted-right-stage screenshot readiness;355Node tests/lint/build passed.
- [Before/after evidence and limitations](UI_TEST_REPORT.md), [actual captures](docs/screenshots/2026-11-17/chart-linkage-fixed/).375 single-column Sankey and touch behavior remain unsupported/unverified respectively. No main merge or production operation.

## 未发布 · UI-F05 导航文字对比度（本地验证候选）

- 修复真实 axe 发现的桌面导航/顶栏九处文字对比度问题：仅在导航与顶栏复用现有语义文字色、强调色，不改变报表配色与配置。
- 新增两主题、三视口、连续三次计算颜色稳定性测试，局部 axe 与完整 UI 回归均保留。358 自动化通过；真实 Chromium UI 7 通过、2 项计划内跳过。
- 已测试状态未报告 axe violations，但登录插图、工具栏及动态表格仍有 incomplete 人工检查项，不宣称全产品合规。
- [真实截图与测试证据](docs/screenshots/2026-11-17/ui-shell-contrast/README.md)。尚未推送或合并 dev/main；无生产操作。

## 未发布 · 2026-11-17 组件中心实际浏览器 CI 门禁

- 原 UI quality 仅构建 Storybook；现增加 `npm run test:storybook`，复用已有 Playwright Chromium，在 loopback 静态目录实际检查弹窗 Escape/焦点恢复、375px 浅深主题搜索/溢出与只读 HTTP 路径边界。
- 新增文件路径/符号链接隔离单测，服务只读取已构建组件目录，不启动业务 API，不产生费用。原 Python 28 项组件套件保持不变。
- 本地原生运行：应用 CI 356/356、运行时验证、组件构建/依赖契约、路径隔离 1/1、Node 浏览器 4/4 通过，全量依赖审计 0。远程 Actions 仍须推送后核验，未声称已运行。
- [实际弹窗](docs/screenshots/2026-11-17/catalog-hosted-gate/dialog-open.jpg) · [375px 深色搜索](docs/screenshots/2026-11-17/catalog-hosted-gate/library-dark-375.jpg) · [测试范围及可复现视觉基线建议](docs/STORYBOOK_HOSTED_GATE.md)。截图差异门禁仅有建议，未标为已实现。

## 2026-11-17 — Bounded visual-regression method

- Added separate actual screenshot assertions for dense desktop navigation and narrow active-filter controls, preserving functional browser tests and task screenshots.
- Fail-closed official environment/review fingerprint; default comparisons cannot create or update snapshots. Controlled Ubuntu artifact-generation/review procedure documented, not activated in CI here.
- Explicit Debian/system-browser local method:2 generated and2 compared successfully. Fallback golden files remain ignored; [actual evidence and limitations](UI_TEST_REPORT.md). No approved Ubuntu goldens or hosted visual-pass claim.

### Scoped Ubuntu visual baseline candidate generation
- Added a read-only candidate job restricted to `feature/ui-visual-baseline`; ordinary AI/dev/main/PR events cannot regenerate goldens.
- Pinned official actions, exact Node and lockfile browser, environment/font drift fingerprints, three-day allowlisted artifacts with source provenance. Candidates require separate technical visual review before a normal comparison gate.
- Local YAML/security-shape checks, shell syntax and lint pass; hosted execution is not yet claimed.

- Visual CI: approved two genuine Ubuntu Chromium regions (desktop navigation, mobile active filters) from the pinned browser; default comparisons are read-only and can retain failure-only expected/actual/diff screenshots. See [operating guide](docs/ui-visual-baselines.md).


## UI5-08 草稿查询恢复候选
区分纯草稿revision变化409，所有原安全拒绝不放宽；真正编辑器同请求身份最多一次恢复，其他上下文不自动重试。增加真实SQLite竞争与实际hook回归。见 docs/ui-draft-query-recovery.md。

UI5-08真实Chromium验收：实际样式autosave导致安全409后，指标卡与明细各自有界自动恢复200；未再次人工刷新，已发布快照不变。[三张截图与脱敏时序](docs/screenshots/2026-11-17/next/draft-recovery/README.md)。

UI5-08 新视觉候选整合实拍归档：真实设计器保存竞争有界恢复，1440/1366截图及脱敏时序，保留安全拒绝、发布快照不变；[证据](docs/screenshots/2026-11-17/next/draft-recovery-integration/README.md)。仅本地验收，未推送或晋升。
## CH-09（本地候选，未发布）
- 新增真实箱线图：原始字段精确频数、服务端R7及IQR须线、n与异常数，禁止部分样本冒充完整分布。
- 新增作者绑定/格式/样式、保存发布、授权分类联动及实际SQLite/SVG测试。浏览器截图和GitHub发布待根任务门禁。
- CH-09 原生证据：三尺寸、真实指针、全等组鼠标/Enter、清除和权限拒绝通过，[实拍与说明](docs/screenshots/2026-11-17/next/boxplot/README.md)。修复全等细线选择困难，不改变统计。远端发布待根任务。
- CH-09 当前18ddc552集成版原生复验通过：[当前6张截图与验证范围](docs/screenshots/2026-11-17/next/boxplot/README.md)，统计/联动/全等键盘/权限均核实；完整CI368通过，远端发布仍待根任务。

## 未发布 · 数据连接列表与详情工作流

- 手机窄屏切换连接列表/详情，键盘选中后聚焦详情；返回恢复原连接行焦点与筛选。桌面保留列表/详情双栏，局部优化间距。
- 检查/编辑动作不再指向已被搜索或引擎筛选隐藏的连接。保存保留仍然匹配的搜索和引擎，仅清除会隐藏新建/改名条目的条件。
- 不改变后端、密码处理、权限、数据库结构、全局样式或视觉基准。新增选择与保存筛选测试及真实浏览器脚本。
- 本地整合候选 372 项测试通过；真实 Chromium 三尺寸 SQLite 流程通过。[前后截图与测试边界](docs/screenshots/2026-11-17/datasource-integration/README.md)。远端完整门禁由发布流程执行，未部署生产。

前序 `27e8595`（草稿恢复）与 `3009341`（真实箱线图）均已验证并同步 dev；各有独立 GitHub 验证和真实浏览器证据。本数据源任务使用后者为整合基线。

## 未发布 · 模型关联搜索与键盘导航

- 模型导航增加「表 / 关联」切换，独立保留两类搜索；按表、架构、字段、基数和启用状态查找已有关系，显示端点和状态。
- 原生按钮支持 Enter/点击打开原有关系配置面板，聚焦并在关闭后返回；缺少端点的关系不可打开。手机关系结果区显示完整首行。
- 不改变关系模型、SQL 生成、查询、保存接口或权限。整套 CI 374 通过；真实 Chromium 三尺寸导航后完整已保存 JSON、revision 与 updatedAt 均不变。[真实截图及验证边界](docs/screenshots/2026-11-17/model-relationship/README.md)。

## 2026-11-17 · 草稿指标保存后定位

- 使用现有 measures 接口返回的 ID，在刷新后的授权目录展示新指标、真实口径和模型入口；保存不再清空搜索。
- 新草稿独立定位并获取焦点，匹配搜索不重复显示，支持收起和刷新后查找；局部紧凑布局适配 375px。
- 374 项测试及三尺寸实际 SQLite/Chromium 流程通过；已发布 JSON 不变，查看者写入403且无数据变更。[截图与真实测试范围](docs/screenshots/2026-11-17/metric-location/README.md)。2026-11-17 已验证 `8eaa1e55ee6d30df77f1fdc511796b57504e8108` 全部门禁通过并同步 AI/dev：[UI CI](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44124524139)。main/生产未变更。

## 未发布 · 组件搜索恢复与键盘定位

- 组件库搜索支持定位首项而不误插入、Esc 清空、显式清空与重置分类/收藏筛选；空收藏、最近列表和无匹配项提供可操作提示。保留原插入、拖拽与浏览器收藏。
- 无新增依赖、后台/权限/查询/发布协议变更。关键文件：`ComponentLibrary.tsx`、`next-studio.css`、组件单测及 `component-search.spec.mjs`。
- 本地完整CI374通过；真实SQLite+Chromium基线3/3、修改后3/3（1440/1366/375）通过，含焦点、实际插入与无横向溢出。[证据与范围](docs/COMPONENT_SEARCH_WORKFLOW.md)。此项尚未推送/合并，托管门禁待执行。

## 未发布 · 看板目录与筛选键盘进入

- 打开目录与筛选后聚焦现有关闭控件，立即 Esc 可关闭并返回触发按钮；保留非模态 Tab 顺序和原有页面/筛选行为。
- 仅调整 Viewer 的焦点引用与打开效果，不改 SQL、数据模型、接口、权限或布局。CI 374 通过，真实三尺寸前后验证与 3 项 Playwright 回归通过。[截图及范围](docs/screenshots/2026-11-17/viewer-rail-focus/README.md)。

## 未发布 · 失效指标值项的显式恢复

- 失效指标字段井新增「替换为现有指标」和显式应用；选择不保存，应用只改当前 measureId，保留原 itemId/显示名/格式/排序/前 N 关联。
- UI 明确提示配置继承及仅修改草稿，无候选时显示指导。复用已有自动保存与撤销重做，不改变引擎或发布版。
- 376 项测试、三尺寸真实浏览器和真实 SQLite 查询通过；恢复金额183830209.57与发布参考一致，发布 JSON 不变。[截图、报告与范围](docs/screenshots/2026-11-17/measure-recovery/README.md)。未推送，待整合门禁。

## 未发布 · 登录与首次设置的可点击字段标签

- 为登录及首次设置的真实可见标签关联唯一输入ID；点击用户名、密码、显示名或确认密码标签可聚焦字段，保留原 aria-label、自动填充与认证规则。不改共享Field、查询、权限或服务。
- 原插图已 aria-hidden、已有减弱动画与 alert，本项未冒称修复它们；UI-F07其余人工复核保留。[范围与真实证据](docs/LOGIN_LABEL_ACCESSIBILITY.md)。
- 原生CI378通过；独立旧版6/6复现缺陷，修改后1440/1366/375登录与一次性空SQLite设置6/6通过；全登录axe零违规但保留incomplete。无新增依赖，尚未推送/合并/生产部署。

## 未发布 · 系统数据集键盘标签页

- 表选择器支持左右方向循环、Home/End、roving TabIndex 和明确 tabpanel 标签关联，保留原点击、搜索、可见性及未保存草稿。
- 不修改接口、权限、schema、依赖或全局样式。380 项测试与三尺寸真实 SQLite/Chromium 流程通过；合成表显示名真实保存/重开，发布版不变。[截图与测试边界](docs/screenshots/2026-11-17/dataset-keyboard-tabs/README.md)。待整合发布门禁。

### 数据集 UI 测试凭据加固（本地候选）
- 新数据集浏览器流程改用每测试随机凭据；受控临时助手仅更新合成账号哈希并撤销旧会话，不传入服务环境或记录明文。
- 删除 README 固定测试密码，保留原种子脚本以兼容历史流程；不把旧密码迁移到新文件。
- 381项测试与真实三尺寸复验通过，重新归档最终截图和哈希；未推送，待远端验证。

## 未发布 · 明细表键盘排序

- 原有排序表头改为具名原生按钮，支持 Enter/空格，活动列提供 aria-sort；焦点轮廓位于单元格内部，避免被现有裁切隐藏。
- 保留作者颜色/字体、原有比较器、NULL/合计/排序方向和回调，不改 SQL、接口或数据结构。CI381 及真实三尺寸/3项 Playwright 通过。[实拍与验证范围](docs/screenshots/2026-11-17/table-sort/README.md)。作者保存路径未在本任务另行认证。

## 2026-11-18 · Random manufacturing test logins

- Replace fixed credentials in the synthetic manufacturing seed, benchmark, and Node/Python browser fixtures. Runtime auth and test role scopes are unchanged. A private generated file is Git-ignored and the tracked-file gate rejects it.
- 382 core checks, 40 Node browser checks (2 planned desktop-only skips), and six Python browser scripts passed. [Actual screenshots](docs/screenshots/2026-11-18/random-fixture-credentials/README.md).
- The `picomatch` dependency audit is unchanged and blocks promotion to `dev`. [Dependency and exposure assessment](docs/security/picomatch-dependency-assessment.md).

## 2026-11-18 · 纺织查看端验收账号

- 两种纺织预览每次运行分别为编辑者和查看者生成随机密码。命令行输出私有 JSON 的路径，重跑后需要重新登录。手工预览说明已更新。[验证记录](docs/screenshots/2026-11-18/next/textile-viewer-credentials/README.md)

## 2026-11-18 · 受限设计者打开智能分析

- 字段面板沿用已授权保存模型中的技术字段标记，只有全局编辑者会在打开时刷新数据源公共列。拥有看板设计权的查看者可以直接分析自己可见的页面。真实 Chromium 1440/1366/375px 共 9 项通过，归档六张实拍。[本地验证与截图运行脚本](docs/screenshots/2026-11-18/next/smart-analysis-scope/README.md)

## 未发布 · P0 看板入口重构

- 把授权发布目录移到侧栏顶部，每个看板只保留一个直达入口；默认、当前、收藏及最近访问按优先级排序。保留深链接、全局搜索、账号偏好、移动端键盘焦点及授权边界。
- 真实 Chromium 对比：[1440 改前](docs/screenshots/2026-11-18/next/p0-dashboard-navigation/before-1440.jpg)／[改后](docs/screenshots/2026-11-18/next/p0-dashboard-navigation/after-1440.jpg) · [375 改前](docs/screenshots/2026-11-18/next/p0-dashboard-navigation/before-375.jpg)／[改后](docs/screenshots/2026-11-18/next/p0-dashboard-navigation/after-375.jpg)。详见 UI_TEST_REPORT。

## 2026-11-18 · 从组件库插入并配置图表

- 选择报表组件后，可在「构建图表」各字段槽浏览当前角色可用的字段和指标，再确认添加或替换。原有聚合、样式和拖放入口继续使用同一份草稿。
- 窄屏从键盘插入时，焦点交给打开的构建面板。键盘返回组件库会恢复搜索焦点和搜索词。桌面可连续插入或在收起检查器时拖入组件。[三个尺寸的实际操作](docs/screenshots/2026-11-18/next/chart-authoring/README.md)

## 2026-11-18 · 状态卡

- 组件库增加独立的「状态卡」。可绑定一个数值指标，为每个阈值指定状态文字、图标和判断顺序。真实零参与规则判断，空结果显示「无数据」，有值但未命中规则时保留数值并显示「未匹配规则」。[编辑、发布和受限读者的实际页面](docs/screenshots/2026-11-18/next/status-card/README.md)

## 2026-11-18 · P1 新增交互按钮传递跨看板参数

- 新按钮现在可以选择「跨看板传递单个授权键」，保留文字、图标、背景色、文字色和字号。作者可以保存空白参数草稿，再选择本页切片器和授权受理页。[修复前、保存重开与读者实拍](docs/screenshots/2026-11-18/next/button-parameter-authoring/README.md)

## 2026-11-18 · P1 饼图与环形图键盘联动

- 已发布的单类别饼图和环形图在标题处增加「筛选」。键盘可选择、加选、清除实际绘制的类别，勾选状态与鼠标联动同步。桌面与手机单列均可使用。图表更新时同步刷新扇区，避免鼠标移出旧扇区时读取失效系列。[实拍与 SQLite 对账](docs/screenshots/2026-11-18/next/pie-keyboard-linkage/README.md)
