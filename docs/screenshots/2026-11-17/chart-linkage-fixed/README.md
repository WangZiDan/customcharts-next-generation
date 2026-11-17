# 桑基图重绘与真实指针联动回归

移动端曾出现真实 ECharts 旧边鼠标离开事件访问失效数据的错误，[修复前实拍](../chart-linkage-failure/mobile-runtime-error.jpg)。仅桑基图进入、更新和离开时改为同步更新选项，其它图表保留原来方式。

真实 Chromium 指针选边，合成 Fastify/SQLite 权重合计 69 → 20 → 15 → 69；不是明细行数。截图等尺寸 JPEG 来自该浏览器，等待实际右阶段绘制完成。

| CSS宽度 | 选择 A→B | 清除并恢复完整图 |
|---|---|---|
| 1440 | [20](chart-edge-ab-1440.jpg) | [69](chart-cleared-1440.jpg) |
| 1366 | [20](chart-edge-ab-1366.jpg) | [69](chart-cleared-1366.jpg) |
| 375 | [20](chart-edge-ab-375.jpg) | [69](chart-cleared-375.jpg) |

[375 初始图](chart-initial-375.jpg) · [375 切换到 A→A，15](chart-edge-aa-375.jpg) · [实际机器记录](results.json)。375是适宽画布加桌面Chromium指针；不是触摸验收或桑基单列模式可用。
