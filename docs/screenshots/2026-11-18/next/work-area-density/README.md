# P0 看板与设计器工作区实测

基线为 `074a591aa7bc6decc871d0f2c93a115e2afbbadf` 的提交树。两次运行均通过生产构建和独立回环服务器加载同一份合成制造业 SQLite 夹具。对比使用 `r_manufacturing_review` 的 `sales` 页，销售订单卡实查为 3,000。浏览器为 Chromium 156.0.8078.79，Playwright 1.65.1，Node 24.22.1，设备像素比为 1。PNG 保留浏览器原始输出。

## 默认适应窗口的设计器

两侧面板均打开。视口为画布滚动容器的客户区，实际显示尺寸来自报表页的 `getBoundingClientRect()`，比例来自 CSS 变换矩阵。报表原始尺寸为 1280 × 960，每侧预留 28 CSS px。将视口两边分别扣除 56 px 后除以相应的报表原始边长，取较小值。

| 屏幕 | 画布视口，改前 → 改后 | 报表显示尺寸，改前 → 改后 | 实际比例，改前 → 改后 | 限制轴 | 截图 |
| --- | --- | --- | --- | --- | --- |
| 1440 × 900 | 856 × 679 → 930 × 737 | 800 × 600 → 874 × 655.5 | 62.50% → 68.28% | 宽 → 宽 | [改前](designer-before-1440.png) · [改后](designer-after-1440.png) |
| 1366 × 768 | 782 × 547 → 856 × 605 | 654.67 × 491 → 732 × 549 | 51.15% → 57.19% | 高 → 高 | [改前](designer-before-1366.png) · [改后](designer-after-1366.png) |

紧凑模式下，标题栏、流程栏和工具栏合计从 180 px 降到 122 px。组件侧栏从 250 px 收到 224 px，检查器从 300 px 收到 252 px。两台桌面上的报表线性尺寸分别增长了 9.25% 和 11.81%。

## 发布看板与目录

发布页使用默认适应宽度。客户区扣除了实测的 10 px 纵向滚动条，报表左右各预留 16 px。

| 屏幕 | 可用客户区，改前 → 改后 | 实际比例，改前 → 改后 | 截图 |
| --- | --- | --- | --- |
| 1440 × 900 | 1206 × 804 → 1226 × 818 | 91.72% → 93.28% | [改前](published-before-1440.png) · [改后](published-after-1440.png) |
| 1366 × 768 | 1132 × 672 → 1152 × 686 | 85.94% → 87.50% | [改前](published-before-1366.png) · [改后](published-after-1366.png) |

探索页首张看板卡的顶部在两种桌面视口均从 241.31 px 提前至 174.44 px，在 375 × 812 上从 339.31 px 提前至 284.98 px。[桌面改前](explore-before-1440.png) · [桌面改后](explore-after-1440.png) · [窄屏改前](explore-before-375.png) · [窄屏改后](explore-after-375.png)

## 键盘与保存偏好

- 既有账号可在紧凑、舒适之间切换。刷新门户、直接重开设计链接、在另一标签页修改设置后，编辑器都使用该账号的选择。同一浏览器切换到独立的查看者账号后，读取查看者自己的偏好。
- 用 Tab 定位流程按钮，Enter 开关组件侧栏和检查器、进入页面与图层、放大并恢复适应窗口。测试逐页核对服务器返回的草稿对象坐标与尺寸，并逐项比较发布文档。
- 375 px 主抽屉打开时，当前看板获得焦点，页面主体进入 inert 状态。Escape 将焦点还给菜单按钮。菜单按钮实测达到 44 px 高。[抽屉改前](drawer-before-375.png) · [抽屉改后](drawer-after-375.png) · [键盘进入图层](layers-keyboard-after-375.png) · [窄屏发布页](published-after-375.png)

## 复现

在两个独立目录分别构建基线与本提交。运行 `npm ci` 和 `npm run build`。将本提交的 `scripts/ui-tests/work-area.spec.mjs` 放进基线目录的同一位置，运行下列命令。原始矩形、双轴候选值、变换比例、舒适模式对照及截图 SHA-256 见[测量记录](measurements.json)。

```sh
# 基线
CC_BROWSER_CHROMIUM=/usr/bin/chromium npm run test:ui -- work-area.spec.mjs -g 'measure the dashboard'
# 本提交
CC_BROWSER_CHROMIUM=/usr/bin/chromium npm run test:ui -- work-area.spec.mjs
```

测试自行创建临时凭据、SQLite 数据库和 127.0.0.1 服务，通过真实登录端点建立会话。截图等待三个图表的画布绘制稳定。产品截图与官方 Ubuntu 24 像素比对使用各自的运行记录。
