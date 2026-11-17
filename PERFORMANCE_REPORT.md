# B · Next 性能记录

## P2-01 · 2026-11-17 · owned SQLite / real Fastify HTTP

复现（Node 24.10+，已有依赖）：

```sh
node scripts/benchmark-manufacturing-report.ts > /tmp/manufacturing-performance.json
```

不接受端口、URL、数据目录或其他参数。脚本创建独占临时目录，复用现有 manufacturing seed，检查精确 `.fixture-owner` 内容，然后启动自己的真实 Fastify 子进程，仅监听 `127.0.0.1`。剥离继承的 `CC_*` / `CUSTOMCHARTS_*` / `NODE_OPTIONS` 配置；只有子进程确认监听后才发送请求，结束时关闭子进程并移除本次目录。生成凭据不输出、不入库。旧的 `...ts 8800` 用法现在明确拒绝，不能指定已有服务或生产数据。

场景为 `/view/r_manufacturing_review?page=sales` 的全事业部发布页，单一合成 viewer 会话，8 个数据对象同时 POST `/api/query`（切片器、3 个卡片、趋势、地区、产品、明细），不包括登录、publication fetch、HTML、资源或浏览器绘制时间。每次 fetch 到完整解码/校验计时；每波等待所有 load 完成，不重试。1/2/4/16 并发各 100 波，分别 100/200/400/1600 load 样本；16 为有界 burst，每波最多 128 请求。百分位用 nearest-rank，p99 在 100 样本阶段只代表尾部少数观察，不是稳定 SLA。

每个 HTTP 200 都独立检查非空行；销售额、订单数、数量分别对账本次夹具的独立只读 SQL：**183,830,209.57 元 / 3,000 单 / 427,854 件**。另一对象失败也不会跳过已成功响应的校验。输出所有原始 load/request 时长与结果、全部/成功样本分布、attempted/success throughput、HTTP status 计数以及 status / timeout / other / validation 分类。429 overload 等 HTTP 状态保留；服务端 `code=timeout` 与客户端 TimeoutError 归 timeout（status 是否存在可区分来源）。失败 load 仍保留在全部时长分布，成功分布单独列出；校验/传输错误返回非零，HTTP 拒绝和 timeout 是可报告测量结果，退出 0 不等于没有失败。普通 CI 只做确定性 reducer 测试，没有延迟阈值。

### 本次测量

[结构化摘要](docs/performance-manufacturing-2026-11-17.json)。UTC 2026-11-17 08:40:51；Node v24.22.1、Linux x64 kernel 6.18.57、AMD EPYC 9V45、可见 9 logical CPU、10,451,427,328 bytes RAM（共享云环境可见资源，不是独占配额）。基线 de7037d 加本次 benchmark 改动；最终测量在 lint/build/test 完成后运行。完整逐次结果由复现命令输出，结构化摘要已归档。

首个 query batch：**305.71 ms**，8/8 成功。它是新服务器进程在登录和读取 publication 后的第一批查询；seed 在另一个进程已访问 SQLite，SQL oracle 也读过文件。不能称为磁盘冷启动、空 OS cache 或完整应用启动时间。

| 同时 load | load 样本 | p50 / p95 / p99 / max ms | 成功 load/s | 成功 query/s | HTTP 200 / 总请求 |
| --- | --- | --- | --- | --- | --- |
| 1 | 100 | 14.73 / 23.46 / 54.56 / 61.61 | 61.88 | 495.02 | 800 / 800 |
| 2 | 200 | 23.78 / 32.72 / 45.17 / 143.59 | 66.81 | 534.52 | 1600 / 1600 |
| 4 | 400 | 34.82 / 55.47 / 159.51 / 229.92 | 70.51 | 564.06 | 3200 / 3200 |
| 16 | 1600 | 125.81 / 262.77 / 319.18 / 405.18 | 64.98 | 519.83 | 12800 / 12800 |

各阶段（包括首批）overload/其他非 200 HTTP 状态、timeout、other、validation 均 **0**。合计 2301/2301 load、18408/18408 query 成功。分阶段吞吐包含波间调度时间，不能相加。

### 解释与下一步边界

- 重复请求固定模型/筛选/账号，保留默认服务端缓存与连接复用；本轮 warm 阶段总计约 34.91 秒。没有测 cache hit ratio、SQL 执行次数、缓存失效、多用户 ACL 分区或冷并发。不要据此推断 SQLite 能执行每秒 520 次未缓存 SQL。
- 16 并发比 4 并发尾延迟增加，吞吐没有增加。本次无重要产品 bug 证据，不修改查询架构或队列。作为人工比较基线保留；下一轮若产品目标需要，应另量化不同筛选/账号及缓存失效，再决定是否需要查询合并或队列调整。不要根据单次共享机器结果设 CI 耗时断言。
- 单次固定顺序运行，未随机交叉、未多次独立进程复验或做置信区间；客户端与服务端同机，闭环波次不是持续开放到达模型，不代表最大容量、真实网络或生产 SLA。没有实际触发 overload/timeout；这些分类由确定性 reducer 混合失败用例检查，不冒充真实过载实测。
- `node scripts/perf-smoke.ts` 保留为独立的 20,000 行查询/缓存基线（此次未重跑）；不混入本页的 HTTP load 数据。没有 PostgreSQL/MySQL/SQL Server 实库覆盖。
- 初始开发测量曾因旧脚本取整的 183830210 常量在收紧至分精度后失败，已记录初次失败原因。其 2301 次金额校验失败属于 benchmark oracle 问题；改用原库独立 SQL 后本节最终测量通过。初始运行还与 CI 重叠，不能用于性能比较。

### 真实浏览器工作负载确认

候选 a5631a6 在合成制造库上通过实际 Chromium 登录、加载和刷新，核对订单总数 3,000、数量 427,854 和金额展示，实际图表及表格均显示。 [画面与边界](docs/screenshots/2026-11-17/next/query-performance/README.md)。此层不测浏览器绘制时长；并发数据仍只来自上面的真实 Fastify HTTP 测试。

## 历史六批次记录（不是当前测量）


在解压、独立安装、构建的候选源码中启动临时服务。用同一合成销售看板、只读查看者，对同一页并发请求 8 个真实数据对象。每批对账金额与非空数据，首次批耗时 **456.92 ms**；5 次重复中位 **23.24 ms**，最大 **29.29 ms**。另一版本条件完全相同，详见 [对比](AB_COMPARISON.md)。

该历史端口方式已被上面的 owned-fixture 命令取代。另有 `node scripts/perf-smoke.ts` 作为 20,000 行冷/温查询基线。此为合成单机测量，随着缓存、机器负载和故障策略变化，不作为正式吞吐或 A/B 性能结论。
