# CustomCharts Next 协作与维护

此仓库仅包含 CustomCharts **Next（B 版）**。初始提交的文件树与已交付的 B 版源码 ZIP 一致；原始项目、A 版和此前的开发历史不在本仓库。

## 分支与评审

- `main` 是稳定分支。除首次导入已验证的发布快照外，通过人工审查和合并的 Pull Request 更新；不得自动合并、强推或部署生产。
- `ai/continuous-optimization` 是唯一长期开发分支；`dev` 是已验证的日常验收分支。不要为每个小任务建分支，少数必要的临时分支按 [分支、验收与截图门禁](docs/branch-policy.md) 管理。
- 每项改动单独提交，检查完整差异，在 PR 中记录测试、风险和回滚方式。用新的 revert PR 回滚已合并的变更，不改写 `main` 历史。
- CI 出错先判断是代码、基础设施还是依赖告警，安全可修的问题只在开发分支处理；不要跳过检查、隐去失败，或绕过评审。
- 如果 GitHub 套餐支持，为 `main` 要求 PR、已通过的 CI 和适当的独立审查；禁止强推和删除。作者不能批准自己的 PR。若只有一个 GitHub 身份，不为满足审查要求擅自授予其他人访问权限。远端保护控制是否生效须单独核实。

## 数据、密钥和环境

- 仓库必须保持 Private。CI 仅使用本地生成的合成数据和临时 SQLite；不依赖生产环境，不自动部署。
- 不提交 `.env`、Token、真实客户数据、数据库或备份。Git 忽略规则不是安全边界：提交前审查差异，只上传必要文件。
- 在本地执行 `node scripts/check-tracked-files.mjs`。GitHub Actions 还扫描当前提交的可达历史；扫描内容不上传为构建产物。GitHub 原生推送保护仅在仓库套餐已经支持时使用，不自动开通付费功能。CI 扫描不能阻止秘密在首次推送时进入 GitHub。
- 不通过聊天或项目日志分享 Token；如需长期授权，仅开放本仓库及必要权限。发现已提交的真实密钥时应先吊销并轮换，不要只删除文件。
- 默认 CI 核验 SQLite 和不依赖外部数据库的测试。SQL Server、MySQL、PostgreSQL 实例覆盖应在明确隔离的测试环境中单独记录，不把跳过项计为已验证。

参考：[GitHub 受保护分支](https://docs.github.com/en/repositories/configuring-branches-and-merges-in-your-repository/managing-protected-branches/about-protected-branches) · [启用 GitHub 密钥扫描](https://docs.github.com/en/code-security/how-tos/secure-your-secrets/detect-secret-leaks/enable-secret-scanning)
