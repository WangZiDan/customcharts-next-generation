# CH-06 有序变化瀑布图

## 实现边界
- 新的 waterfall 类型，1个类别 + 1个数值聚合；按类别升序（数字/日期自然顺序，文本请用01/02等前缀）。最大100类，不提供指标排名或手工重排。
- 从0开始，以真实 start/end 区间画矩形。跨零下降/上升不依赖正负堆叠；零变化是一像素横线。正负与总计颜色可配置，柱宽0.2–0.9，度量格式沿用绑定字段。
- 缺失/非有限/累计溢出后停止累计，不补零，也不继续画后续未知累计。底部始终解释此策略；完整结果才画末尾总计。截断仅绘制前100个变化，不声称完整总计。过滤后的总计只代表过滤后范围。
- 类别柱复用类型化类别联动；总计不伪造类别筛选。保存、重新打开、发布与既有授权/行列过滤管线复用。旧图不改变。
- 不加入手机单列适配白名单；375px用既有原始画布回退。尚不支持开始余额参数、中间小计、连接线或拖动排序。
- ECharts6 CustomChart，非普通堆叠换名字。官方：[series-custom](https://echarts.apache.org/en/option.html#series-custom)、[clipRectByRect](https://echarts.apache.org/en/api.html#echarts.graphic.clipRectByRect)。当前设置series.clip进行坐标系裁剪。

## 实际执行与测试
Dot内部原生执行，无新增Work/Codex调用、依赖或付费服务。实际Fastify+SQLite保存/发布/字段拒绝、过滤、缺失和100类截断测试；纯函数跨零/零/溢出、ECharts真实SVG渲染与tooltip转义测试。其他数据库未新增真实实例验证。

## 原生浏览器验收
`node scripts/seed-manufacturing-review.ts --waterfall`，拒绝覆盖已有夹具。
使用输出命令启动8842，`.tmp/waterfall-review/.env`。仅合成数据库。
- `r_manufacturing_review` → `waterfall_review`：`waterfall_complete`变化100,-150,20,0,80；区间0→100→-50→-30→-30→50，完整总计50。
- `waterfall_selected`联动卡初始90（完整源含后续40，null不补零）；点击第二柱应显示-150；清空恢复90。图表自己固定筛选前5步骤，不传给另一卡。
- `waterfall_missing`：`waterfall_incomplete`包含第6步NULL和第7步40；仅前5个区间，不画完整总计；缺失/停止提示可见。
- admin设计器调整柱宽/颜色，保存重开、预览发布。viewer在1440/1366/375截图，悬停验证起止、格式、总计；department用户仅sales，不能看到两个瀑布页。
- 旧柱状/雷达/按钮正常。已用 Chromium 1440/1366/375 验证跨零实际像素、起止与联动、总计无联动、缺失停止、权限不披露；[截图](screenshots/2026-11-17/next/waterfall/README.md)。
