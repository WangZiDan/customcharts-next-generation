# UI4-10 明确受理的跨看板单键参数（单实例小版）

## 作者与读者流程
1. 目标页在页面属性声明一个受理字段（number/string），保存并发布。此声明不是授权。
2. 已有发布来源的按钮选择“跨看板传递单个授权键”、本页raw单字段切片器及同数据源/同类型的已授权受理页。
3. 发布阅读者先选择唯一键，再点击。设计、草稿或设备预览不能执行此动作。
4. 服务器从实际发布按钮读取目标及源组件，只证明源值确实存在于当前授权来源查询中。前端点击事件本身不构成凭据。
5. 目标页显示上下文说明；固定条件和逐请求权限继续生效。不经URL、referrer、history业务值或浏览器存储传值。

## 安全实现
- 同一个已发布datasource ID；一个number/string键；raw切片器；单值eq/in临时条件，最多20个。范围/多值/分组等复杂临时条件拒绝，不丢弃条件后继续。
- 来源已保存报告/页面/组件/按钮固定条件仅由服务器取出，并与当前用户ACL、临时筛选、候选等值一起作为strict mandatory过滤。无关联过滤报错，不默默忽略。允许作者保存的范围条件，不把这些条件重发成不受信任临时条件。
- 真实源查询沿用queryBudget、既有超时/尺寸限制；服务端生成私有单次缓存分区确保源证明不复用旧45秒缓存。每actor2秒准入、1024容量限制，不能由用户任意指定bypass key。
- 独立32字节随机opaque token，仅服务端内存保存业务值及双方发布/权限/session绑定，5分钟过期。不是回源或PDF token；无新密钥、新服务、数据库迁移。
- 目标每次查询开始/返回前重新核查双方会话/角色/发布/权限；服务器注入目标参数为严格mandatory过滤，目标已有固定条件与ACL不变。
- 原无参数reportLink完全保留。受理上下文禁exportRows/exportContext/refreshContext组合，服务器403，不只是隐藏按钮。普通导出/软刷新不变；本模式隐藏导出、不申请回源代次、不连续跨报告转发。
- 只在JS内存交接token。history仅一个requiresParameter布尔标记；刷新丢失、过期、重启、撤权均失败关闭。只有报告ID、当前导航意图、已解析上下文、已加载响应身份匹配才能画画布；同报告typed/ordinary切换也重新加载，不闪旧画布。
- 只支持当前单服务进程。多worker/实例、重启恢复不支持；找不到token即拒绝。5分钟内不逐查询重新扫描源数据存在性，但双方ACL/发布每次复核，目标始终受其当前强制范围限制。

## 合成浏览器验收
`node scripts/seed-manufacturing-review.ts --report-parameter`，8849，`.tmp/report-parameter-review/.env`；拒绝覆盖。原始夹具会保留备份。
- 来源 `r_manufacturing_review/parameter_source`，切片器`customer_key`，按钮`parameter_go`；源有保存的id≤2000范围。
- 目标 `r_parameter_destination/customer_detail`，卡`customer_count`、表`customer_rows`，目标也固定id≤2000、viewer ACL customer_id>0。
- 合成viewer选择CustomerId=1，源按钮实际POST验证后目标计数20，表20行（独立SQL核对）。URL只有目标报告ID，history只标记布尔值，无键值/token/字段。
- 无选择/多选应阻止；刷新目标应显示上下文丢失，不退回无参数的授权总量（viewer为1968；admin为2000）。重新回来源选择；旧无参按钮仍走正常流程。
- 部门账号能看来源页但无目标权限，不能看到目标按钮动作配置或通过prepare跳转。
- admin可声明受理字段/配置来源、保存重开发布。草稿与设备预览不调用prepare。真实 Chromium 已核验1440/1366/375、部门拒绝、旧普通授权查询1968、首次访问精确20、服务器拒重放/导出、刷新拒绝回退，真实撤权后按现有轮询关闭。[截图](screenshots/2026-11-17/next/customer-parameter/README.md)。

## 测试和回滚
真实Fastify+SQLite验证数字/文字源键、源固定范围/强制行权限、目标固定交集670、伪值/多值/跨会话/跨页/过期/撤权/换发布/换源、源查询途中撤权不发token、授权导出仍被上下文组合拒绝但普通导出保持。真实host/View组件受控测试覆盖内存丢失、导航意图更换及迟到响应；不是浏览器截图替代。
无新真实SQL Server/MySQL/PostgreSQL实例验证。Dot内部原生代理执行，无新Work/Codex任务、依赖或费用。代码独立提交；回滚先恢复源按钮/目标页旧配置，再回退代码，无数据库schema迁移，未生产操作。原生 Chromium 门禁已通过，远端结果见项目任务。

独立SQLite核对CustomerId=1的20个OrderId：315,336,542,636,656,920,926,1048,1153,1248,1431,1440,1465,1472,1517,1597,1716,1815,1872,1995。
