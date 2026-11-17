# UI6-01 重置本页临时筛选

新增按钮动作，仅发布阅读且宿主提供重置能力时可用，设计/预览/离屏导出不执行。一次显式点击：
- 清空当前画布的本地切片器覆盖，恢复每个切片器作者保存的默认值（不是全部取消选择）。
- 清空当前画布图表点选与下钻路径。
- 仅移除当前页的阅读器临时筛选、同看板页面跳转上下文；其他页面的状态字典保留。
- 不改变保存的报表/页面/图表固定筛选、模型、数据权限或报告配置。不重置表格本地排序、搜索文字、缩放、布局，也不覆盖其他页面。

未增加查询端点/权限/数据路径；变化后的查询继续通过既有引擎与强制ACL。不递增refreshToken、不清缓存、不承诺强制回源刷新。数据只因有效筛选改变而重新取数；原筛选条“清除”保持原语义（切片器置空而非恢复默认，且不清Viewer阅读器参数），二者明确不同。

## 验证
npm run ci：306测试通过、0失败/跳过；ESLint、前后端类型、Vite和原生后端/SQLite/HTML冒烟通过。
新增纯状态作用范围/幂等与作者默认恢复测试、实际ActionButton发布/设计/预览事件测试；Fastify/SQLite保存重开发布和重置后的固定筛选+强制行权限验证。真实 Chromium 已在 1440、1366、375 像素验证，0→670、固定条件/强制权限保留、保存快照不变。[截图与验收记录](screenshots/2026-11-17/next/reset-filters/README.md)。

## 原生浏览器合成 fixture
node scripts/seed-manufacturing-review.ts --reset-filters
node --env-file=.tmp/reset-filters-review/.env server/src/index.ts
端口8835，r_manufacturing_review；button_source / button_target。
- reset_button_source / reset_button_target：重置按钮（x640,y205）。
- 目标页固定订单id<=2000；reset_default_department 作者默认部门1；button_count 基线为670（独立SQL对账）。
- 来源选部门2后通过button_go跳转，目标默认部门1与跳转部门2冲突应0；重置清除跳转条件并恢复默认部门1，应670。
- 清除切片器覆盖至全部后目标为2000；按重置再次回670，不得误报3000。
- 阅读器新增临时条件/点选/下钻后重置；确认当前页恢复默认，其余页面临时筛选保留。
- manufacturing_department 具有目标页查看权且强制部门1；任何重置不得超过固定+权限允许的670。来源仍991。
- 1440/1366/375，Enter点击，重复重置幂等，保存报告快照无变化；设计/预览按钮不能执行。

非产品数据迁移；fixture为明确合成数据。Dot内部原生代理实现，无新Work/Codex委派或额外Credits。
