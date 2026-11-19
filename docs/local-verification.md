# CustomCharts Next：本地验证与 Actions 使用规则

GitHub 只用于保存代码、管理版本和分支。不要把 push、PR、定时任务或其他事件当作允许使用 GitHub 托管计算的信号。开发分支中的 Actions 入口只接受人工派发，而且运行者必须明确选择 `explicit_hosted_runner_authorization`。没有项目所有者针对该次运行的明确授权，不得启用或派发 GitHub 托管任务。仓库级 Actions 目前保持停用，覆盖仍保留旧定义的分支；不要借此取消或降低发布检查标准。此规则不授权修改账单、提高预算、购买额度或使用 Codex 重置卡。

## 开发与验收

优先使用用户已有的 Codex 额度（可用时）或已授权的 Dot 执行环境。安装和验收仅使用合成数据；数据库、运行日志和凭据不纳入源码提交。在精确的候选 SHA 上保留命令、版本、退出码和证据。

```sh
npm ci
npm run ci
npm run audit:dependencies
node scripts/check-tracked-files.mjs
npm run typecheck:storybook && npm run build:storybook
npx --no-install playwright install chromium
npm run test:storybook
npm run test:ui
npm run test:ui:visual
```

`npm run ci` 包含 lint、两端 TypeScript、Vite 构建、单元／集成测试及真实 Fastify／SQLite 启动检查。浏览器测试需要 Playwright 匹配的 Chromium、Linux 浏览器系统依赖，以及浏览器与合成测试服务可在同一隔离环境访问同一回环地址。页面验收保持 1440、1366、375 px；继续使用原像素基线和比较阈值，不因本地环境改写基线。平台或浏览器版本不匹配时记录限制，不能以测试发现、SSR 或截图代替浏览器实跑。

历史敏感信息检查使用 Gitleaks 8.30.1，在包含正式候选及完整可达祖先的真实 Git checkout 内执行。版本和校验和见 `.github/workflows/repository-safety.yml`，原扫描命令不变：

```sh
gitleaks git --log-opts='HEAD' --redact=100 --no-banner .
```

自行重建的源码快照、浅克隆或合成扫描只能提供局部证据，不能认定真实历史门禁通过。依赖审计、历史扫描和完整浏览器检查要分别记录结果。不通过、未运行或不适用须分别标注，全部必要检查通过才能更新 `dev`；`main` 仍须所有者确认。
