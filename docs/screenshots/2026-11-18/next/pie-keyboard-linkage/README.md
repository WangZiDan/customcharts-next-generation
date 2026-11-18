# 已发布饼图与环形图的键盘联动

在「销售经营总览」打开「客户地区销售构成」。Tab 进入图表标题中的「筛选」，按 Enter 或空格打开菜单。上下方向键移动焦点，Home 和 End 到首尾。Enter 或空格点选类别，再选同一项可取消。Ctrl 或 ⌘ 加 Enter 可增减类别。「清除本图筛选」沿用点画布空白处的清除动作。应用或按 Escape 后，焦点回到图表入口。Tab 可以直接离开菜单。

## 改前与实拍

基线为 `f34ddf12bcd2d05cbbf920ceb2687073c45a5e9a`。独立构建后，真实 Chromium 在三个视口依次经过趋势图的「下钻」、环形图的「图表说明」和下一张图的「图表说明」。环形图可访问树中只有标题与帮助按钮。三个视口均已读到事业部 1 的 991 笔订单，并检测到画布中有绘制的扇区。

| Chromium 视口 | 基线 | 键盘选中华东 | 交互证据 |
| --- | --- | --- | --- |
| 1440 × 900 | [改前](before-1440.jpg) | [勾选与 196 笔订单](checked-1440.png) | [鼠标点击同一扇区](pointer-1440.png) |
| 1366 × 768 | [改前](before-1366.jpg) | [勾选与明细](checked-1366.png) | [清回 991 笔](restored-1366.png) |
| 375 × 812，手机单列阅读 | [改前](before-375.jpg) | [单列菜单与勾选](checked-375.png) | [实际联动订单卡](mobile-orders-375.png) |

## 订单核对

测试以合成事业部查看者身份打开发布页。对每个新夹具的 `external/manufacturing-v2.sqlite` 另开只读连接，将浏览器卡片的笔数以及明细表每行的订单号、客户、数量与查询结果核对。

```sql
SELECT o.id, c.name, c.region, SUM(i.quantity) AS units
FROM sales_orders AS o
JOIN sales_order_items AS i ON i.order_id = o.id
LEFT JOIN customers AS c ON c.id = o.customer_id
WHERE o.department_id = 1
GROUP BY o.id, c.name, c.region
ORDER BY o.id
```

| 同页操作 | 三个视口实测订单数 |
| --- | ---: |
| 进入页面 | 991 |
| 键盘选择华东 | 196 |
| 加选西南 | 385 |
| 清除本图筛选 | 991 |
| 选择空白地区 | 74 |
| 再选空白地区 | 991 |
| 鼠标点华东扇区 | 196 |
| 再次清除 | 991 |

指针测试从画布取有颜色的像素，悬停确认真实提示框为「华东」后点击。键盘与鼠标产生相同的筛选标签。鼠标隐藏第一项图例后，菜单随之少一个类别。375 px 从手机单列恢复原画布后，图框仍为 `x=800, y=294, w=456, h=280`。三个视口前后的授权发布文档逐项相同。[各视口测量与图片指纹](measurements.json)

「生产与质量」另用具备导出权限的合成读者验证。先用表格选单一产品，再用环形图选生产状态。环形图重新取数后入口仍有焦点。实际导出过程中检查图框尺寸、绘图画布和筛选控件，下载文件为 2560 × 1920 的 PNG。编辑器打开同一图表时仅显示原有编辑界面。[实际导出的生产页](production-export.png)

## 复验

使用 Node 24.22.1、Playwright 1.65.1、系统 Chromium 156.0.8078.79 和本地 Fastify 服务。每个浏览器用例单独生成合成数据库及临时凭据。构建与专项入口如下。

```sh
npm run build
CC_BROWSER_CHROMIUM=/usr/bin/chromium npm run test:ui -- pie-filter.spec.mjs
```

[浏览器用例](../../../../../scripts/ui-tests/pie-filter.spec.mjs) · [扇区数据边界测试](../../../../../server/test/pie-filter.test.ts) · [测试与发布门禁](../../../../../TEST_REPORT.md#2026-11-18--p1-饼图与环形图键盘联动)
