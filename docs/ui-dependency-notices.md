# UI 工程直接依赖与许可证

本清单记录此次评估确定的采用范围。实际安装的每个包（包括传递依赖）及版本、许可证字段，以同一提交的 `package-lock.json` 为准。许可证标识是工程交付记录，不代替企业发布前的法律审查。

| 工具 | 固定版本 | 用途 | 许可与分发 |
|---|---|---|---|
| `lucide-react` | 实际锁定 1.73.0，非新增 | 已有运行时图标，按需静态命名导入 | ISC；仓库也记录 Feather 衍生图标的 MIT 提示。参见 [Lucide 许可](https://lucide.dev/license)。 |
| `@playwright/test`，及其 `playwright` 和 `playwright-core` | 1.65.1 | 新选开发/测试工具；浏览器端到端和截图 | [Apache-2.0](https://github.com/microsoft/playwright/blob/v1.65.1/LICENSE)。分发实际软件时保留许可与适用 NOTICE，浏览器二进制及其许可独立处理；交付源码不含二进制。 |
| `@axe-core/playwright`，依赖 `axe-core` | 包装 4.14.0；测试候选 lock 中核心 4.14.1 | 新选开发/测试工具；对真实网页状态的无障碍扫描 | [MPL-2.0](https://github.com/dequelabs/axe-core/blob/develop/LICENSE)。若分发该软件，保留相应许可和被覆盖文件的适用义务；不复制或改造 axe 文件进业务源码。 |
| `storybook`、`@storybook/react-vite` | 10.6.7 | 新选开发工具；隔离运行的组件目录。独立构建，不部署到 BI 应用 | [MIT](https://github.com/storybookjs/storybook/blob/v10.6.7/LICENSE)，包含软件时保留许可通知；不提交 `storybook-static`。 |
| UI UX Pro Max npm CLI | 隔离评估 2.15.0 | 调研试用，不是项目依赖，也不在交付中分发生成 skills | 上游根仓库 MIT；生成集合中另有许可证差异，不把一个根许可套用到所有生成资产。见 [评估](../UI_TOOLING_EVALUATION.md)。 |

本轮不新增 Tailwind、shadcn CLI、Radix、Motion、Magic UI、Penpot 自托管程序；未把其示例实现复制到项目源码。库的采用与方案参见 [UI 工具评估](../UI_TOOLING_EVALUATION.md)，生产 Vite 资产比对方法参见 [构建体积基线](ui-build-measurement.md)。
