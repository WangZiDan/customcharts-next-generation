# 待验收候选：2026-11-19

本轮只在已授权的 Dot 云电脑（Debian 13、Node v24.22.3、npm 11.9.0）运行，没有使用 Codex/Work、重置卡或 GitHub 托管运行器。待验收候选产品树为 `d7e1e607dfaee590082ef17129cf8d14025cfba9`，基于 `5745f51de3d60bc238f96a72f0a6eba6ded7eccb`。此前曾汇报的 464 是旧集成演练，不用于本候选。

| 独立候选 | 提交 | 状态 |
| --- | --- | --- |
| 明细行跳转：显式源/目标映射，区分空文本与 NULL | [2c7a923](https://github.com/WangZiDan/customcharts-next-generation/commit/2c7a9236986923ce7fb4db9573507c386c0fc065) | 待验收 |
| 删除页面前提示仍引用它的跳转按钮 | [95642ee](https://github.com/WangZiDan/customcharts-next-generation/commit/95642eeebe7f62f64dd6ca4d3e180715d4ff1ad3) | 待验收 |
| 阅读器显示未能应用的导航筛选 | [2f00275](https://github.com/WangZiDan/customcharts-next-generation/commit/2f002753ff6f0f18e2c524bd9f2df988e59d73e0) | 待验收 |
| 复制页面时让本页跳转指向新副本 | [fbec1ab](https://github.com/WangZiDan/customcharts-next-generation/commit/fbec1abe5ad7051d0a1563d5776005c1a93dfbda) | 待验收 |
| 浏览器夹具的启动错误分类和脱敏诊断 | [d7e1e60](https://github.com/WangZiDan/customcharts-next-generation/commit/d7e1e607dfaee590082ef17129cf8d14025cfba9) | 待验收 |

## 执行记录

- 组合候选：`npm run ci` 退出 0；原生测试 **472 通过、0 失败、0 跳过**。ESLint、前后端 TypeScript、Vite 构建、原生 Fastify/SQLite 服务与静态资源检查通过。依赖来自字节相同的锁文件。未覆盖单独的外部数据库验收。
- 组合候选：`npm run audit:dependencies` 退出 0（底层 `npm audit --audit-level=high`）：`found 0 vulnerabilities`。
- 组合候选：`CC_BROWSER_CHROMIUM=/usr/bin/chromium npm run test:ui -- --list` 只发现了 32 文件内的 192 项用例，不等于回归执行。
- Chromium 预检（基线 `5745f51`）：同一台 Dot 电脑上的真实 Fastify/SQLite 测试服务健康接口、页面及 9 项前端资源均返回 200。使用仓库支持的系统 Chromium 156.0.8078.79，Playwright 1.65.1 启动命令为 `chromium.launch({headless:true,executablePath:"/usr/bin/chromium",timeout:20000,env:ownedProfile})`，无额外浏览器参数；预检及同机批准路径复测分别在 0.15 和 0.13 秒失败。原始错误的脱敏摘录：`FATAL:chrome/browser/process_singleton_posix.cc:297 ... socket() failed: Operation not permitted (1)`。浏览器未连接，因此未访问页面。
- 也尝试了 `PLAYWRIGHT_BROWSERS_PATH=<isolated cache> PLAYWRIGHT_DOWNLOAD_CONNECTION_TIMEOUT=7000 timeout 55s playwright install chromium-headless-shell`，退出 1：`End of central directory record signature not found. Either not a zip file, or file is truncated.` 配套 headless shell 159.0.8154.6（rev 1255）未安装成功。
- 因 Chromium 预检未通过，按约定未启动 `npm run test:ui` 全量。**0 实际执行、0 新截图；192 项未运行，不能算作通过、失败或跳过。** 需要允许 Chromium 创建本地套接字、且能访问同机 Fastify 的已授权执行机，或者在同等条件下可成功安装并启动的 Playwright Chromium。普通功能回归不要求匹配像素基线。
- 像素回归独立待完成：保留基线和 `maxDiffPixels: 0`。当前是 Debian 13、Node v24.22.3、系统 Chromium 156.0.8078.79（只能读取版本，未能启动）、557 个字体文件且集合散列不匹配。正式基线要求 Ubuntu 24.04、Node v24.22.1、Playwright 1.65.1、Chromium 159.0.8154.6、88 个路径和内容均匹配的字体文件。未重建基线或修改阈值。

## Git 历史与安全

- Gitleaks 8.30.1 对 31 个变更文件的本地副本运行 `gitleaks dir --redact=100 --no-banner stages`，退出 0：`no leaks found`。这是变更文件扫描，不是 Git 历史扫描。
- `gh auth status --hostname github.com` 退出 1（`You are not logged into any GitHub hosts.`）；非交互只读 `git ls-remote` 退出 128（`fatal: could not read Username for 'https://github.com': terminal prompts disabled`）。私有 GitHub API 的逐文件读取不是完整 Git 工作副本。扫描还需要候选及其全部可达祖先的认证只读克隆或 Git bundle，不需要无关分支。
- 正式命令仍为 `gitleaks git --log-opts='HEAD' --redact=100 --no-banner .`；本轮未运行，没有新增豁免、关闭扫描或改写历史。候选不得合入 `dev` 或 `main`。

可核对日志：[两次 Chromium 预检记录](chromium-preflight.json) · [命令输出摘录](command-output.txt)。
