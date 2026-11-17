# CH-05 雷达图

只读检索确认原项目无Radar实现；既有散点/气泡等保留。依据 [Apache ECharts Radar选项](https://echarts.apache.org/en/option.html#radar)、[series-radar](https://echarts.apache.org/en/option.html#series-radar)、[官方变更记录](https://echarts.apache.org/en/changelog.html)，使用现有ECharts6 RadarChart/RadarComponent、axisName/axisNameGap，不新增依赖。

## 真实语义
- 可选1个比较维度，每个指标一条轴，3–8个数值度量；复用聚合引擎、计算指标与格式、筛选/字段/行权限。
- 单次查询按类别顺序最多12类，不是指标排名；忽略topN/排序配置（首版不提供Radar排名控件）。截断在设计与发布阅读中明示。
- 多边形只有在其全部指标为有限数值时绘制；部分缺失不伪零，原查询数据保留，发布底部显示未绘制类别数。全部无效明确提示，无假图形。
- 每轴独立范围含0和真实负值，不取绝对值；全零轴使用0..1绘图域，实际点仍0。范围浮点溢出停止绘制。
- 轴名显示独立范围；不同单位的多边形面积不可比较、并非归一评分。长标签有限宽截断，悬停显示完整标签/原始数字格式。
- 图例、每类颜色、网格多边形/圆形、线宽、填充与点大小可配置。点选类别沿现有sel机制联动同页；null类别用isNull，不支持层级下钻。
- 无比较维度时真实全量聚合为一个“汇总”系列，不制造类别。
- 暂不扩展手机单列白名单，Radar页在375px明确回退原始画布；桌面固定布局与导出沿用原机制。小图表不足安全半径时显示“空间不足”，不画负半径。

## 验证与限制
实际Fastify/SQLite保存重开发布、独立聚合SQL对账、字段逐项拒绝、筛选、3–8指标要求、12类截断/缺失告警；实际ECharts SVG渲染和有符号/零/无效/格式/tooltip转义/选中键测试。
Postgres驱动OID1700转number，MySQL使用decimalNumbers；run.ts evalExpr/toNum再规范化聚合值。新增真实SQLite结果经模拟decimal-string驱动形态验证，不是PG真实实例认证。SQL Server/MySQL/PostgreSQL服务本次未验证。
实际 Chromium 1440/1366/375：圆形样式保存/重开/更新发布、鼠标悬停、点选华南 3,000→996、受限华东 991、缺失提示及真实有符号轴域。[截图和验收](screenshots/2026-11-17/next/radar/README.md)。

## 合成浏览器fixture（8837）
node scripts/seed-manufacturing-review.ts --radar
node --env-file=.tmp/radar-review/.env server/src/index.ts
r_manufacturing_review，radar_review，sales_radar + radar_count。
全量原始对账：华东991 / 5,664,670,655分 /135,199；华北972 /5,745,053,395分 /133,110；华南996 /6,785,377,957分 /154,792；空类别41 /187,918,950分 /4,753。部门账号强制仅华东，991。
radar_edges页是单独明确合成边界表：正常10/30/20，负值-4/-8/-2，零0/0/0，缺失NULL/2/3（不画，显示1类缺失）。部门账号无此页。
1440/1366/375，样式改圆形保存重开发布、真实鼠标tooltip与点选关联卡、缺失提示与负值/零图形。初始fixture另存备份，最终fixture包含以上两个页面。
