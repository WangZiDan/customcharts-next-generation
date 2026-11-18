# 新增交互按钮传递跨看板参数

在本地精确基线 `3bef2d150beea2ec6e6db324515011574ea7d910` 构建并运行 Chromium。插入交互按钮后选择「跨看板传递单个授权键」，动作立即回到「跳转同看板页面」。受理页选择器未出现。自动保存的 PUT 返回 200，请求中的按钮为 `kind: "navigate", pageId: ""`。[修复前实拍](before-1440.png)

## 保存、发布与阅读

修复后，从组件库插入新按钮，分别设置文字、图标、背景色、文字色和字号，选择跨看板参数动作。自动保存的初始草稿保留这五项外观，来源和两个目标 ID 均为空。选择本页切片器 `customer_key`，绑定授权受理页 `r_parameter_destination/customer_detail`，保存并重新打开。普通草稿预览和设备预览用 Enter 激活按钮，参数准备请求均为零。此时来源的发布文档仍与初始版本一致。

作者在发布对话框显式更新各自夹具的来源看板，再退出作者账号，经登录页以合成读者身份进入。选择 `CustomerId = 1`，点击绿色新按钮。服务器接到的唯一参数准备请求携带画布中新生成的组件 ID，返回 HTTP 200。目标地址精确为 `/view/r_parameter_destination`，浏览器历史的业务状态只有 `requiresParameter: true`。

| Chromium 视口 | 本轮重开的新组件 ID | 本轮保存重开 | 初版 `f34ddf1` 的读者实拍 |
| --- | --- | --- | --- |
| 1440 × 900 | `v_n3ia8h9o` | [按钮与受理页](reopened-1440.png) | [选择客户](source-1440.png) · [20 笔订单](target-1440.png) |
| 1366 × 768 | `v_lc6tew7e` | [按钮与受理页](reopened-1366.png) | [20 笔订单](target-1366.png) |
| 375 × 812 | `v_9xd51dc9` | [按钮与受理页](reopened-375.png) | [手机单列选择客户](source-375.png) · [20 笔订单](target-375.png) |

## 按钮属性面板宽度复核

在 `f34ddf1` 的 1440 px 视口，属性面板宽 251 px，内容宽 388 px。点击动作、按钮文字和已发布受理页三个控件超出右侧边界。

本轮三个尺寸的控件均在面板内。1440 和 1366 的表单与滚动容器均为 251 px，375 的两者均为 299 px。三处内容滚动宽度等于可见宽度。从源切片器按 Tab 可聚焦原生受理页选择器。其完整选项「合成客户详情看板 / 客户详情受理页 / customer_id (number)」在控件下方显示为两行，同时作为无障碍描述。

## 独立 SQLite 核对

专项测试以只读连接打开每个夹具的 `external/manufacturing-v2.sqlite`，将目标表实际渲染的订单号、客户号和部门号逐行对照以下查询结果。卡片和明细表在三个尺寸均为 20 笔。

```sql
SELECT id, customer_id, department_id
FROM sales_orders
WHERE id <= 2000 AND customer_id = 1
ORDER BY id
```

订单号为 315、336、542、636、656、920、926、1048、1153、1248、1431、1440、1465、1472、1517、1597、1716、1815、1872、1995。

同一夹具另行验证了三个对照。只选来源、未选受理页的按钮在读者发布响应中没有动作，按 Enter 留在来源页。无参数跨看板按钮在客户 1 已选时打开目标的 1,968 笔授权订单，与独立 SQL 的 `id <= 2000 AND customer_id > 0` 计数一致。同看板的预置按钮选择事业部 1 后打开 991 笔订单。

## 复验

使用 Debian 13、Node 24.22.1、Playwright 1.65.1 和系统 Chromium 156.0.8078.79。每项测试单独建立 `--report-parameter` 合成 SQLite 夹具，启动回环地址服务。九张 PNG 取自真实浏览器。专项入口如下。

```sh
npm run build
CC_BROWSER_CHROMIUM=/usr/bin/chromium npm run test:ui -- button-parameter-authoring.spec.mjs business.spec.mjs \
  --grep 'author a new|incomplete, ordinary|typed customer selection'
```

[专项用例](../../../../../scripts/ui-tests/button-parameter-authoring.spec.mjs) · [测试和门禁结果](../../../../../TEST_REPORT.md#2026-11-18--p1-新增交互按钮传递跨看板参数)
