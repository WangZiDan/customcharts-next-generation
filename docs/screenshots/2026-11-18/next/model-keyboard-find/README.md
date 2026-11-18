# 从模型搜索用键盘定位表和关联

原版中，搜索 `sales_orders` 后按 ↓，或搜索 `sales_orders customer_id` 后按 Enter，焦点都停在输入框。新版先把焦点移到第一条可用结果。再按 Enter 或空格才会定位表或打开关联配置。↑ 和 ↓ 切换结果，Home 和 End 跳到首末项，Esc 或首项上的 ↑ 返回当前搜索。Tab 和 Shift+Tab 保留原有顺序。

| 视口 | 模式 | 原版按键后 | 新版搜索框焦点 | 新版首项焦点 | 激活首项 |
| --- | --- | --- | --- | --- | --- |
| 1440 × 900 | 表 | [原版](before-table-1440.png) | [搜索表](table-search-1440.png) | [销售订单](after-table-1440.png) | [画布和表属性](table-located-1440.png) |
| 1440 × 900 | 关联 | [原版](before-relationship-1440.png) | [搜索关联](relationship-search-1440.png) | [订单 → 客户](after-relationship-1440.png) | [关联配置](relationship-open-1440.png) |
| 1366 × 768 | 表 | [原版](before-table-1366.png) | [搜索表](table-search-1366.png) | [销售订单](after-table-1366.png) | [画布和表属性](table-located-1366.png) |
| 1366 × 768 | 关联 | [原版](before-relationship-1366.png) | [搜索关联](relationship-search-1366.png) | [订单 → 客户](after-relationship-1366.png) | [关联配置](relationship-open-1366.png) |
| 375 × 812 | 表 | [原版](before-table-375.png) | [搜索表](table-search-375.png) | [销售订单](after-table-375.png) | [画布和表属性](table-located-375.png) |
| 375 × 812 | 关联 | [原版](before-relationship-375.png) | [搜索关联](relationship-search-375.png) | [订单 → 客户](after-relationship-375.png) | [关联配置](relationship-open-375.png) |

手机原版的「关系工作室」盖住了销售订单结果。新版输入框与结果都完整可见，蓝色焦点环随按键移动。测试核对浏览器实际焦点、整个控件的视口边界、中心和四角附近的命中元素。查看已定位表的手机图时将模型画布滚到视口中间，以便同时拍到表头和属性面板。原有小地图覆盖了图中部分字段，表头仍完整可见。

## 模型、查询和焦点

- 三个视口中，图上的 `main.sales_orders` 均在模型坐标 (930, 840)。定位前后的画布缩放分别为 59.5% → 100%、49.0% → 100%、20.6% → 93.2%。表属性和选中节点指向同一张表。
- `sales_orders.customer_id` 对应 `customers.id`。按空格打开现有关联配置，焦点进入配置区。按 Tab 到关闭按钮并用 Enter 关闭，焦点回到原结果。改变搜索词使原结果消失后，关闭配置会回到搜索框。
- 各用例独占本机 Fastify、临时平台库及制造业合成 SQLite，种子脚本为每个测试账号独立生成随机密码。夹具准备阶段先同步公共列标记。九个导航用例随后均监测请求并等待超过 700 ms 的保存防抖。未出现写请求，SQLite 中的完整报表行（含模型、文档、版本、时间及原始发布快照）和授权策略行均与导航前相等。事业部 1 的读者经原发布查询得到 991 笔订单，与独立只读 SQL 的去重计数一致。
- 其他路径包括空搜索词、无匹配、只剩缺失端点、两个不可用结果间的可用项、未启用但可查看的关联、鼠标选择，以及两个模式各自保留搜索词。Chromium 输入法接口建立并提交「销售」合成文本，期间检查组合态、键码 229 和修饰键事件。
- 独立的手机编辑用例筛选「未启用」，打开一条端点完整的未启用关联，在已有开关上启用它。配置仍打开时，原按钮已从 DOM 移除。关闭后搜索框完整可见并获得焦点，保留「未启用」和空结果提示。仅收到一次保存，完整模型只有该关联的 `active` 由 false 变为 true，草稿版本递增一，授权策略和发布快照原文、版本及时间逐项相等。[手机关闭后的焦点](relationship-return-375.png)

## 来源与复验

基线取自本地 `d4b582c0854ea97a24dd1ad2a54e7adda7f8da10`，树为 `0c86bf323649e6f8d2fe114a1be57175760a0c7b`。Dot 提供的同树 AI 提交为 `344c4cc098b432673c50c2baae1c1c75c4cd6de9`。基线从 Git 独立导出并构建。两个版本均用同一份专项测试、Debian 13、Node 24.22.1、npm 11.9.0、Playwright 1.65.1 和系统 Chromium 156.0.8078.79。每个场景从新的本机会话进入生产构建。基线的 6 个用例在记录按键后的实际画面后，均在「首项应已获得焦点」断言处失败。

逐图来源、构建资源名、源码 Git 对象、控件尺寸、遮挡命中和焦点均可在清单中核对。[来源与测量](manifest.json) · [25 张 PNG 的 SHA-256](SHA256SUMS) · [专项测试](../../../../../scripts/ui-tests/model-keyboard-find.spec.mjs) · [测试和审计结果](../../../../../TEST_REPORT.md)

```sh
npm run ci
CC_BROWSER_CHROMIUM=/usr/bin/chromium npm run test:ui -- model-keyboard-find.spec.mjs
CC_BROWSER_CHROMIUM=/usr/bin/chromium npm run test:ui -- model-keyboard-find.spec.mjs --project=chromium-375 --grep 'enabling the filtered relationship'
(cd docs/screenshots/2026-11-18/next/model-keyboard-find && sha256sum -c SHA256SUMS)
```

复验原版时，将专项文件复制到独立基线检出的 `scripts/ui-tests/`，在该检出构建并用同一命令加上 `--grep 'applied search'`。对照图来自两个用例的 `table-first.png` 和 `relationship-first.png`。
