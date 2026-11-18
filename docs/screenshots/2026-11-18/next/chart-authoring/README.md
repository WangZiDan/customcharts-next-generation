# 从组件库创建销售订单图

在报表的新页面搜索 `columnClustered`，按 ↓ 选中「新增簇状柱形图」，按 Enter 插入。375 px 基线随即关闭组件库，焦点落到 `body`。本版将焦点交给已显示的「X 轴 · 选择字段」，控件高 44 px。两个桌面尺寸的组件库保持可见，焦点留在刚用过的图块。

## Chromium 原始截图

| 视口 | 搜索和选中 | 基线插入 | 本版插入 | 字段和设置生效 | 保存后重新打开 |
| --- | --- | --- | --- | --- | --- |
| 1440 × 900 | [组件库](library-1440.png) | [改前](insert-before-1440.png) | [改后](insert-after-1440.png) | [构建](bound-1440.png) | [图和提示](reopened-1440.png) |
| 1366 × 768 | [组件库](library-1366.png) | [改前](insert-before-1366.png) | [改后](insert-after-1366.png) | [构建](bound-1366.png) | [图和提示](reopened-1366.png) |
| 375 × 812 | [组件抽屉](library-375.png) | [改前](insert-before-375.png) | [焦点交给 X 轴](insert-after-375.png) | [构建抽屉](bound-375.png) | [图和提示](reopened-375.png) |

用方向键浏览字段，按 Tab 到「添加」，再按 Enter 确认一次绑定。字段槽已满时，按钮显示「替换」或「替换末项」。移动端可以通过原有「组件与图层」按钮回到保留了搜索词的组件库，键盘打开时焦点回到搜索框。桌面回归另覆盖组件搜索、收起检查器后拖入图块、撤销，以及模型和报表视图之间的往返。[375 px 返回搜索](return-library-375.png)

## 数据从哪里来

两个版本都从独立生产构建加载，用合成制造业夹具启动一次性回环服务。浏览器通过应用登录，确认销售页订单卡为 3,000，再在新页插入簇状柱形图。测试把 `sales_orders.status` 绑定到 X 轴、`sales_orders.id` 绑定到 Y 轴，把聚合改为「非重复计数」，输入标题「各状态销售订单数」并打开数据标签。

独立读连接执行下列 SQLite 查询。测试等到「已保存」，通过后端读取草稿，刷新浏览器、重新进入新页，在三个实际绘制的柱子上逐个悬停并读取提示。三个尺寸的结果一致。375 px 的重开截图通过原有放大按钮调到 70%，便于阅读。

```sql
SELECT status, COUNT(DISTINCT id) AS orders
FROM sales_orders
GROUP BY status
ORDER BY status;
```

| 订单状态 | SQLite | 重开图表的提示 |
| --- | ---: | ---: |
| 已完成 | 2,509 | 2,509 |
| 待交付 | 418 | 418 |
| 已取消 | 73 | 73 |

用例还验证聚合的撤销与重做、重开后的字段和布局、草稿设备预览，以及操作前后发布文档完全相等。受限设计者用例检查字段选择器只列出其报表模型授权的字段和指标。[专项用例](../../../../../scripts/ui-tests/chart-authoring.spec.mjs) · [受限角色用例](../../../../../scripts/ui-tests/smart-analysis.spec.mjs)

## 复验

基线为 `0eb95b5922c3e23e6ad083d7881e6f5f280ac43e`。基线专用副本完成依赖安装和构建后设为只读，构建完成后测试输出和临时 SQLite 均写到副本之外。基线和本版使用同一组键盘操作直到图块插入，之后读取 `document.activeElement`。浏览器为 Debian 13 上的 Chromium 156.0.8078.79，Playwright 1.65.1，Node 24.22.1。16 张 PNG 均来自浏览器原始输出。每张图片的 SHA-256、焦点元素、构建文件指纹，以及三种尺寸的 SQL 和图表提示记录见[测量文件](measurements.json)。

在本版工作树安装锁定依赖并构建，然后运行以下命令。夹具为每个用例生成独立凭据和临时 SQLite。

```sh
npm ci
npm run build
CC_BROWSER_CHROMIUM=/usr/bin/chromium npm run test:ui -- chart-authoring.spec.mjs
```

完整功能套件为 67 项通过、2 项按既有桌面条件跳过。独立基线和本版专项重跑各 3 项通过。依赖审计和官方像素对比的本机结果单独记录在[测试报告](../../../../../TEST_REPORT.md)。
