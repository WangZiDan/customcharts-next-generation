# CustomCharts Next 执行方式与用量记录

从 2026-11-17 起，维护优先使用 Dot 自身云端执行，不降低开发或测试标准，不重复委派可复用的工作。普通任务由 Dot 自身完成，复杂代码开发优先考虑 Codex，复杂多步骤任务可使用 ChatGPT Work，均合理使用现有 Pro 额度，但未经授权不购买额外 Credits，不开启付费增补。这里记录实际发起的任务，不根据执行方式推断账单。

- **Dot 自身执行**：Dot 在自身云端环境中读写代码、构建、测试和操作 GitHub。若用 Dot 原生子代理分担，注明具体工作；不把它记成另外发起的 ChatGPT Work 或 Codex 任务。
- **ChatGPT Work 委派**：通过独立的 ChatGPT Work 任务执行的工作，记录任务用途、对应 PR／结果及可核实的 Pro 用量。
- **Codex 委派**：通过独立的 Codex 任务执行的工作，记录任务用途、对应 PR／结果及可核实的 Pro 用量。
- **GitHub Actions**：单独记录仓库远端 CI 的结果，与 Dot / Work / Codex 的执行记录分开。

没有另行发起该类任务时写「未调用」。拿不到可归因的额度或账单数据时写「无法核实」，不写成「消耗 0」。不在仓库记录私有用量截图、认证信息或客户数据。

## 已核实的维护记录

以下是可核实的 GitHub 建仓和首轮维护过程，不追溯推断早期 A/B 交付的额度。

| 日期 | 工作 | Dot 自身执行 | ChatGPT Work 委派 | Codex 委派 | GitHub Actions |
| --- | --- | --- | --- | --- | --- |
| 2026-11-17 | 初始 B 版导入及 [CI 与仓库安全 PR #1](https://github.com/WangZiDan/customcharts-next-generation/pull/1) | 核对 246 个交付文件、建私库并导入。Dot 原生子代理协助 CI；Dot 核验 214 项本地测试和安全扫描 | 未调用 | 未调用 | 构建、依赖审计与仓库安全检查通过 |
| 2026-11-17 | [查询返回前复核权限 PR #2](https://github.com/WangZiDan/customcharts-next-generation/pull/2) | Dot 原生子代理实现与测试；Dot 审查、推送、验证 233 项本地测试 | 未调用 | 未调用 | 采用修正后的 CI，构建及仓库安全检查通过 |
| 2026-11-17 | [维护表格跳转字段完整性 PR #3](https://github.com/WangZiDan/customcharts-next-generation/pull/3) | Dot 原生子代理实现与测试；Dot 审查、推送、验证 222 项本地测试 | 未调用 | 未调用 | 采用修正后的 CI，构建及仓库安全检查通过 |
| 2026-11-17 | 发布快照授权 P0-02 | Dot 自身云端核对仓库、实现及运行本地 CI；235 项测试通过 | 未调用 | 未调用 | 对应 PR 运行结果以 GitHub 为准 |

上述任务未购买额外 Credits。账号额度的具体变化无法核实。后续重要改动在同一 PR 中更新本记录或在 PR 中列明执行方式，随后补入正式记录。
