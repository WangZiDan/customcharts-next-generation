# B · Next 数据库验证

| 适配器 | 实例 | 实测结果 |
|---|---|---|
| 外部 SQLite | Node SQLite 3.53.4，专用合成文件 | 11 项外部文件适配回归通过；24 图表并发不丢任务；3 项合成业务夹具回归通过；真实 API 执行 27 个图表查询、销售对账、月分组、切片器、钻取与部门权限 |
| PostgreSQL | PostgreSQL 17.11，Debian 官方已验软件包，临时回环服务 | 独立 120 行金标，共 12 通过：目录/视图/中文/FK、聚合、JOIN 与 NULL、DATE、参数、排序、只读拒写、1000 ms 超时 |
| MySQL | MySQL Community 8.4.10，官方最小二进制，临时回环服务 | 16 项实际集成通过；6,000 订单、17,869 条明细，真实注释、关系、中文、筛选、矩阵、钻取、多事实聚合、只读 |
| SQL Server | 无可使用的独立实例 | 方言与引擎查询编译单测通过；**实库未验证**，未运行 SQL Server 专有的 16 项集成测试 |

本机没有 Docker/Podman 套件与 daemon。PG 使用临时非 root TCP cluster；MySQL 官方包初次因 UNIX socket 启动失败，后改为明确空 socket、仅 loopback TCP 和临时初始化文件，最终成功。未用生产连接。隔离服务在验证结束后停止。没有取得 SQL Server 云端实例，不申请收费资源，也不以模拟代替实库。

同一引擎下 A/B 用相同测试数据、口径和最小权限。不要把默认 `npm test` 的 33 跳过算通过；另行实测的 PG/MySQL 见上表。完整本地合成制造业样例可用 `scripts/seed-manufacturing-review.ts`，外库门禁见 [test-db-gate](scripts/test-db-gate.md)。

参考运行方法：[PostgreSQL 初始化](https://www.postgresql.org/docs/current/app-initdb.html)、[MySQL 通用二进制](https://dev.mysql.com/doc/refman/8.4/en/binary-installation.html)、[SQL Server Linux 容器](https://learn.microsoft.com/sql/linux/quickstart-install-connect-docker?view=sql-server-ver16)。
