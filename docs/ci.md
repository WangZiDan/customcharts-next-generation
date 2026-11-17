# 持续集成（B 版本）

## 范围与触发

`.github/workflows/verify.yml` 在 push、pull_request 和手动触发时运行。仅申请 `contents: read`，checkout 不保存凭据，官方 Actions 固定完整提交 SHA。无部署、远程登录、生产数据、付费服务或外部数据库凭据。使用 GitHub 托管 `ubuntu-24.04` 和 Node.js `24.22.1`；运行 Actions 仍受仓库所属账号的配额/计费策略约束。

两个独立检查：

- `unit-and-build`：npm ci → ESLint → 两工作区 TypeScript 检查和前端构建 → 本地单元/集成测试 → 真实后端启动与静态资源验证。
- `dependency-security`：npm ci --ignore-scripts → npm audit --audit-level=high。包含开发依赖，high/critical 或审计服务不可用都会使检查失败，不自动修改锁文件，不隐藏失败。

Action 官方上游： [checkout](https://github.com/actions/checkout/tree/v7.0.1)、[setup-node](https://github.com/actions/setup-node/tree/v7.0.0)。不使用 pull_request_target，不向 PR 运行提供机密。分支保护需要仓库管理员另行配置，本工作流不会自动合并。

## 本地复现

```sh
npm ci
npm run ci
npm run audit:dependencies
```

`npm run ci` 顺序执行 lint、build、test:ci、verify:runtime。后端使用 Node.js 原生 TypeScript，不伪造编译产物；`build` 已包含后端 `tsc --noEmit`。`verify:runtime` 实际启动 `server/src/index.ts`，使用随机临时数据目录和回环端口，验证存活/就绪、前端 HTML/构建资源以及 API 404，退出后关闭子进程并移除本次生成的数据。此检查不是浏览器视觉验收。

`test:ci` 递归发现 `server/test/**/*.test.ts`，排除需独立外部服务的原有 `server/test/integration.test.ts`，禁用专用外库测试标志，并使用临时平台存储。真实 SQLite、路由和权限集成测试仍运行。SQL Server/MySQL/PostgreSQL 真服务兼容性由专用数据库验收单独执行；此 CI 通过不得描述为三种外库全部验收通过。

## ESLint 基线

采用明确的正确性规则及 React `rules-of-hooks`，覆盖 server/web/shared/scripts 的 JS、TS、TSX。包含 async Promise executor、重复分支、不可达代码、非法 finally、非法赋值、debugger 等检查，不做全项目格式重写。`exhaustive-deps` 与类型感知 lint 尚未启用，保留原有相关抑制注释；完整 TypeScript 类型检查独立强制执行。未把现有规则违规批量转换为忽略名单。

工具精确版本固定在锁文件。typescript-eslint 解析器使用兼容的 TypeScript 6.0.3；server/web 工作区仍各使用原有 TypeScript 7.0.2，未降低项目编译器版本。

## 本地实测（2026-11-17）

- `npm ci`：成功。
- `npm run lint`：成功；另验证 async Promise executor/debugger 故障样例会被拒绝。
- `npm run build`：后端和前端类型检查通过；Vite 实际构建成功。
- `npm run test:ci`：40 个本地测试文件，214 通过、0 失败、0 跳过。
- `npm run verify:runtime`：真实后端及构建静态资源检查成功。
- `npm run audit:dependencies`：0 vulnerabilities，退出码 0。此结论只对应当时 npm 公告数据库。
- 工作流 YAML 解析、三种触发、只读权限及完整 SHA 固定检查通过。

这些是本地检查，不是 GitHub 已运行记录。首次推送后仍须确认这两个远程检查在对应提交上实际通过；目前未推送或部署。

## 显式浏览器回归（不加入托管 CI）

`npm run test:browser` 使用本机 Python Playwright、系统 Chromium 和隔离合成制造数据，详见 [P1-02 运行与验收状态](browser-regression.md)。这是单独的 opt-in 检查，不包含在 `npm run ci` 中；当前独立 Codex 环境在 Chromium 进程 socket 处受阻，不能把已有 CI 通过视为浏览器验收通过。
