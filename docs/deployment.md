# 源码部署与验证

本页是部署说明，不代表已在生产环境部署或已完成三种外部数据库实测。代码使用 React 前端、Fastify 后端及 Node 原生 TypeScript/SQLite 能力。

## 运行条件与目录边界

- Node.js **24.10.0 或更高的 24.x 维护版本**，配套 npm；以 `package-lock.json` 锁定安装依赖。其他主版本需要重新验证，不把版本号更高视为自动兼容。
- 保留 `server/`、`shared/`、`web/dist/` 和运行依赖。`npm run build` 做类型检查并生成前端；后端由 Node 直接运行 `.ts`，不是独立的 `server/dist` 包。
- `CC_DATA_DIR` 是平台可写持久目录，保存账号、权限、报表及相关密钥/业务历史库。必须跨升级保留，不得放在静态资源目录、临时发布目录或版本控制中。
- `CC_EXTERNAL_SQLITE_DIR` 是可选的外部只读数据文件目录，必须与平台目录分离，且不能相互嵌套。由管理员维护，不是用户上传目录；不配置时外部 SQLite 禁用。
- 进程使用专用低权限账号。平台目录仅应用账号及备份管理员可访问；外部 SQLite 快照由可信管理员维护，应用只读。避免与不可信进程共享可写目录。

## 先在本机完成首次初始化

源码默认监听地址可能是 `0.0.0.0`，所以部署时必须显式绑定 loopback。先不要配置公网入口或反向代理，也不要导入真实业务库。

Linux/macOS 示例（路径仅为示例，先由管理员准备目录和权限）：

```sh
npm ci
npm run build
export CC_HOST=127.0.0.1
export CC_PORT=8787
export CC_DATA_DIR=/srv/customcharts/platform-data
npm start
```

Windows PowerShell 的等价环境设置：

```powershell
$env:CC_HOST = '127.0.0.1'
$env:CC_PORT = '8787'
$env:CC_DATA_DIR = 'E:\CustomChartsData\platform'
npm ci
npm run build
npm start
```

仅从服务器本机打开 `http://127.0.0.1:8787`，完成首个管理员账号创建，检查登录、权限和空白看板。远程服务器可使用受控 SSH 隧道访问 loopback，不要为首次注册临时开放公网。不要运行 `users -- reset` 来做日常部署或升级。

## HTTPS 反向代理前的检查

首次管理员创建完成后，停止应用，配置 `CC_SECURE_COOKIES=1`，以相同数据目录重新启动，再接入组织管理的 HTTPS 反向代理。该变量只强制 Cookie 的 Secure 属性，**不会自行启用 TLS**。设置后应通过 HTTPS 入口使用浏览器，不以本机明文 HTTP 登录失败判断服务异常。

- 同机代理上游使用 `http://127.0.0.1:8787`，应用端口不对公网开放；若代理位于另一台机器或容器，需另行设计受限私网链路和访问控制，不能照搬 loopback 示例。
- 不依赖未配置的 `trustProxy` 或任意客户端 `X-Forwarded-*` 标头推断安全连接；TLS 在代理终止时显式使用 `CC_SECURE_COOKIES=1`。
- 代理透传正常请求路径，配置合理请求体/连接超时；不要把 Node 开发服务器 (`npm run dev`) 暴露到公网。
- 验证 HTTPS 登录、登出、普通账号授权、静态资源及拒绝未授权访问，再放开正式入口。
- `/api/health/live` 仅确认服务存活；`/api/health/ready` 检查前端构建文件及平台存储基本可用，**不证明客户数据源可连接**。
- 由现有进程管理器管理重启和日志；升级优先发 SIGTERM，等待正常关闭后切换版本。不要将日志或数据库配置输出到公开 CI 附件。

## 配置参考

| 变量 | 用途与要求 |
| --- | --- |
| `CC_HOST` | 监听地址，初始化和同机代理场景使用 `127.0.0.1` |
| `CC_PORT` | 应用端口，默认 8787 |
| `CC_DATA_DIR` | 平台可写持久目录，使用绝对路径并纳入备份 |
| `CC_SECURE_COOKIES` | HTTPS 发布时设 `1`，TLS 仍由代理负责 |
| `CC_EXTERNAL_SQLITE_DIR` | 外部 SQLite 专用目录；未配置则禁用；与平台目录完全分离 |
| `CC_QUERY_TIMEOUT_MS` | 查询时间预算，默认 60000 毫秒，使用有效正整数；SQLite 原生执行的中止属于尽力而为 |
| `CC_SECRET_KEY` | 如采用外部密钥方式，遵循项目密钥格式及现有部署约定；不要随重启随机更换或写入仓库 |

数据源仅使用最小权限只读账号。连接数据库是单独的受控操作，不会因平台部署完成就自动连接生产库。

## 外部 SQLite 快照要求

在数据源中填写专用目录下的相对文件名，例如 `sales.sqlite`，不是任意绝对路径或浏览器上传。允许 `.db`、`.sqlite`、`.sqlite3` 普通文件；当前文件大小上限 2 GiB。禁止路径穿越、文件/中间路径符号链接、硬链接及平台内部 `app.db` / `access.db` / `textile.db`。将根目录设置为真实、独立目录，不使用链接替换来更新文件。

发布一个已完成、一致的只读快照，不要直接复制仍在写入的 SQLite 主文件。在 WAL 模式下，已提交数据可能仍位于 `-wal`；仅复制 `.db` 可能缺数据。应在来源系统使用其一致性备份/导出流程，或由管理员协调停写和检查点后生成自包含快照，再放入专用目录。不要让应用指向实时写入的业务 SQLite，不要手动删除活动 WAL/SHM 文件。更新时先暂停受影响数据源查询，验证新快照，再按受控流程替换；不是通过符号链接切换。

外部 SQLite、平台配置库和内置纺织数据集是三个不同边界。前者的只读接入不允许读取后两者的磁盘文件。

## 验证与 CI 的含义

`.github/workflows/verify.yml` 提供 GitHub 托管 Linux runner 上的 Node 24.10.0 基线：`npm ci`、单元/本地合成 SQLite 测试、`npm run build`。不配置外部数据库服务、不发布、不部署、不上传数据产物；显式排除 `integration.test.ts`，所以绿色结果**不代表三库集成通过**。依赖安装需要访问标准 npm registry；本地测试的 SQLite 文件是临时合成数据，并非业务数据库。

三种外部数据库另走显式独立门禁，见 [可移植数据库门禁](../scripts/test-db-gate.md)：

```sh
node scripts/test-db-gate.ts --docker
```

必须在隔离且兼容的 Docker 机器上执行，运行前审阅 SQL Server 镜像许可。当前提供环境没有 Docker/Podman/数据库服务，因此该门禁的三库结果尚未验证。缺 Docker、缺配置或不足三库均应失败，不把跳过视为兼容。

升级、平台文件一致性备份和回滚步骤见 [迁移与备份](migration.md)。切换前在副本上完成恢复演练，不直接拿唯一生产数据试升级。
