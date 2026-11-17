# B · Next 数据库验证

## P2-02 · 当前 AI tree 复测 · 2026-11-17

实测源码：`a21e4f4826420cff679d30f3c797d2af5f77a6d9`，tree `7329e57e55a46b7427b625315e6b97d53d277311`；开始与测试结束时工作区干净。本轮只补充验证文档，无产品代码、依赖或数据库结构改动。Node v24.22.1、npm 11.9.0、Linux x86_64，复用已安装依赖和先前已验的官方数据库二进制。

| 适配器 | 本轮实际运行 | 结果及覆盖边界 |
| --- | --- | --- |
| SQLite 3.53.4 | `server/test/sqlite-external.test.ts`，新建专用合成文件 | **11/11，0 失败、0 跳过**。目录/视图/类型/FK、参数与大整数、JOIN/聚合/筛选、拒写/ATTACH/变更 pragma、路径与符号链接限制、24 查询突发、队列上限/超时/关闭与错误脱敏。不是生产负载测试。 |
| MySQL Community 8.4.10 | 新 datadir、仅回环 TCP、随机独立 root/reader 凭据、SELECT-only reader；当前树生成固定种子销售夹具 | **16/16，0 失败、0 跳过**。8 地区、6 品类、300 客户、80 产品、6,000 订单、17,869 明细、176 目标；目录/注释/FK、中文与 NULL、跨表与多事实聚合、日期/筛选、矩阵小计、卡片/切片器、两种钻取、全量导出查询和拒写。金额对账主要与同一夹具上的直接 SQL 比较。 |
| PostgreSQL 17.11 | 新非 root cluster、SCRAM、仅回环 TCP、独立 SELECT-only reader，120 行独立整数分金标 | **12/12，0 失败**（自定义断言 runner，无 skip 分支）。实际服务版本断言、目录/视图/中文列备注/FK、独立合计、JOIN/NULL、月分组、NULL 谓词、绑定参数、排序/limit、会话只读、拒写、1000 ms statement timeout。不是 MySQL 的 16 项大销售夹具，也未声称 PG 全量业务覆盖。 |
| SQL Server | **实库未验证，0 项实库执行** | PATH 无 docker/podman/sqlservr/sqlcmd；未找到 `/opt/mssql`、Docker socket/存储或共享目录中的服务运行时。npm 的 `mssql` 是客户端，不能算实例。没有拉镜像、安装、接受 EULA 或申请服务。 |

SQL Server 的确定性证据：`node --disable-warning=ExperimentalWarning --test server/test/sql.test.ts` 共 **8 通过、0 失败/跳过**；其中 **3 项直接断言 MSSQL 编译**（TOP/引号/@p 参数/NULL 排序、CONVERT 月分组/COUNT_BIG/日期范围参数、标识符转义），另 1 项含 MSSQL 连接串解析。其余是跨方言或通用/PG 断言，不能写成 8 项 SQL Server 实库测试。未执行 MSSQL 专有 16 项集成门禁。

### 执行与重现

本机审计证据目录：`/tmp/cc-p2-evidence-02o31167/`，含 `sqlite.log`、`sql-compilation.log`、`mysql-tests.log`、`mysql-version.log`、`mysql-fixture.log`、`postgres.json`、`ci.log`、`tracked-files.log`。这些是本地执行证据，未作为数据库文件/配置或凭据提交。

当前环境重放：在本 checkout 执行 `python3 /tmp/p2-db-run.py`。临时 wrapper SHA-256：`859d065a0d210e3a9559b14b3c78313c24228f025f61c7fed0b9842759f9dddf`；该文件和上述日志仅保留于执行环境，不是跨机器交付依赖。

适配步骤可由已验的 `/workspace/shared/dual-validation/run-mysql-real.sh`、`run-postgres-real-check.sh` 和 `postgres-real-check.mjs` 重建：

1. 所有源码/seed/测试路径改成当前 checkout，移除 A/B 循环；不得直接运行旧脚本去修改旧夹具或覆盖 A/B 证据。
2. 用 `mkdtemp` 建独占目录，清除继承的外库测试变量，`CC_DATA_DIR` 指向临时平台目录；随机凭据只在私有文件/进程环境中传递。使用既有 verified runtime，不能下载替代版本。
3. PG 用新 initdb（SCRAM、C.UTF-8）；pg_ctl 只监听回环且禁用 Unix socket。本次隔离端口 25439；checker 的 allowlist 只替换为当前 checkout，并同步端口。原 checker SHA-256：`381a303a0733785eaeac756614131ac3c298b0915640cc5d595a7edadb33e0e7`，除路径/端口外断言不变。`CC_QUERY_TIMEOUT_MS=1000`，执行 checker 后 fast stop。
4. MySQL 新 datadir `--initialize-insecure`，启动前生成 mode-600 init-file 设置随机 root 密码、创建专用库和 SELECT reader；`--socket=`、`--mysqlx=OFF`、仅回环 TCP，本次隔离端口 18919。服务初始化失败或端口冲突即失败，不复用其他实例。当前 `gen-sample-sql.ts` 生成并导入合成 SQL 后，用 `CUSTOMCHARTS_TEST_DEDICATED=1 CUSTOMCHARTS_TEST_STRICT=1` 和新 reader 环境连接串运行 `node --disable-warning=ExperimentalWarning --test --test-name-pattern='mysql 测试库' server/test/integration.test.ts`。选择范围只有 MySQL；没有把其他引擎的未执行项算通过。
5. finally 停止自己创建的服务，删除临时数据/密码/初始化 SQL。此次完整退出 0，服务已停止，夹具已删除。旧 runtime、旧 fixture、旧证据未修改。

复测本地通用门禁：`npm run ci` 退出 0，lint、server/web typecheck、Vite build、**253 本地测试通过/0 失败/0 跳过**、真实 HTTP/SQLite readiness/静态资源/API 404 通过。CI 排除外库 integration 文件；上述数据库证据是另跑，数量不可简单相加（SQLite/SQL 单测已经包含在 253 中）。`node scripts/check-tracked-files.mjs` 289 文件通过。未重装依赖，未执行联网审计或远端 Actions。

### SQL Server 后续真实实例门禁（本轮未运行）

仅在已有、获授权、接受条款的独立 SQL Server 测试运行时上：创建空 `customcharts_test`；用 `node scripts/gen-sample-sql.ts <新临时目录>` 生成 `sample-mssql.sql`，由该实例管理员在新库导入（支持 GO 批次）；创建随机合成 reader，仅授予连接和该库 SELECT，不能赋予写权限。连接串通过当前进程的 `CUSTOMCHARTS_TEST_MSSQL` 注入，不写入 repo、不打印。

```sh
CUSTOMCHARTS_TEST_DEDICATED=1 CUSTOMCHARTS_TEST_STRICT=1 \
  node --disable-warning=ExperimentalWarning --test \
  --test-name-pattern='mssql 测试库' server/test/integration.test.ts
```

成功标准为 16 实测通过、0 失败/跳过，另记录服务 `SELECT @@VERSION` 的脱敏版本摘要；完成后仅删除本次拥有的 fixture/reader。这个门禁包含拒写探针，不能对生产或既有数据运行。可另在获准容器许可与镜像来源后运行 `node scripts/test-db-gate.ts --docker` 验证三引擎共同 24 行 smoke，但不能替代上述扩展 suite。本轮没有接受许可，也没有运行该三容器脚本。

### 真实 Chromium 界面验收

合成管理员在实际连接中心通过 SQLite 3.53.4 检查，并展开 `sales_orders` 核对 `order_date` 的 DATE 类型。[实际截图与边界](docs/screenshots/2026-11-17/next/database-matrix/README.md)。本节只覆盖 SQLite 界面；MySQL/PostgreSQL 已通过上表的真实实例自动化，不冒充浏览器截图。SQL Server 未连接真实实例。

以下内容为旧 A/B 基线历史，不能替代以上当前树复测。

## 历史 A/B 基线

| 适配器 | 实例 | 实测结果 |
|---|---|---|
| 外部 SQLite | Node SQLite 3.53.4，专用合成文件 | 11 项外部文件适配回归通过；24 图表并发不丢任务；3 项合成业务夹具回归通过；真实 API 执行 27 个图表查询、销售对账、月分组、切片器、钻取与部门权限 |
| PostgreSQL | PostgreSQL 17.11，Debian 官方已验软件包，临时回环服务 | 独立 120 行金标，共 12 通过：目录/视图/中文/FK、聚合、JOIN 与 NULL、DATE、参数、排序、只读拒写、1000 ms 超时 |
| MySQL | MySQL Community 8.4.10，官方最小二进制，临时回环服务 | 16 项实际集成通过；6,000 订单、17,869 条明细，真实注释、关系、中文、筛选、矩阵、钻取、多事实聚合、只读 |
| SQL Server | 无可使用的独立实例 | 方言与引擎查询编译单测通过；**实库未验证**，未运行 SQL Server 专有的 16 项集成测试 |

本机没有 Docker/Podman 套件与 daemon。PG 使用临时非 root TCP cluster；MySQL 官方包初次因 UNIX socket 启动失败，后改为明确空 socket、仅 loopback TCP 和临时初始化文件，最终成功。未用生产连接。隔离服务在验证结束后停止。没有取得 SQL Server 云端实例，不申请收费资源，也不以模拟代替实库。

同一引擎下 A/B 用相同测试数据、口径和最小权限。不要把默认 `npm test` 的 33 跳过算通过；另行实测的 PG/MySQL 见上表。完整本地合成制造业样例可用 `scripts/seed-manufacturing-review.ts`，外库门禁见 [test-db-gate](scripts/test-db-gate.md)。

参考运行方法：[PostgreSQL 初始化](https://www.postgresql.org/docs/current/app-initdb.html)、[MySQL 通用二进制](https://dev.mysql.com/doc/refman/8.4/en/binary-installation.html)、[SQL Server Linux 容器](https://learn.microsoft.com/sql/linux/quickstart-install-connect-docker?view=sql-server-ver16)。
