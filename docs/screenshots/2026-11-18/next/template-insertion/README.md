# 从组件库按个人样式插入组件

在组件库打开「个人样式」，可按样式名、组件类型或分类查找。每个结果标明模板名和兼容的组件类型。激活某一项会新建组件并应用该外观，一次撤销即可移除整个组件。字段仍由作者在构建面板选择。

## 三个视口的实际操作

| Chromium 视口 | 基线中先插入卡片，再到样式面板应用 | 组件库中选择第二个样式 | 显式绑定后重开草稿 |
| --- | --- | --- | --- |
| 1440 × 900 | [应用前](before-apply-1440.png) | [键盘选中绿色大字](choose-1440.png) | [订单数](reopened-1440.png) |
| 1366 × 768 | [应用前](before-apply-1366.png) | [点击前的选择](choose-1366.png) | [订单数](reopened-1366.png) |
| 375 × 812 | [手机宽度的样式面板](before-apply-375.png) | [抽屉内选择](choose-375.png) | [放大后的订单数](reopened-375.png) |

基线普通库按已保存模板名称搜索，结果为零。通过「新增卡片」插入后，在样式面板选模板并应用。第一次撤销保留空白卡片，第二次撤销才移除卡片。三个视口均实际完成该流程。[基线搜索](before-search-1440.png)

新版在同一份合成销售报表上保存「订单 · 标准数字」和「订单 · 绿色大字」。输入 `订单 card` 后，↓ 将焦点移到第一项，Tab 选中第二项，此时画布仍为空。1440 和 375 px 用 Enter 插入，1366 px 用鼠标。桌面保留结果焦点，手机收起组件库并把焦点移到构建面板的「字段 · 选择字段」。[手机插入后](unbound-375.png)

## 草稿、数据与账号

- 插入后只读查询平台 SQLite 的 `reports.doc_json`，验证组件已带 60 px、`#0d5c41` 的数值样式，字段池为空。一次撤销移除整个组件，重做恢复同一 ID、位置和外观。重开草稿后，在授权目录选择 `sales_orders.id`，按「添加」并设置「非重复计数」。再次重开后，渲染值为 **3,000**，浏览器计算样式为 60 px、`rgb(13, 92, 65)`。直接以只读连接执行独立 SQL 也得到 **3,000**。
- 同一浏览器上下文和源内，第一位编辑员保存两个模板，退出并登录第二位有设计权限的编辑员，第二位看到空列表。第二位在样式面板保存两个模板，原有组件库立即显示两项。显式删除「临时字号」后，该项消失，剩余样式成功插入，撤销恢复草稿。用例同时验证了原组件库 DOM 仍连接到文档。重新登录第一位编辑员，只看到自己的两个模板。[第二位编辑员的组件库](second-editor-1366.png)
- 在直接插入和账号切换用例中，测试前后的 `published_json` 原文、`published_rev` 和 `published_at` 逐项相等。浏览器请求只访问夹具的回环地址，直接插入用例同时检查了请求 URL 和正文中均没有模板名或模板 ID。
- 六种兼容类型均通过存储层回归，即卡片、簇状柱形图、簇状条形图、折线图、饼图和环形图。单测逐项核对新建 ID、默认布局、空字段和筛选、来源对象完整性以及单步历史，还覆盖不兼容类型、非法样式属性和普通插入。[样式与插入测试](../../../../../server/test/style-templates.test.ts)

```sql
SELECT COUNT(DISTINCT id) AS count FROM sales_orders;
```

## 来源与复验

本地基线为 `05f3c13c4f26c93a59876c0fef1fe43c67978390`。两次均运行生产构建和本机 Fastify。每个用例独占临时制造业 SQLite、随机凭据和浏览器上下文。基线设计器资源为 `Editor-DkkZF4Np.js`，候选为 `Editor-Cz4cXKt_.js`。截图由 Debian 13 云桌面的 Chromium 156.0.8078.79 经 Playwright 1.65.1 直接输出，Node 为 24.22.1。基线用例于 2026-11-18 08:00 UTC 开始，最终专项于 08:16 UTC 开始。12 张 PNG 均保留浏览器原始尺寸与字节。[截图校验和](SHA256SUMS) · [浏览器用例](../../../../../scripts/ui-tests/template-insertion.spec.mjs)

在候选检出目录执行以下命令。复验基线时，在另一份精确基线检出中复制专项脚本和测试夹具入口，构建基线应用，再给专项命令加上 `--grep 'ordinary library insertion'`。

```sh
npm ci --offline --no-fund --no-audit
npm run ci
CC_BROWSER_CHROMIUM=/usr/bin/chromium npm run test:ui -- template-insertion.spec.mjs
CC_BROWSER_CHROMIUM=/usr/bin/chromium npm run test:ui
CC_BROWSER_CHROMIUM=/usr/bin/chromium npm run test:browser
CC_BROWSER_CHROMIUM=/usr/bin/chromium CC_BROWSER_LIBRARY_TEST=1 npm run test:browser
npm run audit:dependencies
```

基线 Chromium 3/3 通过，新版专项 9/9 通过，每个视口各覆盖普通手动应用、直接插入与绑定、双账号切换与同页增删。ESLint、服务端和 Web 类型检查、生产构建、后端启动、SQLite 就绪、静态资源检查通过。本地 CI 在 92 个文件中运行 393 项测试，全部通过，包含专项单测三文件中的 11 项。Python Chromium 常规回归 7/7、组件库回归 6/6。Storybook 的类型检查、依赖 2/2、生产构建、静态服务 1/1 和浏览器交互 4/4 通过。

完整 Playwright 套件共 105 项，103 项通过，0 项失败，0 项不稳定。既有的桌面编辑冒烟用例按配置在 1366 和 375 px 跳过，另有专项在三个视口均执行。上面的 9 项专项已计入 103 项。桌面导航和手机筛选视觉回归 2/2 通过，与独立构建的固定基线相比，两处截图逐像素相同。比对使用同一 Debian Chromium 环境，托管的 Ubuntu 24.04 参考图未在本次执行。

仓库跟踪文件检查覆盖 1,031 个文件，通过。Gitleaks 8.30.1 的基线全历史扫描退出 1，两项命中都来自旧提交 `4ee476aa` 的状态卡测量文件第 24、25 行。直接对现有构建的 API 和认证 JS 重算 SHA-256，分别与两处记录相等。本次变更的增量扫描为 0 项。[旧测量文件](../status-card/measurements.json)

完整 npm 依赖高危审计退出 1。基线与候选锁文件相同，均报告 13 个与 `picomatch` 相关的高危依赖条目，候选有 0 个严重条目。发布门禁仍阻塞。[依赖通告 GHSA-fc5q-39xc-vjpf](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
