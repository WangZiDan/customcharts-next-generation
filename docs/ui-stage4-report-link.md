# UI4-08 其他授权已发布看板（无参数）

作者从现有 /api/publications 授权目录选择另一个已发布看板；配置仅保存标识符，不保存目标名称、页面、URL、筛选或业务字段。标识符只允许字母数字下划线横线，不接受URL/path/query。未添加权限、端点或跨模型参数机制。

来源发布响应按当前用户检查目标是否存在、已发布、可查看且至少一个获准页面；不可用时移除整个buttonAction，不返回其目标标识或名称。检查目标仅使用原有scopedDoc/effective，不递归解析目标按钮；按每份来源响应缓存同一目标检查。

阅读时每次显式点击现有 /published 再检查目标，成功后通过Viewer路由进入无query的目标地址，目标Reader再独立取授权快照/查询。拒绝或已变化返回通用错误，不显示服务器细节；在途防重复，来源页面切换/卸载后不得迟到跳转。旧快照即使还显示按钮，撤权后点击也失败。权限可能在预检查后变化，目标Reader自身门禁继续阻止内容展示。

设计/预览不跳转。Viewer原有跨报告load effect清除pageContext、readerFilters、查询缓存及临时视图，未转发来源过滤状态。来源作者自行写的按钮文字仍属于来源内容，不由平台推断是否包含业务名称；平台不会从无权限目标读取并填充名称。

## 真实浏览器（父任务待验）
node scripts/seed-manufacturing-review.ts --report-links
node --env-file=.tmp/report-link-review/.env server/src/index.ts
端口8832。来源 r_manufacturing_review，button_source/button_target，report_button_source/report_button_target。目标 r_synthetic_destination；故意同名页ID button_source，destination_count 真实3000。

- manufacturing_viewer：来源切片器选1、同页导航后991；点击跨报告按钮仍目标3000，URL不含page/filter/customer等参数。目标Model/查询独立授权。
- manufacturing_department：有来源查看权但无目标权，来源按钮action被删除且目录无目标名称；目标直接API拒绝。
- 设计器只从真实授权目录选择，保存重开发布；预览不跳转。
- 用fixture管理测试仅撤销目标权限/取消发布/删除，再点仍在来源旧页面的按钮，应保持来源并给通用提示；不要变更生产数据。
- 1440/1366/375和键盘操作；无新网络服务或外站。

测试含真实Fastify/SQLite保存重开发布、来源配置裁剪、目标撤权/零可用页/取消发布/删除、异步重新校验/过期结果/无参数、ID输入边界。浏览器截图与远端门禁未完成前不标交付。
