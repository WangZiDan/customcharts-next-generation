# B · Next 技术架构

前端 React 19、TypeScript、Vite 8、Zustand、ECharts 6、React Flow；服务端 Node.js 24.10+/Fastify 5。内部 SQLite 存会话、模型和发布数据，外部适配统一处理 SQL Server、MySQL、PostgreSQL、只读 SQLite 文件。模型关系、参数绑定、字段/行授权、草稿与发布隔离均在服务端控制。

产品工作流：探索、设计、数据图谱、数据连接和协作分区；三步设计；阅读筛选、页面书签、授权图谱与管理员指标配置、发布协同。

SQLite 文件适配：专用外部目录、只读、文件检查、有界 FIFO：4 个运行、64 个等待，等待和执行均有超时，Worker 实际退出才让出名额。报表查询入口另有限流；快照缓存有数量/体积限额并按授权上下文隔离。浏览器端查询身份包含继承和读者条件，防止临时条件改变但页面复用旧缓存。

账号、报表权限、凭据加密、审查与部署见 [部署](docs/deployment.md)。现有数据无需本次新迁移，旧发布保存及离线演练可参考 [备份/回退](docs/migration.md)。不访问生产。两版并行可设不同 `CC_SESSION_COOKIE_NAME`；旧环境仍默认 `cc_session`。
