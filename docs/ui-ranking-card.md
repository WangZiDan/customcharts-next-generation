# CH-07 排名卡（TOP/BOTTOM）

## 真实能力与边界
- 检查确认旧版没有语义排名卡。新组件不是条形图换名：名次徽标、类别、格式化聚合值与原生可键盘/触控操作的选择行。
- 一个类别、一个直接字段数值聚合，现有授权模型及固定/行/字段权限保持。单次SQL在数据库内聚合、指标排序、类别升序并限界，默认5、最多20（读取N+1判截断）。首版不接受计算度量，避免跨事实表合并伪排名。
- TOP降序/BOTTOM升序；统一方言显式NULLS LAST或CASE NULL排序，不让空值抢占BOTTOM。NULL/非有限值不排位、不补零；返回范围内的缺失数值在卡片提示。
- 同值同名次，竞争排名1,1,3；同分按类型化类别升序稳定选取。只取N类，边界同分可能截断并明确提示，不为“完整并列”无界扫描。不同数据库的文本排序遵循各自数据库collation，未承诺跨实例完全相同。
- 格式沿用度量绑定；作者可改方向/条数/字号/强调色、标题/背景/边框。保存重新打开及发布沿用原配置机制，旧类型不变。
- 原生button的Enter/Space及点击走已有类型化类别联动，Ctrl/Meta复选沿用现有机制；编辑模式只选择组件，不联动数据。不是导航/权限授予。
- 简单不重叠页面可使用既有手机单列模式，排名卡360px、内部滚动；不修改desktop geometry或重复查询。

## 测试与执行渠道
Dot内部原生代理开发、SQLite/Fastify/React测试，无新Work/Codex委派、依赖或付费。实际SQLite聚合与保存发布、强制行权限/字段拒绝、单条SQL/限界、Bottom负值优先、空值末尾、并列截断；三种外部方言只检查已有orderBy生成，不冒充真实服务验证。React实际SSR与点击handler测试不是浏览器键盘验收。

## 真实 Chromium 合成验收
运行 `node scripts/seed-manufacturing-review.ts --ranking`，拒绝覆盖。启动输出的`.tmp/ranking-review/.env`，port8844。
- `r_manufacturing_review`，`ranking_review`：`ranking_top` TOP3为A100/B100/C0、排名1/1/3；`ranking_bottom` BOTTOM3为E-10/D-5/C0、排名1/2/3。两者均明示限界/可能截断并列。
- `ranking_selected`初始SUM185。点击或Enter第二行B→100，清除恢复185；另一排名卡接受类别联动后只显示B100。
- `ranking_edges`：`ranking_all`20条上限，实际有效5项（-10,-5,0,100,100），名次1/2/3/4/4，NULL不排位；`ranking_tie`TOP1只A100、明确可能截断同分。
- 使用合成admin编辑方向/条数/强调色、保存重开发布；viewer在1440/1366及375手机单列检视真实顺序、按钮焦点/Space/Enter与清除；部门账号无这两页。
- 实际 Chromium 1440/1366/375、编辑即时参数、重开与发布、按键/触控联动、实际发布权限均通过。[实拍](screenshots/2026-11-17/next/ranking-card/README.md)。真实外部三数据库实例本次未验证。

## 草稿门禁修复
实际浏览器发现初版草稿未发送排名方向/数量（错误回退5项），发布版测试无法覆盖此问题。现草稿请求及即时查询身份仅加入direction/count；修改方向/数量重新查询、仅颜色/字号不查。新增实际序列化与Fastify草稿往返、hook key回归。重新启动候选后需先在作者界面TOP3→BOTTOM2（E/D）→TOP3验证，再保存发布，不能只验发布页面。
