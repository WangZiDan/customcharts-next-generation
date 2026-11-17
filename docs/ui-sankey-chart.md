# CH-08 两阶段桑基图

新增真实 `sankey`，原流程节点与流程连线不是数据聚合，本次不替换它们。官方 API：https://echarts.apache.org/en/option.html#series-sankey 。复用现有 ECharts 6 SankeyChart、统一字段槽、授权聚合与选择链路；无新依赖或数据路径。

## 语义与边界

- 来源 x、目标 y 各一个类别，values 一个数值聚合。按两个类别升序做一次现有授权 SQL GROUP BY，最多100组，不拉全量伪排序。
- 正数指**聚合后的权重**。缺失类别、NULL/非有限/零/负权重不绘制、不补零；页面常驻显示略去组数。截断常驻显示“不是完整流量”，不声称完整合计。
- 两阶段ID包含阶段、标量类型与值，相同名称不合并为循环；最多40个节点，超过时显示明确缩小范围提示，权重总和溢出也拒绝渲染。
- 边点击产生来源+目标两个类型化条件，禁止Ctrl加选造成笛卡尔范围扩大；节点不触发选择。既有ACL和固定条件继续交集。尚不实现多阶段网络、任意循环、路径钻取。
- 节点宽度、间距、流向透明度、主题/各节点颜色可编辑，字段格式用于权重tooltip，标题/边框等通用格式保留。标签与tooltip内容转义。现有图形行为不变。
- 沿旧报告JSON保存，不迁移数据库。回退前删除/转换新视觉对象；旧版本不认识新类型。

## 实际验证与执行渠道

Dot 内部工程代理完成代码和本地测试，非 Work/Codex 委派，无额外Credits。真实 Chromium 1440/1366/375 与截图门禁已完成，见[归档](screenshots/2026-11-17/next/sankey/README.md)。

真实 Fastify/SQLite：保存重开发布、原始SQL对账、双字段过滤、行权限、三个槽字段拒绝、无效绑定、100组截断。真实ECharts SVG：类型/阶段ID、边过滤、格式转义、无有效值、节点上限、溢出。其他三种数据库不新增真实实例兼容性结论。

## 合成浏览器夹具

`node scripts/seed-manufacturing-review.ts --sankey`，拒绝覆盖。`.tmp/sankey-review/.env`，端口8853。

`node --env-file=.tmp/sankey-review/.env server/src/index.ts`

源报告 `r_manufacturing_review`，页面 `sankey_review`，视觉 `sankey_flow` / 联动卡 `sankey_selected`。账号沿合成夹具已有 admin/viewer/department，口令仅在本地夹具输出，不提交凭据。

合成表 `sankey_cases(source,target,weight)`：A→A 两行10+5=15；A→B=20；B→A=30；B→C=0；C→C=-4；D→D=NULL；NULL→A=8。绘制3边、4节点、流量65；页面略去4组，原始全范围卡69。点A→B联动卡应20，清除后69。部门用户仍由旧页面范围拒绝，不将新页加到其权限。

独立对账：`SELECT source,target,SUM(weight) FROM sankey_cases GROUP BY source,target ORDER BY source NULLS LAST,target NULLS LAST`。

实拍验证：1440/1366/375、真实边hover/click、颜色与间距编辑保存重开发布；375保留原固定画布（不冒称新移动单列支持），验证上下文/权限。没有本机第三方请求。
