# CustomCharts Next · UI 工程工具选型

核查日期：2026-11-17。源码基线 GitHub `dev` `872eec94b29a86978667404a3d56dbb120980575`。用户给出的 X 帖原文返回 403，本评估依据明确列出的全部 11 个项目及其官方源码、文档、许可与 npm 发布元数据。以下“支持”是官方声明；未实际集成的条目不算测试通过。许可证仅作发布检查依据，并非法律意见。

## 现状与范围

- Web 锁定 React/React DOM 19.3.1、TypeScript 7.0.2、Vite 8.3.8、Lucide React 1.73.0；保留 Fastify 5、Zustand、React Flow、ECharts 6 与现有 SQL/SQLite 路径。CI 用 Node 24.22.1，项目最低 `>=24.10`。
- `web/src/styles/base.css` 有基础 CSS 变量；`workspace-theme.css` 支持浅、深及系统主题并隔离 `.canvas-page`，避免工作区主题覆盖既有看板配色。编辑器、看板、工作台等有各自样式；目前没有 Tailwind 或 Radix。
- `web/src/ui.tsx` 已有 Button、IconButton、Modal、Dropdown、MenuItem、Field、Input、Select、Toggle 等；Modal 有焦点循环、键盘退出、嵌套与全屏容器能力。优先保留成熟实现；先测行为再替换单个组件，不重写原生控件。现有 Table、Card、Sidebar、Tabs、全局搜索分散在产品模块中，适合纳入统一目录。
- `EChart.tsx` 按模块注册图形；保留真实查询、格式、主题、图例、联动与发布语义，不因引入样例替换图表引擎。
- 已有 `npm run ci` 类型/Lint/构建/Node 单元集成/后端 SQLite 启动；仓库内 `npm run test:browser` 是实际 Python Playwright + Chromium，含合成夹具、UI 登录、编辑/发布和截图，但不是 npm 锁定浏览器门禁，GitHub 默认工作流未运行它。现有人工或专项实拍不等同自动视觉回归。
- 浅深对比、键盘、实际跳转、失败状态和业务语义优先；任何新依赖记录直接/传递列表和许可证。对性能只报告实际测量，不把供应商示例 KB 当本项目结果。

## 逐个评估（11/11）

| 项目 | React 19 / TS / Vite 8 | 适用性、冲突 | 依赖、替换、性能 | 许可和决策 |
| --- | --- | --- | --- | --- |
| **1 UI UX Pro Max** | 设计资料/开发 CLI，不参与应用 React 构建 | BI 密度、色彩、可读性和状态规则有用；通用建议里 Phosphor、装饰动效及默认深色不符合本项目，不能直接导入全部规则 | 试用可隔离；CLI 含多个传递包；默认 Codex 初始化还会写 6 个兄弟 skills。规则以自有 CSS/文档实施，不替换组件，不进入生产包 | 根 MIT；公开 CLI 元数据 MIT，历史 npm 包 README 文案不一致，部分捆绑子技能许可文本需另外辨明。仅参考/隔离试验，不带入或再分发上游技能、资产、外部生成服务。见[官方许可](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/LICENSE)、[BI 决策数据](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/src/ui-ux-pro-max/data/ui-reasoning.csv)、[指南](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/src/ui-ux-pro-max/data/ux-guidelines.csv)。 |
| **2 Penpot** | 独立设计协作系统；不是 React 组件 | 可绘制流程、给组件评审提供设计源；不应用来替代现有看板设计器 | 与 Web 无 npm 依赖；自托管新增独立服务、存储、PostgreSQL/Valkey 和维护，无自动的应用包增量。当前不部署 | MPL-2.0，分发修改过的覆盖文件关注文件级义务；字体与外部资产另查。不为本次临时部署。见[官方部署](https://help.penpot.app/technical-guide/getting-started/)、[许可证](https://github.com/penpot/penpot/blob/develop/LICENSE)。 |
| **3 shadcn/ui** | 官方 React 19 和现有 Vite 接入；具体生成件须实际测试 | 参考 API、状态、Sidebar/Command Menu 结构；安装样例含入口 CSS 改动，不能直接套 | CLI 生成源码；运行依赖以选中组件为准。现有 Button/Input/Card/Modal 优先保留，不重复装图表库或全仓替换；逐项测 JS/CSS 增量 | MIT，复制/再分发保留适用通知。[Vite](https://ui.shadcn.com/docs/installation/vite)、[React 19](https://ui.shadcn.com/docs/react-19)、[许可证](https://github.com/shadcn-ui/ui/blob/main/LICENSE.md)。**目前只参考**。 |
| **4 Radix UI** | 官方 Dialog 1.3.1、统一包 1.8.1 peers 含 React 19 | 复杂下拉、Tooltip、Tabs/Popover 可试点；portal、全屏、嵌套对话框、Escape、焦点与渲染层级需回归 | 按需选择单个 primitive；有传递的焦点/滚动管理代码。保留现有公共 API/令牌，不能凭 peer 匹配就替换所有控件 | MIT；新传递依赖另列。见[官方入门](https://www.radix-ui.com/primitives/docs/overview/getting-started)、[精确 peers](https://registry.npmjs.org/@radix-ui/react-dialog/1.3.1)、[许可证](https://github.com/radix-ui/primitives/blob/main/LICENSE)。**仅在测试证明缺口后选一个试点**。 |
| **5 Tailwind CSS** | 构建 CSS，不绑定 React；`@tailwindcss/vite@4.3.5` peers 包含 Vite 8 | Preflight、Cascade Layers 和动态类名可能改变表格、控件、旧画布与主题，当前没有迁移收益证据 | 需要 tailwindcss 和 Vite 插件以及平台构建包。将来只在限定区域评估前缀与无 Preflight，不重写现有 CSS；运行无组件 JS，从产物测 CSS 及构建成本 | MIT，不涵盖 Tailwind Plus 私有模板。[Vite 元数据](https://registry.npmjs.org/@tailwindcss/vite/4.3.5)、[Preflight](https://tailwindcss.com/docs/preflight)、[兼容](https://tailwindcss.com/docs/compatibility)、[许可证](https://github.com/tailwindlabs/tailwindcss/blob/main/LICENSE)。**暂不装**。 |
| **6 Lucide** | 已有 `lucide-react@1.73.0`，带 TS 类型，声明 React 19 | 继续用在导航、模型、数据源、工具栏、按钮和状态；图表缩略图可保持各类型视觉语义 | **不新增/升级依赖**。按名导入，避免把全集放进配置动态映射。名称、描边、尺寸、currentColor、装饰语义统一 | ISC，含 Feather 派生项 MIT 通知保留完整许可。[React 与 tree shaking](https://lucide.dev/guide/react)、[精确包](https://registry.npmjs.org/lucide-react/1.73.0)、[许可证](https://github.com/lucide-icons/lucide/blob/main/LICENSE)。**继续采用**。 |
| **7 Motion** | 官方 React peer 含 19，类型/ESM；Vite 仍需实装验证 | 对复杂过渡有用，底层拖拽/图表已有动画，不能叠加额外帧工作、影响指针或移动大表 | 若 CSS 实在不足才薄接入惰性功能；下拉、弹窗及 loading 先用低成本 CSS，有 reduced-motion。定量增量未测，不照填供应商 KB | MIT。[Peers](https://github.com/motiondivision/motion/blob/main/packages/motion/package.json)、[包体指南](https://motion.dev/docs/react-reduce-bundle-size)、[减动效](https://motion.dev/docs/react-accessibility)、[许可证](https://github.com/motiondivision/motion/blob/main/LICENSE.md)。**暂缓**。 |
| **8 Magic UI** | 组件注册表，站点用 React 19/Next.js，不代表每个复制组件适配当前 Vite | 主要装饰类和动效，不适合财务/BI 值滚动、粒子、背景压图。个别空态参考可独立评估 | 样例常依赖 Tailwind/class helpers/Motion，个别 WebGL/Canvas 另算；不用整体 CSS 或替换 ECharts，不购买 Pro | 开源库 MIT；Magic UI Pro 独立，不从开源结论推断授权。[安装](https://magicui.design/docs/installation)、[许可证](https://github.com/magicuidesign/magicui/blob/main/LICENSE.md)。**暂缓**。 |
| **9 Storybook** | `storybook` 与 `@storybook/react-vite` 候选固定 10.6.7；框架/Builder 声明 Vite 8，React19、TS≥4.9 | 适合真实组件的隔离状态和使用方式；需 router/store 与主题装饰，不用业务生产账号或生产数据 | dev-only，单独生成 storybook-static，不复制进 Web/Fastify 发布目录，不用 Chromatic；实际安装、组件构建和包体门禁另验 | MIT。[官方接入](https://storybook.js.org/docs/get-started/frameworks/react-vite)、[精确框架包](https://registry.npmjs.org/@storybook%2freact-vite/10.6.7)、[Builder](https://registry.npmjs.org/@storybook%2fbuilder-vite/10.6.7)、[许可](https://raw.githubusercontent.com/storybookjs/storybook/v10.6.7/LICENSE)。**分阶段实装**。 |
| **10 axe-core** | 无运行时 React 要求；`@axe-core/playwright@4.14.0` Node≥22.12，传递 `axe-core~4.14.0` | 在真实浏览器检查页面状态，并记录 violation/incomplete；不能代替键盘、读屏、图形语义或人工判断 | 只装官方测试包装，无需重复直装 core 或进 App bundle。先修复可复现问题、记录基线，不凭空全绿，不全局禁规则 | MPL-2.0，保留许可及覆盖文件的相应义务；开发测试不会把独立业务代码改为 MPL。[官方测试](https://playwright.dev/docs/accessibility-testing)、[精确包装](https://registry.npmjs.org/@axe-core%2fplaywright/4.14.0)、[许可](https://github.com/dequelabs/axe-core/blob/develop/LICENSE)。**优先实装**。 |
| **11 Playwright** | Node `@playwright/test@1.65.1` Node≥20，无 React/Vite peer；浏览器版本独立 | 补齐已存在的 Python 真浏览器能力，锁定依赖、记录真实失败、多尺寸截图和页面 error；不重写所有旧用例 | dev-only，匹配 Chromium 下载及 CI 耗时单独测，不带进部署包。合成 SQLite 独立启动；没有付费浏览器服务 | Apache-2.0，按发布内容保留许可证和适用 NOTICE；浏览器二进制另有第三方许可，不打入源码包。[服务生命周期](https://playwright.dev/docs/test-webserver)、[浏览器](https://playwright.dev/docs/browsers)、[精确包](https://registry.npmjs.org/@playwright%2ftest/1.65.1)、[许可](https://raw.githubusercontent.com/microsoft/playwright/v1.65.1/LICENSE)。**优先实装**。 |

## UI UX Pro Max 的实际试用边界

[准确 npm 工件 2.15.0](https://registry.npmjs.org/ui-ux-pro-max-cli/2.15.0)与当前 GitHub main 的 CLI manifest 版本不一致；只读检查了准确发布包，不能把 main 当发布二进制。2.15.0 没有 `--dry-run`；它的默认 Codex 初始化会创建七套项目级 skill，不只是一个文件。默认模板使用内置资源，`--legacy` 版本才能走 release 拉取；`--global` 或 `--force`不用于本项目。查看[官方 init 源码](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/cli/src/commands/init.ts)、[Codex 目标模板](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/blob/main/src/ui-ux-pro-max/templates/platforms/codex.json)、[上游许可澄清](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill/issues/544)。

设计规则以自有文本、CSS token 和真实组件实施，不从第三方复制组件整库、引入外部 AI 服务、使用生产数据或购买费用。若试运行 CLI，只能使用固定版本、受控 npm 前缀和空隔离目录，不写正式仓库、用户 home、工作流或自动发现的项目技能；将实际退出码、生成范围及是否运行记录到 UI 测试报告。

### 实际隔离试用结果

1. 验证官方 npm 工件 2.15.0 的 SHA-512，与发布清单一致。采用受控临时全局前缀、`--ignore-scripts` 和临时 HOME，安装 23 个包。从空目录用最小运行环境执行 `uipro init --ai codex`，退出 0，生成 172 个文件和 7 个技能入口；未写入项目、用户主目录或 Work/Codex 任务。没有降低 TLS 校验。
2. 审阅入口后，用生成包内的 Python 设计检索器在同一隔离区执行 `search.py 'enterprise BI dashboard data dense accessible light dark' --design-system --stack react -f markdown`，退出 0。无持久化参数、外部 AI 服务或业务数据；没有把原始模板/生成技能复制到业务仓库。
3. 采用「数据密集工作区」的紧凑卡片与表格、KPI 层级、浅深主题、键盘焦点和减少动效建议，落地时继续沿用现有语义蓝色与中性背景。舍弃误判的营销首页/大菜单、远程加载西文字体、偏离产品规范的琥珀色主操作和泛化悬停动画。生成结果是设计参考，兼容与无障碍仍靠实际验证。

## 实施决策与验收

1. 基础：保留已有 CSS、主题隔离、原生控件；建立 [设计系统](UI_DESIGN_SYSTEM.md) 和组件目录，先实施 Semantic token、Lucide、焦点、密度及低动效规则的切片，不改报表导出和持久化。
2. 质量：保留旧 Python 浏览器回归，优先新增锁定的 Node Playwright 与 axe。用实际合成环境测试登录→看板→图表创建和指标→保存重开、同页筛选/联动、授权跨看板参数与拒绝；检测页面错误、按实际状态截图，分别记录 1440/1366/375 与浅深色。基线记录和截图不算全站视觉通过。
3. 组件中心：Storybook 独立构建，复用产品组件和主题；逐渐覆盖导航、布局、表、过滤、按钮、弹窗、图表、卡片，包含 loading/empty/error/disabled/键盘状态。使用明确合成 props，另用真实 Fastify/SQLite验证业务。
4. 发布：锁定依赖并比较实际装包、构建成本与 Vite 生产 CSS/JS，报告第三方许可；只在实际启动、浏览器、截图及 GitHub 门禁通过后推进 dev。main/生产不改。最终干净 ZIP 验收须记录版本，并用原版 B 的合成已发布/未发布数据副本验证兼容和回滚。
