# CustomCharts B · Next 路线图

1. 不可变基线和独立开发：完成。二次上传源码与第一份原件哈希相同，保持原版备份；复用上一轮验证过的数据和权限底座，A、B 双目录、双 Git 历史。
2. 浏览器可用版本：完成。实际呈现并浏览首页、工作台、图表、模型与看板，修复真实浏览器暴露的并发取数与筛选刷新错误。
3. 本地选型与发布包：完成。两套完整源码独立安装／构建、合成制造夹具、功能与浏览器证据、独立真库验证。没有部署生产。
4. 商业投产门槛：按目标环境另验 SQL Server、反向代理、真实组织权限、备份恢复、并发 SLA 以及终端/浏览器矩阵。

设计方向：新一代产品流程。A/B 都严格保持 React/TypeScript/Fastify 的实际栈，设计差异不通过迁移业务库制造。

## 长期维护

唯一正式来源为 [CustomCharts Next 私有仓库](https://github.com/WangZiDan/customcharts-next-generation)。`main` 由所有者控制；`dev` 用于所有者日常拉取验收；`ai/continuous-optimization` 是唯一长期开发分支。开发、验证、发布与临时分支清理规则见 [分支与验收流程](docs/branch-policy.md)。
