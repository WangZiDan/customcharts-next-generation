# UI4-04 本页数据回源刷新（单服务实例）

既有顶栏刷新只是客户端刷新，可能命中45秒服务端SQL缓存，本次保留其行为。新增独立按钮：仅已发布当前用户可见的真实存储刷新组件能申请回源代次，不信任客户端动作定义。新端点仅发代次，不执行客户端SQL、不变更权限。

## 安全与缓存范围
POST /api/reports/:id/refresh-page 在当前会话/actor、发布版本、来源和ACL、当前页及组件验证后发随机256bit opaque token。每actor全局至少10秒，最多1024活跃绑定/冷却记录，30分钟到期；容量满返回429，不驱逐其他活跃代次。
每个会话/actor/报告/页/发布权限绑定只保留最新代次。相同会话同页另一标签的旧代次被替换后明确409，需再刷新；其他页/会话/actor不变。token不是授权，不能在其他页面、会话、权限或发布版本复用。

普通/api/query先验证代次及授权，在原queryBudget（全局32、每源8、等待上限128）和现有行数/超时边界内执行。SQL缓存追加服务器认可的代次分区，无任何全局清缓存。第一次对应SQL真正访问源；同代次的相同SQL重放仍用现有45秒缓存，不成为无限强制绕过开关。查询返回前重新核对当前用户、发布/ACL和代次，撤权/过期/替换即不返回旧结果。

不承诺原子全页事务快照：多个组件源查询可能在不同瞬间完成。此功能不是持续实时订阅，也不改数据库数据。

## 阅读与数据路径
保持现有切片器、点选、阅读器筛选、跳转参数、下钻与排序。仅当前挂载页query key变化；不清其他页面/用户客户端缓存。按钮显示申请中及冷却秒数；请求失败显示错误，不称成功。
到期只将按钮标记“回源已过期 · 重新刷新”，保留最后显示结果，不主动发全页409查询。下一次真实数据请求仍携原token并明确409，绝不静默降为普通旧缓存；重新点击可恢复。
token只在内存和API JSON体，不写URL、日志或localStorage。Excel沿用当前host和导出权限，snapshot key包含请求token；PDF既有保存筛选离屏渲染不携当前页代次，原语义不变。

## 部署限制
仅当前单Node服务实例实现。多worker/多节点、粘性路由、共享代次存储未支持/未验证；请求落在不同进程会明确拒绝未知token，不伪称新鲜成功。重启后内存缓存/代次均消失，旧客户端需重新点击。不新增外部基础设施或生产配置。

## 测试
实际SQLite mutation证明旧普通缓存仍旧值，受权本页新代次立即读到加12345后的值；同actor第二会话/其他页/其他actor普通缓存不变。重放同token保持其缓存；跨页/跨会话/跨actor/伪token拒绝，过期、发布变化、撤权拒绝，实际存储按钮验证，固定+强制行权限和额外筛选保留。
管理器测试覆盖容量、actor冷却、同绑定代次替换、其他绑定保留、到期。实际ActionButton测试发布/设计/预览、pending与cooldown。

## 合成浏览器fixture
node scripts/seed-manufacturing-review.ts --fresh-data
node --env-file=.tmp/fresh-data-review/.env server/src/index.ts
端口8839，r_manufacturing_review；button_source/button_target。目标fresh_amount_button_target（整数金额分，无缩写）默认部门1且固定订单id<=2000，初始3,822,429,503；订单数量670。
按钮fresh_button_target在x640/y300；旧重置按钮/原清除能力仍在。
仅合成fixture外部数据库 manufacturing-v2.sqlite 中执行：
UPDATE sales_orders SET total_cents=total_cents+12345 WHERE id=(SELECT MIN(id) FROM sales_orders WHERE department_id=1 AND id<=2000);
先保存原值，验收后精确恢复原值，不操作真实数据。45秒TTL内先观察普通刷新仍旧值，再点回源应3,822,441,848，数量仍670、默认部门仍1。使用独立会话warm旧值验证无全局失效；自动化与真实截图与远端门禁分开记录。
三宽度1440/1366/375，重复点击冷却、额外筛选保持、权限拒绝和Excel/PDF原授权路径。实际 Chromium 1440/1366/375 通过。打开合成行实际增加 1,234,567,890 分，普通刷新仍旧值，回源后立即由 3,822,429,503 到 5,056,997,393，实际隔离会话与受限账号验证，Excel 精确返回 670 条后还原合成记录。[截图](screenshots/2026-11-17/next/source-refresh/README.md)。
