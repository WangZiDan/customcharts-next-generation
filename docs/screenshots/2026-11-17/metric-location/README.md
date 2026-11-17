# 草稿指标保存后定位 · 真实运行证据

基于 `e31f34df2aac3c108e47051f525351af72b74056`，保持原 React/Fastify/SQLite 架构及接口。原 measures 接口已经返回新指标 ID 和 revision；本任务让前端使用该 ID，在刷新后的授权目录中定位实际保存结果，而不是清空搜索并返回普通列表。

- 保留原搜索，切到指标视图，展示单独的新草稿卡片、真实聚合口径和原模型入口。
- 键盘焦点落到保存结果；匹配搜索时不重复显示；可收起结果恢复普通列表。
- 卡片适应桌面和 375px；局部样式，不改变全局设计或发布行为。

截图分别为 `before-save`（保存前）、`configure-draft`（配置真实字段）、`located-draft`（保存并定位）、`reloaded-draft`（刷新后按名称查到持久化指标）。这些是同一候选的真实交互状态，不是旧版本与新版本的伪造对比。

测试使用明确合成的制造业务 SQLite、真实 Fastify 与原生系统 Chromium。每个尺寸独立初始化数据库，结束后清理；没有真实客户数据、外部数据库连接或模拟业务 API。覆盖 1440、1366、375。

断言：POST201、持久化 ID/名称/revision、指标数量仅增一、搜索保留、焦点、无重复、收起、刷新可查、页面无横向溢出；已发布 JSON 完整不变；查看者无创作按钮、真实写入403、拒绝后草稿与发布版完整不变；浏览器运行时/console error 为零。

未覆盖：新指标配置全部组合、跨编辑员字段授权、真实 SQL Server/MySQL/PostgreSQL、完整全站回归（托管发布门禁的后续状态见下）。此任务不更改这些权限或数据库能力；独立浏览器测试不替代发布门禁。

执行由 Dot 原生云端完成，未调用额外 Work/Codex 任务，未购买额度。原始截图验收时尚未推送；后续于 2026-11-17 验证 `8eaa1e55ee6d30df77f1fdc511796b57504e8108` 托管门禁通过并同步 AI/dev：[UI CI](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44124524139)。main 与生产未变更。

最终运行：2026-11-17T16:13:05.780Z 开始，3 通过，16.679 秒。详见 results.json。

## 选录截图

- 1440px：[保存前](1440-before-save.jpg) · [配置](1440-configure-draft.jpg) · [保存定位](1440-located-draft.jpg) · [刷新后查询](1440-reloaded-draft.jpg)
- 1366px：[保存定位](1366-located-draft.jpg)
- 375px：[配置](375-configure-draft.jpg) · [保存定位](375-located-draft.jpg) · [刷新后查询](375-reloaded-draft.jpg)

以上是原始浏览器截图的 JPEG 编码，未裁剪、拼接或生成内容。
