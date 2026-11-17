# 气泡图：真实 Chromium 验收

Chromium + Fastify/SQLite，合成制造业。运行候选 `047383dedb72f6be2b294a4721b0efbcdfe6f5d3`、tree `a0fb7dec903a18e018ce3fb24dbbb2470d2a4fa1`，截图提交不改运行时代码。

- [设计器 1440px](editor-1440.jpg)：组件库插入、三绑定字段，并测试最大直径 92 保存重开、发布。既有散点图不替换，新增独立类型没有旧版前图。
- [已发布 1440px](published-1440.jpg)、[1366px](published-1366.jpg)、[375px](published-375.jpg)：真实 ECharts Canvas 实色绘制；4 组 X/Y/面积与独立 SQLite 合成数据对账。375px 仍是画布缩放。
- [真实悬停](tooltip-1440.jpg)：订单数、金额、销量原始度量，且最大直径 92 时气泡颜色不接触 Canvas 边缘。初版实拍发现的裁切在候选修正后回归通过。
- [部门查看者 1366px](department-1366.jpg)：发布页面实际仅取授权 1 组。无数据、正面积和小区适配由专项测试覆盖。未复测外部数据库实例。
