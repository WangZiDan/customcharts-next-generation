# UI5-06 已保存设计的真实设备视口预览

## 范围

设计器顶部“设备预览”打开原生 dialog。预设 1440×900、1366×768、768×1024、1920×1080、375×812，iframe 使用实际 CSS width/height；外层滚动，不用 transform 缩小来冒充视口。浏览器媒体查询发生在 iframe 自身视口；这不是触控、DPR、物理设备或网络仿真。

固定同源 `/device-preview/:id?page=...` 路由，ID/页面编码，不接受任意 URL/HTML。复用现有 Viewer 与 `/api/reports/:id/review`、draft 查询、scoped model/document 和实时权限校验，无新增端点/权限/迁移。读已保存设计；打开和刷新预览不调用保存。原有编辑器自动保存照常，不因预览改变。刷新按钮重新读取已保存版本。

专用模式移除发布/编辑/返回门户入口，不显示导出，禁用全部交互按钮及旧颜色卡 QTX 下载，书签持久化禁用。切片器、图表选择、同页目录和视觉缩放仍供布局检查，临时状态不写设计。iframe 不授权 popup、download、form 或顶层导航；应用自身动作开关是主要行为保护，sandbox 不是后端权限替代。原有普通预览不改变。

375 默认原始画布；仅该专用设计预览额外允许现有安全手机单列，仍受不支持组件/重叠/连线保护，不重写保存坐标。关闭按钮/原生 Escape，iframe Escape 关闭，焦点回启动按钮。外层选择/刷新/关闭触点至少44px。

## 自动化

- `device-preview.test.ts`：固定同源URL编码、五种实际iframe属性、sandbox边界、实际React按钮行为不执行外链/下载。
- `viewer-recovery.test.ts`：专用路由强制保存草稿API、无发布/编辑控件/最近访问写入、403撤销关闭内容。
- `device-preview-api.test.ts`：真实Fastify与SQLite内部存储，草稿与发布不同、授权页裁剪、只读快照未变、普通viewer/未登录拒绝。
- 既有 mobile layout、SQL/ACL、保存/发布回归继续执行。未将本任务测试冒称外部数据库实例验证。

## 真实浏览器验收

实际使用既有 `--page-filter` 合成夹具 `.tmp/page-filter-review/.env`，覆盖端口8848；`r_manufacturing_review` 的 `page_filter_review`。数据明确合成，无客户数据。

1. 管理测试账户打开 `/edit/r_manufacturing_review`，点击“设备预览”；确认标签“预览已保存版本”。记录主窗口1440/1366/375的可达布局。
2. 分别选择五种预设，通过真实浏览器读取 iframe `contentWindow.innerWidth/innerHeight`，与1440×900等逐一核对；截图保留选择器及内容。大屏在小宿主窗口应滚动，而非缩放。
3. 手机375初始原版，允许单列页面开启单列；有叠放/连线页面显示限制，不改变原保存文档。
4. 选择目录、筛选和缩放；确认无发布/编辑/导出入口，动作按钮禁用。现有普通 `/view/:id?review=1` 行为不变。
5. Escape（焦点在外层及iframe内分别）和关闭按钮返回启动按钮；Tab/选择器操作，375外层可触达关闭与刷新。
6. 保存一个不同标题后点击“重新读取已保存版本”，仅显示已保存结果；取消/关闭不改发布快照。权限撤销后应错误而非旧数据继续显示。

已按真实 Chromium 核验五种尺寸、375独立触控宿主、只读与人工重读、权限、键盘返回焦点。浏览器发现手机关闭中文换行和内框裁边，修正后同一验收重复通过。[实际证据](screenshots/2026-11-17/next/device-preview/README.md)。

执行方式：Dot 原生云端，无 Work/Codex 委派，无额外 Credits、依赖或生产操作。
