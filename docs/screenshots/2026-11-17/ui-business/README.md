# UI-F06 · 跨看板参数和本页按钮回归

真实运行的 CustomCharts Next + Fastify + 合成 SQLite，系统 Chromium。以下为实际浏览器 PNG 的等尺寸 JPEG，不含真实客户数据。

| CSS 宽度 | 客户详情跳转 | 本页筛选后 |
|---|---|---|
| 1440 | [授权后的20条明细](customer-target-1440.jpg) | [订单数6](filter-after-1440.jpg) |
| 1366 | [授权后的20条明细](customer-target-1366.jpg) | [订单数6](filter-after-1366.jpg) |
| 375 | [授权后的20条明细](customer-target-375.jpg) | [订单数6](filter-after-375.jpg) |

[选择客户来源页](customer-source-1440.jpg) · [筛选前670](filter-before-1440.jpg) · [清除恢复670](filter-restored-1440.jpg) · [实际机器记录](results.json)

六个新业务检查均通过。全组合：10通过、2个仅桌面作者流程的预期跳过、0失败。记录展示授权正例，不是全权限矩阵或所有图表直接点选；图表实际指针联动单独处理。
