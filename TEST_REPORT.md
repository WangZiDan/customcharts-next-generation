# B · Next 测试验收

## 2026-11-19 · 指标内部字段失效恢复（P1-03，本地候选）

与下方 CH-09 在同一工作区及其 Linux 副本上验证。

| 门禁 | 实际结果 |
| --- | --- |
| 类型检查 / Lint | 三个 tsconfig、`eslint . --max-warnings=0` 通过 |
| `npm test` | 510 项：477 通过、0 失败、33 跳过；新增 `measure-field-health.test.ts` 4 项，服务端提示用例先红后绿，且断言失效时不触达数据库 |
| 构建与运行检查 | `npm run build`、`verify:runtime` 通过 |
| 浏览器实测 | 内置浏览器、合成夹具（临时库中人为制造失效字段）：1440 弹窗阻止保存→替换→图表恢复；1366 字段井标记、确认框列出指标（已取消）；375 阅读者提示。截图保存在本地。 |
| `test:ui` / 视觉基线 | 未执行；未修改视觉基线 |

## 2026-11-19 · 箱线图手机单列阅读（CH-09，本地候选）

基于 `ed2453d` 工作区的改动验证。在 Linux 本地副本（`npm ci` 安装 Linux 依赖）执行；仓库所在 Windows `node_modules` 无法在 Linux 运行原生构建依赖，不作为结果。

| 门禁 | 实际结果 |
| --- | --- |
| 类型检查 | server / web / storybook 三个 tsconfig 通过 |
| Lint | `eslint . --max-warnings=0` 通过 |
| `npm test` | 506 项：473 通过、0 失败、33 跳过（外库默认门禁）；含新增箱线图单列用例，先红后绿 |
| 构建与运行检查 | `npm run build`、`verify:runtime` 通过 |
| 浏览器实测 | Claude 桌面 App 内置浏览器、`--boxplot` 合成夹具：375 单列开启、分组 B 联动 11→3、无分组页、1440/1366 原画布不变；无控制台错误、无横向溢出。截图保存在本地。 |
| `test:ui` / 视觉基线 | 未执行：本机未安装 Playwright 浏览器；未修改视觉基线 |

## 2026-11-19 · 本页受理字段确认与焦点归还

本节对应精确候选 `885dbdc4b6fde99c27be410660741f5fa9ccab62`；官方集成前像为 `76f534afbe7db4957db51a4a7b9ffeff3edb55a4`。六个产品/测试文件之外，不引入临时验收工作流、其他候选或夹具凭据。尚不能凭专项通过声称全量浏览器已通过。

| 门禁 | 实际结果 |
| --- | --- |
| 原生 CI | 443 项通过；类型检查、构建及原生运行检查通过 |
| 高危依赖审计 | high 审计通过；不等于所有安全门禁通过 |
| 专项 Chromium | [运行44437993524](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44437993524)，[作业135271565252](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44437993524/job/135271565252)：12 项通过，其中受理字段3、相邻来源字段3、复制引用6 |
| 真实旧版基线 | 同一作业，3 项通过；基线为 `62b0f2b4ace6318496cf60875827ec58363ba389`，只复制测试文件，不修改旧版产品代码 |
| 完整浏览器回归 | 待验收。[候选全量运行](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44437993352/job/135271564980) 在 35 分钟作业上限被取消：日志列出 184 项通过、4 项按既有条件跳过，未报断言失败；剩余 4 项及像素基线未执行完。[下一次重跑](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44443450133)未分配运行器，实际执行 0 项。后续改在已授权环境验证，不使用托管 Actions。 |
| 历史敏感信息扫描 | 仍为红色；没有宣称历史扫描、整个仓库安全或生产准入通过；本轮未修改该门禁 |

专项在1440、1366、375三个宽度执行真实 Chromium。真实键盘路径使用聚焦后的原生 ArrowDown，再以 Escape 关闭并断言焦点返回；另保留此前触发失败的未聚焦 selectOption 路径。旧候选的失败来自选择事件没有聚焦触发控件，不能据此断言真实键盘路径曾失败；本次增强明确触发控件归属，没有删除或放宽焦点断言。

验证范围包括同类型替换、移除、取消零保存、确认单次保存、撤销、首次绑定直接应用、重新加载后的持久化，以及来源报表、已发布快照、模型和权限保持不变。原生真实 Fastify/临时 SQLite 用例另验证：入参1在原 department_id 受理下返回670，草稿修改不影响发布数据，重新发布改为 customer_id 后新上下文返回6；旧上下文409，拒绝字段/页面/查看权限仍403。这些均为隔离合成夹具，不是真实客户数据。

真实制品ID：`14489757176`，已核实来源与真实性。[原始截图、测量与校验记录](docs/screenshots/2026-11-19/next/receiver-parameter-review/README.md)；制品及逐文件摘要以该目录记录为准，不填写未经核实的摘要。没有将本地受环境限制的浏览器启动尝试列为通过，未声称生产、真机、全部数据库兼容性或整体企业BI交付已完成。

- 干净源码 ZIP 解压后 `npm ci` 安装成功；Node 24.22.1、npm 11.9.0、Linux x86_64。生产构建包含服务端和 Web 类型检查；临时目录独立启动及就绪成功。
- `npm test`：247 项，**214 通过、0 失败、33 跳过**。跳过项为专用外库的默认集成门禁；独立 PG/MySQL 实例测试另行通过，SQL Server 实库待验。
- 真实 Chromium：登录及发布目录、工作台、图表/看板、模型导航、连接探测及浏览 sales_orders.order_date。插入从真实授权查询得到的销售卡片，自动保存；键盘移动 X=24→40，刷新仍为 40。两版同一制造发布页 9 个对象均就绪，无并发错误。实际验证事业部选择、重置，部门账号看不到财务页且销售仅按部门取数。
- A 还验证了 A 模型关系选择与停启、目录搜索。B 还验证了数据图谱深链、创建订单去重指标、读者数值筛选实际回算、本地页书签、继承授权详情。实际下钻/发布快照/越权与数据结果由同一制造 fixture/API 以及引擎自动化覆盖。
- 两版深色已实际切换；窄屏 Chromium 393 CSS px 检查，页面根无横向溢出，菜单可操作。未声称手机真机、所有交互浏览器自动化、多人生产负载或本机 LLM 测试。
- 截图是与测试数据库链接的实际页面。浏览器修复回归：SQLite 过载红错改为队列后全部就绪，B 读者条件触发取数后销售额与内置切片器相同。

## 2026-11-18 · 复制页面与组件时保持本地按钮引用

- 精确候选 `62b0f2b4ace6318496cf60875827ec58363ba389` 的[真实 Chromium 专项](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44396154204/job/135126448782)通过 **9 项**：新增两类按钮 × 1440×900、1366×768、375×812 共 6 项，另含切片器绑定提醒 3 项。真实旧基线另有 **6 项**复现未重映射引用。使用隔离 Fastify、SQLite 和临时合成账号；[三尺寸原图与逐项测量](docs/screenshots/2026-11-18/next/copied-button-references/README.md)，来源为[同次证据包 14471956106](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44396154204/artifacts/14471956106)。
- 页面复制、组合复制、选择复制、跨页完整配对均核对新按钮引用新副本；同页只复制按钮仍保留有效原来源。跨页仅带按钮、目的页已有同 ID 对象时明确拒绝，保存 **0 次**，返回原页后剪贴板仍可使用。完整配对跨页粘贴保存 **1 次**，单次撤销还原；原页面、碰撞对象、跨看板受理目标、发布与权限策略不变。保存／撤销／重做和刷新后的真实就绪状态均已检查，没有执行按钮动作或下载。
- [同一候选的 lint、服务端和 Web 类型检查、构建与原生集成](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44396154208/job/135126450497)：**436/436**，0 失败、0 跳过。包含 10 项本次原生回归：整批不完整粘贴拒绝、歧义／错误类型引用、跨看板剪贴板隔离、右键定位与锁定布局的一步撤销，以及真实 Fastify 路由和磁盘 SQLite 保存／回读。只读账号草稿 GET／PUT 均为 403；未授权远端动作仍从发布读者响应中移除，原始发布记录和 ACL 字节不变。
- [完整浏览器回归 44396154223 / 135126450567](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44396154223/job/135126450567)：Chromium 全量 UI **185 通过、4 按既有环境条件跳过、0 失败**；组件目录浏览器测试 **4 通过**，桌面／移动像素基线 **2 通过**。仅失败时上传差异图的步骤按预期跳过。
- [同一候选的原范围高危依赖审计](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44396154208/job/135126451157)通过；[仓库全历史安全检查](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44396154219/job/135126450448)仍因已知历史校验摘要命中失败。未新增扫描豁免，不将专项、构建和依赖审计通过描述为全部门禁通过。

## 2026-11-18 · 更换切片器字段前提示跨看板参数影响

- [同一候选 541589e 实际 Chromium 专项](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44380541457/job/135071222710)通过 9 项（新增 3 项、相邻删除流程 6 项），真实旧版基线 af8753d 3 项复现原无提醒写入；1440×900、1366×900、375×812（该行是新切片器用例，旧删除用例仍按各自尺寸）。[原图、测量与来源](docs/screenshots/2026-11-18/next/slicer-binding-dependencies/README.md)。
- 真实 Chromium 验证 Escape 焦点返回和 0 写入、确认和单步撤销分别仅 1 写入；CustomerId → DepartmentId（同类型）与换到客户名称均提示原／新字段。撤销后重开保持原绑定；不执行按钮或发布。真实 Fastify/SQLite 参数校验验证同一切片器出现空字段、非原始粒度或接收端不匹配的数值→文本时拒绝；保留后端权限、访问策略与已发布快照。合成数据，无真实客户数据。
- [同一候选的 lint、服务端与 Web 类型检查、生产构建及真实 HTTP/SQLite](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44380541557/job/135071223916)426/426 通过，0 失败，0 跳过。
- [首次完整浏览器回归](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44380541367/job/135071222982)：178 通过、4 预定跳过；375px 状态卡在清理阶段有两条 404 控制台错误（1 失败）。[状态卡诊断](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44388479657/job/135099393753)零重试 10/10，未复现。只增诊断日志与独立工作流、未修改应用或原断言的[同运行时代码完整复验](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44388479425/job/135099394277)179 通过、4 预定跳过，目录 4 项与像素基线 2 项通过。未确认原故障根因；诊断文件不纳入本提交。
- 执行记录：本项由 Dot 和其原生协作完成，隔离的真实 Chromium 由 GitHub Actions 运行。未另启 Codex/Work 会话或购买额外 Credits。
- 高危依赖审计沿用原范围；历史扫描原样失败。[另行的私有脱敏分类复核](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44380541457/job/135071221964)仅报告两个已知的生成物摘要、零未分类条目，保留原退出状态。无门禁放宽、dev 推送或生产部署。

## 2026-11-18 · 删除组件前检查会失效的同页按钮

- [准确候选 af8753d 的真实 Chromium 专项](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44372371141/job/135042317820)：候选 12 项通过（新增两种依赖 × 1440/1366/375，另含前一任务 6 项），旧版 27b07d2 的 6 项均通过旧行为复现。1440 检查右键菜单、1366 工具栏、375 键盘；同时实际按 Backspace、Escape。先前两次执行先后因不同页面同名图层和重载时误关桌面默认展开图层失效；只修测试的当前页定位和挂载等待，没有去掉断言或改动产品行为。[未经修改的原图、测量和来源](docs/screenshots/2026-11-18/next/delete-button-dependencies/README.md)。
- 实际 Fastify/SQLite 验证取消两次不写、确认一次写入、单次撤销、重做及重载后的真实就绪状态；无关组件或与所有依赖按钮一起删除不打断操作。现有发布及 ACL 不变，读者草稿写入 403。隔离合成数据，无权限或后端逻辑修改。
- [同一候选的类型检查、lint、生产构建、HTTP/SQLite](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44372371128/job/135042319158)：421/421 通过，0 失败、0 跳过。
- [完整托管浏览器回归](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44372371004/job/135042499921)：同一候选 176 项真实 Chromium 检查通过，4 项预定跳过；组件目录 4 项、桌面及手机像素检查 2 项通过。
- [未改变范围的高危依赖审计](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44372371128/job/135042319370)本次通过：[GitHub 公告](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)已撤回，不是本项目更新了 picomatch，也不宣称 CVE 已撤销。[全历史扫描](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44372371063/job/135042317488)仍失败；使用同版本扫描器单独复现旧构建校验文件中的两项命中，未新增豁免或改写历史，未合并 dev 或部署。

## 2026-11-18 · 切换组件类型前提示依赖它的同页按钮

- [实际 Chromium 聚焦执行](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44361438563/job/135003604007)：候选 `27b07d2` 9 项通过（1 个上一任务场景和 2 个按钮场景分别在三个尺寸验证），基线 `9e82625` 6 项通过，验证旧版静默改变。宽度分别为 1440、1366、375 px。[原图、测量与来源](docs/screenshots/2026-11-18/next/chart-button-dependencies/README.md)。
- 实际 Fastify + SQLite：跨看板参数按钮的同页切片器，以及 Excel 按钮的同页明细表，两类无字段损失的转换也显示具体按钮。取消为 0 写入，确认 1 写入，撤销还原「配置已齐」。保存的按钮动作保持原样，现有发布记录、访问规则均保持原样；未执行跳转、导出或发布，无关组件转换仍然不弹窗。
- [同一候选的验证任务](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44361438591/job/135003604890)：真实 HTTP／SQLite、lint、类型检查、生产构建与 415/415 项测试通过，0 失败。
- [完整托管 UI](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44361438467/job/135003604816)在同一候选通过：真实 Chromium 170 项通过、4 项预定跳过；独立组件目录 4 项、桌面／手机像素检查 2 项通过。
- 正式 AI 提交 78b1ec1 的[完整浏览器回归](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44368270761/job/135027790324)另通过 170 项（4 项预定跳过）、4 项目录检查和 2 项像素检查。
- [高危依赖审计的这次执行](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44361438591/job/135003604257)原样运行并返回 0；锁文件未改，[公开公告](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)仍列在用版本且无已发布修补版，不据此标注已修复。[Git 历史扫描](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44361438476/job/135003603973)仍命中原有两条。未修改门禁、未合并 dev 或发布生产。

## 2026-11-18 · 转换图表类型：损失说明、取消和可逆保存

- [真实 Chromium 聚焦验收](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44353893969/job/134976651747)：候选 `9e82625` 3/3（1 分钟），原版 `7750e8d` 3/3（29.1 秒）。后者复现静默丢失，不代表原版已有确认。已检查 1440×900、1366×768、375×812 三个视口的 21 张原图；[入库 12 张原始图、测量和来源](docs/screenshots/2026-11-18/next/chart-conversion-guard/README.md)。
- 真实 SQLite：1,200 条订单，11 个月计划 1,135,400、完成 1,011,134。原柱图返回按完成量排序的前 5 个月、每月双指标；确认转换后返回 11 个月的计划，撤销恢复原字段 ID 与五行双指标，重做／刷新恢复 11 行。取消与 Esc 的草稿写入为 0；单次确认只增加一个修改，既有发布和权限记录不变。三个视口的恢复画布彩色图形测量与对应初次状态差异均为 0。
- [上一轮失败的聚焦检查](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44348623370/job/134957786577)把最后一次网络响应当成撤销后的图表，未考虑编辑器会复用 60 秒内的相同查询。修正只改测试：按查询内容匹配编辑器响应，再用当前保存的草稿独立查询，与 SQLite 逐项对比，同时检查画布。本地 Chromium 因环境套接字限制无法启动，所有上述浏览器原图和结论来自托管执行。
- [同一候选的构建及集成](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44353893993/job/134976653742)：lint、服务端和 Web 类型检查、生产构建、410/410 测试及原生 HTTP/SQLite/静态资源检查通过。此数包含已衔接的按钮工作；不混为浏览器用例数。
- 完整托管 UI：[就绪候选 9e82625](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44353894353/job/134976656641) 成功：真实 Chromium 164 项通过、4 项预定跳过；独立组件目录 4 项通过，桌面／手机像素基线 2 项通过。
- [依赖审计](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44353893993/job/134976654200)仍报 13 个 high 条目，涉及 [picomatch 公告](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)；[全历史扫描](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44353894118/job/134976652431)在 87 次提交中仍报两条记录。未改锁文件或历史；不据此宣布可晋升 dev 或部署生产。

## 2026-11-18 · 按钮动作配置、目标恢复与手机键盘焦点

- 精确候选 `7750e8dd42c067dd9a99620919dcc85a2dfd8e66` 的[类型、Lint、构建、后端启动及集成作业](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44343881522/job/134940922387)通过：94 个本地测试文件、403 项通过；不含专用外部数据库门禁。
- [独立托管 Chromium 专项](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44343881452/job/134940920177)：基线 `fb0295e` 3/3（30.3 秒），只复核旧版将「旧目标不可选」显示为空选择。候选 15/15（3.1 分钟）：1440 × 900、1366 × 768、375 × 812 各有 3 个新增、2 个既有用例。新用例验证旧值和真空值、保存重开、模拟 503 后重试、真实只读账号 403 后恢复，及导航／Excel／同页筛选的实际保存值。只读和重试未改 SQLite 草稿、发布或策略；主动改选不改发布快照或授权。既有用例另行在合成夹具内发布并核对：带参数 20 笔，普通链接 1,968 笔，同看板筛选 991 笔。
- 在[首次托管实测](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44340305806/job/134928122681)中，原用例误认无目标的跳转能通过权限过滤保留按钮文字；375 px 的受理说明也未完全显示。最终用例在选中有效页面之后从表单编辑文字和图标，按完整草稿和重开值断言；手机保留 100% 可见要求，并加验从来源按 Tab 后无需额外滚动，说明距面板底部至少 4 px。未放宽原有权限和可见性断言。
- [12 张原始 PNG、45 组浏览器测量与完整来源](docs/screenshots/2026-11-18/next/button-action-readiness/README.md)：三种视口的旧版均无法在目标控件中区分已存旧值与空值；新版有不同提示和选中项。每组测量均通过控件五点命中，页面与属性面板的横向溢出均为 0 px。
- [完整托管 UI 回归尝试](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44343881610/job/134941122083)：在更新同一临时验证分支后，由 `cancel-in-progress` 取消。日志有 158 项 Chromium 成功、4 项预定跳过，无失败行；最后 3 项未完成，像素对比未运行。组件目录 4 项通过。不得计作整套通过；正式 AI 提交会重新触发精确回归，`dev` 暂不合并。
- 后续[正式按钮提交 f1c7478 的完整 UI 重跑](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44351734501/job/134968914780) 成功：真实 Chromium 161 项通过、4 项预定跳过，组件目录 4 项、桌面／手机像素基线 2 项通过。
- 同一候选的[依赖审计](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44343881522/job/134940922273)仍报告 13 个 high 条目，关联 `picomatch` 公告 `GHSA-fc5q-39xc-vjpf`；[完整历史扫描](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44343881527/job/134940920786)仍报告 2 个命中。未禁用门禁，不据此推进 dev 或生产。

## 2026-11-18 · 模型小地图遮挡与响应式开关

- 本地自动化 398 项通过，真实 HTTP 服务和 SQLite 核对通过。本机沙箱拒绝 Chromium 启动；浏览器证据来自[托管专项作业](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44331688193/job/134897475875)，不是本机运行或手机真机证书。
- 同一专项脚本在独立构建的基线跑了 3 项（28.8 秒）、在候选跑了 6 项（56.3 秒），全部通过。候选在 1440、1366、375 px 各测 16 表模型交互及 6 表边界。375 px 定位到订单表时，原小地图遮挡五个字段中心，占画布 30.87%；新版默认不覆盖画布，六行字段共 30 个命中点全部可用。展开后的可选小地图为 128 × 96。桌面默认保留 200 × 150。
- 已核对键盘焦点、收展前后视角与选表、真实拖动与滚轮、断点之间独立的开关状态、重载恢复默认及零持久化写入；三尺寸均无页面横向溢出。[20 张仓库原图、完整证据包与几何测量](docs/screenshots/2026-11-18/next/model-minimap/README.md)。
- 精确候选 `408bcc4` 的[类型、Lint、构建与集成作业](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44331688294/job/134897477569)通过。[整套托管 UI 质量作业](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44331688444/job/134897477401)通过：152 项 Chromium 用例通过、4 项按用途跳过；另有 4 项组件目录用例及 2 项桌面／手机像素对比通过。[依赖审计](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44331688294/job/134897477076)报告与 `picomatch` 公告 `GHSA-fc5q-39xc-vjpf` 关联的 13 个高危条目；[完整历史密钥扫描](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44331688291/job/134897477011)未通过。专项验收不能替代这些门禁，不据此推进 dev。

## 2026-11-18 · P1 柱形图／条形图键盘联动

- 执行记录：Codex 云任务未完成环境启动，没有工作树或代码输出。Dot 在现有云工作区接手产品和引擎改动，Dot 子任务负责浏览器用例与证据复核。实际浏览器由私有仓库的 GitHub Actions 执行。未委派额外 Work 任务。

- 本地 398 项自动化、18 项定向（计入全量）、ESLint、前后端类型、生产构建和 Fastify／SQLite 就绪通过。浏览器启动在本机沙箱被拒，不计为实测通过。
- [GitHub 隔离 Chromium 实测](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44323742110)：真实 SQLite 合成看板，基线与候选各 3/3，分别覆盖 1440、1366、375 px。旧候选真实浏览器复现空串选中时 991 行而非 6 行；修复后再次暴露 375 px 的 ECharts 指针事件读取旧数据问题，最终两项均通过且控制台断言未放宽。候选的产品及测试文件与最终 AI 提交一致，临时证据工作流不进入正式分支。截图及数据详见[实拍记录](docs/screenshots/2026-11-18/next/cartesian-keyboard-linkage/README.md)。
- [同一候选完整 GitHub UI 质量回归](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44323742257)：146 项 Chromium 通过、4 项按配置跳过（其中 3 个本次浏览器用例已计入 146），Storybook 4 项、正式桌面与手机视觉基线 2 项均通过。非本机浏览器或外库证书。
- 文本谓词参数化验证：空字符串与 NULL 分开统计，分别为 6 与 74 笔，字面文本「（空白）」为 10 笔；清除后仍是权限限定的 991 笔。60 类仍显示选择入口，61 类仅保留原有缩放交互。MySQL、PostgreSQL 和 SQL Server 的真实实例没有为本变更重跑。 下一轮实库验收按现用排序规则分别核对 NULL、空字符串、单个空格和普通文本的原生 IN／NOT IN，不将 SQLite 的比较语义外推。
- 锁文件未改。完整审计退出 1，当前报告 15 项 high、0 critical，均关联同一 picomatch 通告；未禁用安全门禁。Gitleaks 8.30.1 当前变更新增为 0，完整历史仍命中两项旧构建哈希。

## 2026-11-18 · 从模型搜索用键盘定位表和关联（本地）

- 真实 Chromium 在 1440 × 900、1366 × 768、375 × 812 各启动两次原版。六次按键后焦点都留在搜索框，均在预期的首项焦点断言处失败。新版专项启动十个独立应用，10 通过、0 失败。手机专用用例在两个桌面尺寸跳过。已逐张复核并校验 25 张原始 PNG，375 px 的输入框、结果及关闭后返回的搜索框均通过焦点、视口边界及五点遮挡命中检查。[三尺寸原版、新版和焦点实拍](docs/screenshots/2026-11-18/next/model-keyboard-find/README.md) · [逐图来源和尺寸](docs/screenshots/2026-11-18/next/model-keyboard-find/manifest.json)
- 九个导航用例覆盖了按键、搜索词为空、有匹配、无匹配、端点缺失、鼠标、中文输入法组合态和原有 Tab 顺序。等待超过 700 ms 自动保存防抖后均无写请求，完整 SQLite 报表行和授权策略保留原值。画布定位到销售订单的存储坐标 (930, 840)，查看了订单 customer_id 到客户 id 的多对一关联。独立的事业部读者通过原发布查询取得 991 笔订单，与只读 SQLite 去重计数相等。
- 手机单独使用一个合成报表。筛选「未启用」，打开关联再用原开关启用，确认配置仍显示且原触发按钮已脱离 DOM。关闭后焦点回到可见搜索框，搜索词保留。一次 PUT 只改了所选关联的 active 标记，草稿版本递增一，核对了其他模型字段、文档、授权及发布快照原文、版本和时间。[375 px 关闭后的焦点](docs/screenshots/2026-11-18/next/model-keyboard-find/relationship-return-375.png)
- 复用锁文件对应的已安装依赖。`npm run ci` 通过 ESLint、双工作区类型检查、生产构建、92 个文件的 393/393 项本地测试，以及一次真实 Fastify/SQLite、构建资源和 API 就绪检查。`npm test` 共 426 项，393 通过、33 项专用外库按配置跳过、0 失败。本次没有连接专用 PostgreSQL、MySQL 或 SQL Server 实例。
- 完整 Playwright Chromium 共 147 项，143 通过、4 跳过、0 失败、0 不稳定，单 worker 用时 19.8 分钟。1440、1366、375 px 分别通过 48、47、48 项。两次跳过手机专用焦点回归，另两次在窄屏跳过原有桌面编辑冒烟。按运行附件和独立应用夹具核对，共启动 142 个本机应用，含两次进入测试后按尺寸跳过的冒烟。此前出现 409 的指标恢复用例在三个尺寸均通过。
- Python 原有模型关联回归三个尺寸全部通过。常规 Chromium 7/7、组件库 6/6 通过。Storybook 类型检查通过，依赖检查 2/2、静态构建、静态服务 1/1、Chromium 4/4 通过。两个本地像素区域与精确父树逐像素相同（桌面导航 204 × 900、手机筛选 375 × 222）。本地使用 Debian 系统 Chromium 的隔离浏览器会话和随机测试凭据。未实测托管 Ubuntu、其他浏览器、手机真机或实体中文输入法。
- 完整 npm 审计在基线、候选，以及用 `npm ci --ignore-scripts` 全新安装 450 个包的独立审计目录均退出 1。基线与候选的锁文件、依赖路径及通告一致，`picomatch` 的同一通告涉及 13 个高危条目、0 个严重条目。随机凭据生成、散列与轮换的三项回归通过。[依赖通告](https://github.com/advisories/GHSA-fc5q-39xc-vjpf)
- Gitleaks 8.30.1 全历史扫描在基线和候选均退出 1，命中旧提交 `4ee476aa` 的第 24、25 行，已按实际 API 和认证构建文件复算为 SHA-256。暂存区和本次提交范围均为 0 项，1,099 个跟踪文件符合仓库策略。完整依赖审计与全历史密钥扫描两个安全门禁仍受上述既有发现阻塞。[原始测量位置](docs/screenshots/2026-11-18/next/status-card/measurements.json)
- 增加手机独立写入用例前，先行的完整套件在旧的 1440 px 指标恢复用例记录了四次 HTTP 409 控制台错误。停止该轮以重新执行扩展套件时，30 项通过、1 项失败、1 项中断、112 项未执行。重新运行时保留了原来的控制台错误断言。
- 初次专项中，端点断言多取了基数控件，导致三个尺寸各一例失败。缩小到字段列名后复跑通过。命令沙箱的进程套接字限制使两例像素测试在打开 Chromium 之前失败，Storybook 也无法枚举网卡。改用仓库支持的桌面终端。初次桌面启动缺少 npm 路径，临时启动脚本也有一次语法错误，两处都已修正。视觉守卫拒绝了两个缺少显式生成模式的基线任务。按仓库模式在独立父树生成本机参照后，用候选原有只比对模式完成验收。

## 2026-11-18 · 设计器草稿保存重试（本地）

- 在 1440 × 900、1366 × 768、375 × 812 的真实 Chromium 上，基线三次均复现了临时提示消失后没有重试入口。新版专项 15/15 通过。键盘可从报表名 Tab 到「重试保存」，按 Enter 或空格后焦点转到「保存中…」，确认后读作「已保存」。检查了焦点、Chromium 无障碍树以及 `aria-live` 和 `aria-atomic`。逐张查看并校验了 18 张原始 PNG。[前后对照与交互实拍](docs/screenshots/2026-11-18/next/draft-save-recovery/README.md) · [逐图 SHA-256](docs/screenshots/2026-11-18/next/draft-save-recovery/SHA256SUMS)
- 每例使用随机密码、合成制造数据和独立 SQLite。普通改名经原有 700 ms 防抖保存到版本 3。只拦截该报表的一次 PUT 并返回 503 后，作者用一次重试把卡片从 x = 440 移到 456，版本升至 4。撤销前新开设计器，卡片仍显示 3,000，只读 SQL 核对了完整名称、模型、文档与版本。原页撤销及重做得到版本 5 及 6。保存中继续编辑仅新增一笔写入。无法解析的模拟成功响应也保留重试入口。
- 两种 409 都由真实服务返回。一种由独立登录的第二位编辑先保存引发。另一种先通过 `route.fetch()` 核对首位作者的 PUT 已返回 200、版本 4，再中断浏览器接收响应。原页按版本 3 重试得到 409。两种情况下，本页保留修改与撤销，服务器上已写入的版本 4 和内容均保持一致。所有专项均逐字节核对 32,145 字节发布快照，并核对发布版本与时间。[SQLite 读数与发布快照 SHA-256](docs/screenshots/2026-11-18/next/draft-save-recovery/README.md)
- 使用锁文件安装的 450 个依赖。`npm run ci` 的 ESLint、前后端类型检查、生产构建、92 个文件的 393/393 项本地测试，以及真实后端、SQLite 和构建资源检查均通过。`npm test` 共 426 项，393 通过、33 项专用外库测试按配置跳过，0 失败。本地范围未包含 SQL Server、MySQL 或 PostgreSQL 专用实例。
- 完整 Playwright Chromium 共 135 项，133 通过、2 项按配置跳过、0 失败、0 不稳定，包括上述 15 项。1440 px 通过 45 项，1366 和 375 px 各通过 44 项、各跳过 1 项桌面专用编辑冒烟。早期并行试跑时，既有按钮参数用例切换账号后记录两条 401 控制台错误。最终采用项目原配置单 worker，三个尺寸均通过该项，保留原有控制台断言。
- Python Chromium 常规 7/7、组件库 6/6 通过。Storybook 类型检查、依赖检查 2/2、静态构建、静态服务 1/1、Chromium 交互 4/4 通过。同一 Debian Chromium 和精确基线的桌面导航、手机筛选两项像素比较均通过，两个区域均为 0 个不同像素。命令沙箱限制 Chromium 的进程套接字，本地浏览器测试在桌面终端运行。托管 Ubuntu、其他浏览器及手机真机不在本次执行范围内。
- 安全门禁仍有两项阻塞。包含开发依赖的完整 npm 审计在基线和候选均退出 1，同一 `picomatch` 通告涉及 13 个高危条目、0 个严重条目，锁文件逐字节相同。Gitleaks 8.30.1 全历史扫描在两者均退出 1，命中旧提交 `4ee476aa` 的两项构建资源 SHA-256，均已对实际构建文件复算。新增提交范围与完整暂存区各为 0 项，1,070 个跟踪文件符合策略。合成凭据的生成、散列和轮换专项 3/3 通过。[依赖通告](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) · [历史匹配位置](docs/screenshots/2026-11-18/next/status-card/measurements.json)

## 2026-11-18 · 插入后在画布中定位（本地）

- 在 1440、1366、375 px 的真实 Chromium 上，基线的 3 个用例均复现了新卡片已选中、画布仍停在远处的问题。修复后的专项 15/15 通过。普通点击、个人样式键盘插入、筛选器展开、双轴和单轴滚动、适应窗口、超大组件、最右侧空位及显式拖放均有实测。375 px 下保留绑定字段的焦点，按「构建」收起检查器即可看到完整卡片。[14 张实拍、测量及校验和](docs/screenshots/2026-11-18/next/insertion-reveal/README.md)
- 插入、一次撤销、重做与重开均核对草稿。显式绑定销售订单 ID 后显示 3,000，与独立只读 SQL 相等。已发布快照原文、版本和时间均保持一致。
- 复用已安装的锁定依赖。`npm run ci` 的 ESLint、双工作区类型检查、生产构建、92 个文件的 393/393 项本地测试，以及真实 HTTP / SQLite 就绪和静态资源检查均通过。`npm test` 总计 426 项，393 通过、33 项外库用例按配置跳过。未连接 SQL Server、MySQL 或 PostgreSQL 专用实例。
- 完整 Playwright Chromium 共 120 项，118 通过、2 项按配置跳过，0 失败、0 不稳定。1440 px 通过 40 项，1366 和 375 px 各通过 39 项、各跳过 1 项仅限桌面的旧版编辑冒烟。15 项插入定位专项已计入总数。
- Python Chromium 常规 7/7、组件库 6/6 通过。Storybook 的类型检查、依赖检查 2/2、静态构建、静态服务测试 1/1、Chromium 交互 4/4 均通过。桌面导航和手机筛选两项本地像素比对通过，差异均为零。基线为本次精确父树、同一 Debian Chromium 环境。托管 Ubuntu 24.04、其他浏览器及手机真机未在本地运行。命令沙箱限制 Chromium 的本机进程套接字，浏览器用例按仓库说明在云桌面终端实际执行。
- 完整 npm 高危依赖审计退出 1。基线与候选的锁文件相同，均报告 `picomatch` 通告涉及的 13 个高危依赖条目、0 个严重条目。Gitleaks 8.30.1 的全历史检查退出 1，旧提交 `4ee476aa` 的状态卡测量文件有两项命中，逐项重算均为 API 和认证构建资源的 SHA-256。本次增量扫描为 0 项，跟踪文件策略通过。安全门禁仍未通过。[依赖通告](https://github.com/advisories/GHSA-fc5q-39xc-vjpf) · [原始测量文件](docs/screenshots/2026-11-18/next/status-card/measurements.json)

## 2026-11-18 · P2 组件库个人样式（本地）

- 真实 Chromium 三个视口复现原版的两步撤销，新版能一次撤销整个带样式的组件。两个编辑账号在同一浏览器切换后各见自己的模板。同一文档保存和删除模板会即时更新已有组件库。经显式字段绑定，重开的绿色 60 px 卡片显示 3,000，与只读 SQLite 的独立订单计数相同。发布快照、版本和时间逐项相等。[用例、实拍与门禁](docs/screenshots/2026-11-18/next/template-insertion/README.md)
- 基线 Chromium 3/3、新版专项 9/9、本地 CI 393/393、Python 常规与组件库回归 7/7 和 6/6 通过。完整 Playwright 套件 103 项通过、2 项按配置跳过、0 项失败，已包含新版专项。组件目录浏览器回归 4/4 通过，两项本地视觉回归与固定基线逐像素相同。依赖审计有 13 个既有高危条目、0 个严重条目。Gitleaks 的两项旧命中均为已验证的构建资源哈希。

## 2026-11-18 · P2 智能分析结果复核（本地）

- 对制造业合成 SQLite 的 11 个月净销售额独立分组，设计器显示的首末值、变化、范围、均值与 3 条候选证据均匹配。普通读者分析返回 403，受限设计者显式插入后可预览 11 行并撤销，整个发布快照与测试前逐项相同。[数据、权限与截图](docs/screenshots/2026-11-18/next/smart-analysis-results/README.md)
- Chromium 专项 12/12，常规浏览器回归 7/7。ESLint、前后端类型检查、生产构建、391 项本地测试和运行时就绪检查通过。
- 包含开发依赖的完整高危审计退出 1。锁文件在基线和本地候选均报告 13 个与 `picomatch` 相关的高危条目，发布门禁仍阻塞。
- 跟踪文件策略通过。Gitleaks 全历史扫描退出 1，命中旧测量文件中的两项构建资源 SHA-256。基线有相同命中，本次增量为 0 项。

## 三分支迁移 · 第一批

- CI 基线提交 `6adbec4` 的 [PR #1](https://github.com/WangZiDan/customcharts-next-generation/pull/1) 已通过 Verify source 和 Repository safety：构建、类型、ESLint、214 单元/本地集成检查、真实后端启动、依赖与仓库安全检查。
- 首批只含 CI 和分支文档，无页面功能改动；仍需本次运行截图作为真实页面证明。PR #5 的浏览器用例没有通过验收，不与本批一起推进，不声称外库全部验证。

- 该批工作区实跑 `npm ci`、`npm run ci`（214 通过，0 失败/跳过），并在真实 Chromium 登录合成账号，加载已发布销售看板；选择事业部 1，订单数从 3,000 重算至 991。证据：[真实浏览器截图及复现说明](docs/screenshots/2026-11-17/next/branch-migration/README.md)。未验证外库及 #5 自动化浏览器脚本。
- 执行渠道：Dot 云端直接完成本批文档、CI 复核与浏览器截图，未另发起 Codex 或 Work，未购买 Credits。

## 长期维护 · 2026-11-17

比较基线：GitHub `main` 的 B 版发布提交 `30b33d4`，原套件 214 通过、33 个专用外库集成测试默认跳过。

| 分支 | 实测结果 | 验证边界 |
| --- | --- | --- |
| `feature/query-concurrency-hardening` | `npm run build` 通过；新增 19 个合成回归；完整 `npm test` 233 通过、0 失败、33 跳过 | Fastify 注入、内存平台存储和受控合成查询；覆盖授权不变及会话/权限/版本变化，不代表外库或生产验证 |
| `feature/drillthrough-field-integrity` | `npm run build` 通过；新增 8 个回归；完整 `npm test` 222 通过、0 失败、33 跳过 | 覆盖字段/表移除、撤销、真实 NULL 和权限裁剪；这里记录自动化测试，不声称本轮复测真实浏览器 |

以上测试分别基于独立分支，不能相加作为一个合并构建的结果。远端 Actions 在对应 PR 单独核验。

### P0-02 · 发布快照授权

- `feature/publication-snapshot-acl` 基于查询授权 PR：`npm run ci` 通过（lint、前后端类型检查、前端构建、本地测试 **235 通过、0 失败**、真实本机 HTTP 启动和 SQLite 就绪）。CI 测试脚本不运行外库门禁。
- 两项新增合成回归覆盖草稿切源、旧快照兼容、字段可见性、取数/导出及内置业务记录。没有接触生产数据，不代表外库或浏览器验证。

## AI 本地整合 · 2026-11-17 · P0-01 / P0-02

- 基线：本地 `ec364a016b38f9d84eae82c9deeca77da0340c8d`，tree `430e05314d955a5b3331c4fb2de076a2c9962a37`，开始时工作区干净；与任务提供的远端 AI/dev tree 相同。本轮未访问或变更远端。
- 整合：合并 `06baea147dde714d904c39db513f90021c96ac32`，其祖先包含 `d3c7e23582160eb95240ab9aa7c6f69895524259`。服务端源码和测试与 #4 分支完全一致；仅解决项目文档冲突并补齐本轮事实，不重复实现已覆盖功能。
- 环境：Node v24.22.1 / npm 11.9.0，复用现有依赖；本轮没有重新运行 npm ci。
- `npm run ci`：退出 0；ESLint、server/web TypeScript、Vite 构建通过；41 个本地测试文件，235 通过、0 失败、0 跳过；native TypeScript 后端启动、SQLite readiness、构建后 HTML/资源与 API 404 验证通过。日志保留在执行环境 `/tmp/customcharts-security-ci.log`（不提交）。
- `node scripts/check-tracked-files.mjs`：退出 0，261 个跟踪文件符合策略。
- `npm run audit:dependencies`：退出 0，0 vulnerabilities。npm 提示现有 `http-proxy` 环境配置将不再受未来主版本支持，不影响本次结果。
- 原始 `git diff --cached --check` 把既有 CRLF 行尾报告为 trailing whitespace；保留上游文件格式，以 `git -c core.whitespace=cr-at-eol diff --cached --check` 复核通过，未修改 Git 配置。
- 验证边界：使用合成夹具、临时 SQLite 和受控驱动。CI 明确排除 `integration.test.ts` 的专用外库门禁；未另跑 `npm test`，未配置或访问外部数据库，也不把它们记为通过。无生产操作。
- 本节 Codex 自动化之后，父任务已捕获 P0 本地真实浏览器证据，见下方「父任务实际浏览器证据」及其覆盖边界；不再标记该 P0 页面证据待验。远端发布状态不由本地证据推断。执行渠道为现有 Pro 下的实际 Codex 委派，非 Work；未购买额外 Credits，具体额度无法核实。

### 父任务原计划浏览器清单（实际覆盖以下方证据为准）

在隔离合成平台库、合成数据源及独立管理员/读者会话运行本次精确提交；记录浏览器版本、运行命令、夹具和提交。建议证据目录 `docs/screenshots/2026-11-17/next/authorization-bundle/`，只有实际捕获后才添加链接。

1. 正常路径：管理员草稿预览、读者发布页、筛选/刷新、授权导出、确定性本地分析；确认正常数据和交互，无控制台或网络异常。记录正常页面与关键交互。
2. 查询进行中改变会话/授权：使用受控的本地慢查询夹具，在另一管理员会话禁用账号、撤销 view/export 或收紧行过滤；检查响应为 401 或 `409 query_context_changed`，不含旧 rows、SQL 或分析内容。记录错误/刷新恢复页面。浏览器网络节流本身不能保证变更发生在服务端完成前；若没有受控夹具，这部分保持未验，引用合成自动化测试的边界。
3. 发布版本：查询进行中取消发布或重新发布，确认旧响应被拒；只编辑未发布草稿时，读者仍正常读取原发布版本。刷新后显示当前可访问状态。
4. 发布纺织快照后仅把草稿切到另一个合成数据源：读者发布页、导出、业务记录仍使用发布模型；被拒字段 lab_a 及派生 lch_c/lch_h/color 不出现。记录切源前后页面及交互，不能复用首批迁移截图。
5. 反向场景：外部合成发布快照配纺织草稿，不应获得内置纺织业务记录访问；确认记录请求被拒，UI 无数据泄漏。
6. 桌面和适用窄屏检查发布页、记录/权限错误状态，检查截图本身不含凭据、会话和真实数据。将真实路径、结果及未覆盖项写回本报告与 CHANGELOG，父任务再核对精确提交、远端 CI 和 dev 发布门禁。

### 父任务实际浏览器证据 · 2026-11-17

以上清单为规划，不是通过清单。实际手动验收：合成部门读者登录、发布查询、刷新与退出；再以全量授权合成账号访问四页目录并下载真实 XLSX。部门账号仅一页、991 单、无 Excel 导出；全量账号 3,000 单并成功导出。见 [真实 Chromium 证据](docs/screenshots/2026-11-17/next/authorization-bundle/README.md)。并发撤权、版本及纺织字段已由该候选的合成单元/集成回归覆盖，未另做受控浏览器时序或窄屏测试（无相应 UI 变化）。未访问生产或外库。

## P1-01 · 2026-11-17 · 本地候选，浏览器待验

- 从干净 `197738a`（tree `0a681affd6a84a2f49eb43a270ac8612aa996a00`）以 merge `6ee3ed1` 合入本地 #3 `4828986`，保留 P0 与 #3 两条祖先；四个功能/回归文件，无冲突。父任务提供此前同 tree 已推 AI 为 `e092b19`；本任务没有远端操作，不据此声称 dev 状态。
- 本轮 `npm run ci` 退出 0：lint、双工作区类型检查、Vite build、243 测试通过（0 失败/跳过）、真实后端启动与 SQLite/静态资源/API 404 检查。日志 `/tmp/customcharts-p1-ci.log` 不入库。复用 Node 24.22.1/npm 11.9.0 和现有依赖。
- 实跑 opt-in `scripts/seed-manufacturing-review.ts --drillthrough` 退出 0；真实合成 SQLite + 发布 API 查询验证 991 订单及单一事业部结果，缺字段映射拒绝。它不是浏览器测试；见 [具体操作与期望](docs/drillthrough-review.md)。生成文件仅在忽略目录，无原始文件覆盖。
- P1 实际 browser/screenshots 尚待父任务执行；没有重建 #5、没有假截图。NULL/撤销/权限裁剪由回归覆盖，不宣称已做对应浏览器操作。专用外库门禁未运行；不使用真实数据、不部署、不推广 dev。
- 跟踪文件策略通过（267 文件），暂存 diff 在保留既有 CRLF 的 `core.whitespace=cr-at-eol` 检查下通过；`npm run audit:dependencies` 退出 0，0 vulnerabilities。npm 的既有 http-proxy 配置警告未影响结果。

### P1-01 · 父任务真实浏览器复核

合成夹具运行于真实 Chromium：从左表事业部 1 跳往过滤结果 991，刷新后仍为 991；清除跳转筛选恢复 3,000；从缺失携带字段的右表点击行，显示错误并停留原页。[真实截图](docs/screenshots/2026-11-17/next/drillthrough-integrity/README.md)。未声称浏览器覆盖 NULL／撤销边界、移动尺寸或外库；相关逻辑有独立合成回归。

- P1-02 整合候选：npm run ci 243 通过、0 失败/跳过，实际 HTTP 启动通过。Chromium/Playwright 两轮各 7 项通过，覆盖图表说明、新增与键盘移动、受控保存失败和恢复、模型表名、重开和 390px 检查器。未连接外库，默认 CI 不运行浏览器。[运行与截图](docs/browser-regression.md)。

## P1-03 · 数据源测试响应归属 · 2026-11-17

- 基线：本地 AI `b6190fd`，tree `017fee738f08812c9c09d97527867eb6cde67d43`，开始时工作区干净。只提交本地既有 AI 分支；未推送、未操作 main/dev、未运行远端 Actions。
- `node --disable-warning=ExperimentalWarning --test server/test/connection-test.test.ts server/test/sqlite-external.test.ts`：19 通过、0 失败/跳过；其中 8 项新回归覆盖旧成功/拒绝在编辑后无重试、重试等待中、重试完成后三种顺序，当前失败重试成功及关闭/卸载后不写状态。通过可控 Promise，无计时睡眠。
- `npm run ci`：退出 0；lint、双工作区类型检查、Vite 构建、251 本地测试（0 失败/跳过）、真实本机 HTTP/SQLite 就绪和静态资源门禁通过。完整日志 `/tmp/customcharts-p1-03-ci.log`（不提交）。已有大 bundle 提示属于构建建议，未扩展范围。复用现有依赖，无新依赖。
- SQLite 定向测试保留只读、路径/符号链接限制、错误隐私、排队与预算覆盖；未连接外部数据库服务或生产。此处的 SQLite 是隔离合成文件，不代表 SQL Server/MySQL/PostgreSQL 实库。
- 浏览器工具新增 `CC_BROWSER_CONNECTION_TEST=1 npm run test:browser` 模式，复用原 fixture、域名限制、浏览器上下文和清理；只检查本次连接对话框，不重跑 P1-02 操作。Python AST 语法检查通过；**本轮未运行 Chromium**，模式的真实执行与截图由父任务负责，详见 docs/browser-regression.md。指标绑定恢复不在本次实现范围。
- 提交前 `npm run lint`、Python AST 检查、`node scripts/check-tracked-files.mjs`（279 文件）及 `git -c core.whitespace=cr-at-eol diff --cached --check` 均通过；无数据库、会话或生成配置入库。

- 父任务 Chromium 验收已执行，真正运行候选 f390e42：旧成功和旧失败均忽略；真实无效 SQLite 显示错误，有效文件重试成功。另在未修复基线真实观察对比。详见 [四张截图](docs/screenshots/2026-11-17/next/connection-recovery/README.md)。三项通过；不代表其他数据库认证。

## P2-01 · 2026-11-17 本地性能报告

- 基线干净 de7037d / tree cf760758a46547d57d55e0bf17547493d7fe01a9，既有 AI checkout；复用已安装依赖。
- 最终 `npm run lint`、`npm run build`（双工作区 TypeScript + Vite）通过；`npm run test:ci` **253 通过、0 失败、0 跳过**。新增 2 个 reducer 测试覆盖 nearest-rank/空样本/不修改输入、混合 HTTP overload/拒绝、timeout、传输与校验失败计数，成功/全部时长与吞吐分母。
- `node scripts/benchmark-manufacturing-report.ts` 实际启动独占临时 SQLite/Fastify 服务退出 0，2301 load / 18408 query 全部成功；首批 305.71 ms。1/2/4/16 并发 warm p95 23.46/32.72/55.47/262.77 ms。每个 200 校验非空，3 卡片对账独立 SQL。详见 PERFORMANCE_REPORT.md 与结构化摘要。
- `node scripts/benchmark-manufacturing-report.ts 8800` 实际退出 1，创建临时夹具及网络访问前拒绝旧任意端口接口。没有生产数据或外库；未重跑 perf-smoke 或浏览器。
- 初始开发测量对旧取整金额常量的严格校验失败，已记录并修正 benchmark oracle；最终测量在 CI 后运行，不隐去失败或据此修改产品引擎。原始本地日志 `/tmp/customcharts-p2-{ci,build}.log` 和 benchmark JSON；摘要随源码保存。

- P2-01 补充：真实 Chromium 登录、加载及刷新本次测量的合成看板场景已验证。[实际截图](docs/screenshots/2026-11-17/next/query-performance/README.md)。

## P2-02 · 当前树数据库复测 · 2026-11-17

- 测试基线 `a21e4f4` / tree `7329e57e55a46b7427b625315e6b97d53d277311`；文档改动不改变受测源码。Node 24.22.1 / npm 11.9.0，复用依赖。
- `npm run ci` 退出 0：lint、双工作区类型检查、构建、253 本地测试（0 失败/跳过）、真实后端及 SQLite readiness 通过；跟踪文件策略 289 文件通过。
- 独立 SQLite suite 11/11；全 SQL 单测 8/8，其中 3 项直接 MSSQL 编译断言、1 项含连接串解析；不是 SQL Server 实库。
- 新临时 MySQL 8.4.10 实例严格模式 16/16；新 PostgreSQL 17.11 实例独立金标断言 12/12。数据均为合成，结束时服务停止且 fixture 清理，旧 A/B 夹具未动。详细范围、版本、命令、日志位置、SQL Server 未验证理由及父任务 UI 步骤见 [数据库报告](DATABASE_TEST_REPORT.md)。
- 没有运行 Docker 三库 gate、SQL Server 实库、浏览器/截图、联网依赖审计或远端 Actions；不复用历史截图声称本轮通过。父任务负责当前提交真实 Chromium 与推广，仍待其实际记录。

- 数据库复验补充：真实 Chromium 中 SQLite 3.53.4 连接成功，字段目录显示 sales_orders.order_date 为 DATE；[截图](docs/screenshots/2026-11-17/next/database-matrix/README.md)。仅为 SQLite 界面证据。


## Stage 1 · 2026-11-17

`npm run ci` 通过：259 tests，0 failed/skipped，lint/typecheck/build/runtime 通过。新增偏好/catalog 与成功阅读记录回归。实际 Chromium 在首个 UI assertion 之前因 socket 权限退出，**不是浏览器通过**。新增 `CC_BROWSER_NAVIGATION_TEST=1` 隔离合成验收模式，1440/1366/375 与截图待父任务执行；见 [详细记录](docs/ui-stage1-navigation.md)。

- UI 阶段一整合验证：259 项常规测试通过；真实 Chromium 下导航专项 5 组通过（1440／1366／375px、折叠、目录与筛选、全屏、收藏持久化及搜索）。[前后与交互截图](docs/screenshots/2026-11-17/next/ui-stage1-navigation/README.md)。权限目录和失效偏好由单元回归覆盖；未宣称全部人工专项或移动画布自动重排。

## Stage 2 · 设计器 / 组件库本地验证

- 起点：干净 64baeaa75aacc8cf69c278a7a9d5322aedd3934b，tree c71f940ee32ca6c1d2d3234b57a77e9f43866daa；现有 ai/continuous-optimization。
- npm run ci 退出 0：ESLint、server/web 类型检查、Vite 构建、本地 261 测试通过（0 失败/跳过）、真实本机 HTTP/SQLite 就绪及构建资源/API 检查。执行日志 /tmp/customcharts-stage2-ci.log 未提交。未运行外库门禁。
- 新增 component-library.test.ts 验证类别/搜索/现有渲染器、实际组件点击调用真实 store、新对象与既有字段隔离、撤销/重做和序列化；viz-actions.test.ts 验证选中对象类型与连线属性路径。
- Python AST 检查 browser-regression.py 通过；新增 CC_BROWSER_LIBRARY_TEST=1 的真实浏览器流程及 1440/1366/375 截图计划，默认模式改用组件库新增柱图。本任务没有启动 Chromium，没有实际 Stage 2 UI 截图，不借用 Stage 1 证据。
- [完整文件范围、检查边界与父任务复现步骤](docs/ui-stage2-library.md)。浏览器手动字段拖放、真实绑定后渲染、暗色与移动使用性待父任务实测。
- node scripts/check-tracked-files.mjs：308 个跟踪文件通过；git -c core.whitespace=cr-at-eol diff --cached --check 通过，保留现有 TSX CRLF 行尾。

- UI 阶段二：261 常规测试；真实 Chromium 组件库 6 组、原编辑流程 7 项通过。测试覆盖插入而不替换现有绑定、重做/撤销、重开持久化和 1440／1366／375px 面板；[截图](docs/screenshots/2026-11-17/next/ui-stage2-library/README.md)。不算新渲染器/拖拽入库验收。

## 2026-11-17 · Stage 3 categorical heatmap（本地，浏览器门禁待父任务）

- 基线 `8f22bd5` / tree `328d0b3d0866d7f7ce6e208d5d3090103cc61524`；既有 Pro Codex 委派执行，无新依赖、远端调用、部署、真实数据或额外 Credits。
- `npm run ci`：ESLint、双工作区 typecheck、Vite production build、**263 本地测试全部通过，0 失败/跳过**、真实 HTTP/SQLite/runtime readiness 通过。外部专用数据库 suite 未运行。npm 输出既有 http-proxy 环境配置提示。
- 聚焦 `heatmap.test.ts` + `component-library.test.ts`：4 项通过；真实 ECharts SVG SSR 渲染、typed categories、null/zero/nonfinite、单元格选择、格式/深色主题/发散色阶、基数/行数限制、独立 SQLite SQL 对账、字段和模型 ACL、保存重开与 Fastify 发布/草稿接口。发布查询忽略伪造客户端 visual/model；受限 viewer 的被拒绝视觉返回 404，不返回 main 数据。
- `scripts/seed-manufacturing-review.ts --heatmap` 已运行成功：生成隔离 `.tmp/heatmap-review`、4 页和 heatmap；真实 SQLite/Fastify 全量及部门发布查询对账通过，44 格合计 3,000，部门 1 合计 991。该目录和生成凭据不提交。
- 测试开发时纠正独立 SQL null 排序、viewer 404 预期及 draft/published 请求差异；还据真实 SQLite Infinity 输出增加 heatmap 专用 null 归一化。最终成功结果才计入上面的通过数。
- 未运行 Chromium / 未生成截图；SVG SSR 不冒充浏览器 canvas。父任务完成真实插入绑定、编辑、预览、重开、发布和 1440/1366/375 截图后方可验收；[确定性操作单](docs/ui-stage3-heatmap.md)。仅本地提交，dev/main/远端保持不动。

- 热力图：263 常规测试、4 项定向、SQLite 独立 SQL 对账通过。真实 Chromium 通过插入/字段井、色阶、重开、发布、三个宽度彩色像素、单元格联动 103/3,000、部门隔离 991。[实际截图](docs/screenshots/2026-11-17/next/heatmap/README.md)。

## 2026-11-17 · Stage 3 trend KPI local candidate

Added a real date-grained trend KPI with latest value, previous-valid-period comparison and accessible SVG sparkline; bounded latest-120 query through existing ACL/BI engine, metric library eligibility 27, heatmap preserved. See [behavior, code locations and reproducible browser sequence](docs/ui-stage3-trend-kpi.md).

Validation: `npm run ci` passed (266 tests, 0 failures/skips; ESLint, both TypeScript workspaces, Vite build and real runtime/SQLite checks). Focused query/ACL/date/save/reopen/publish and React formatting tests passed. Opt-in `--trend` fixture independently reconciled published monthly orders for full and department roles. Python browser harness syntax checked; tracked-file guard passed. Real Chromium checked component insertion, prebound preview, reload, publish, 1440/1366/375 px and department scoping. [Browser screenshots](docs/screenshots/2026-11-17/next/trend-kpi/README.md). No external DB certification or deployment claimed. Other card types and typed actions remain planned.

## 2026-11-17 · UI4-01 interactive button local candidate

- `npm run ci`: ESLint, both TypeScript workspace checks, Vite production build, **269 local tests passed, zero failures/skips**, and real native-TypeScript/Fastify/SQLite runtime readiness checks passed.
- Focused `server/test/button-action.test.ts`: **3 passed**, covering typed context, empty/multiple/conflicting/removed/denied/malformed mappings; actual SQLite/Fastify save/reopen/publish and authority; native React button dispatch and edit-mode non-navigation. Department 1 → 991; conflicting mandatory department 2 → 0; inaccessible target page 404, denied field no data.
- Opt-in `scripts/seed-manufacturing-review.ts --buttons` succeeded in a new isolated fixture; actual source query/target query and standard synthetic manufacturing checks passed. Source fixture has no default selection; mapping needs explicit selection.
- Initial full runs exposed a stale library test cardinality and a test-only OXC import conversion pattern; both fixed and final full suite rerun successfully. Existing npm http-proxy warning remains; no dependency install or upgrade.
- Browser/UI assertions and screenshots are pending parent acceptance at 1440/1366/375 px. No external database-instance retest, no remote push, no dev promotion or production release claimed. See [acceptance steps and limitations](docs/ui-stage4-buttons.md).

- 交互按钮：269 自动化测试通过；Chromium 核对设计、预览、保存/重开、发布、键盘/鼠标、无参数/多选及越权阻断，三尺寸均验证 991→3,000。[证据](docs/screenshots/2026-11-17/next/buttons/README.md)。

## 2026-11-17 · UI4-03 plain-text dialog local candidate

- Final `npm run ci`: lint, both TypeScript workspaces, Vite build, **271 local tests passed, 0 failures/skips**, and actual backend/SQLite/HTML runtime readiness passed.
- `button-action.test.ts`: five focused tests cover typed navigation, real SQLite/Fastify persistence/publication and page/visual/field restrictions, native-button dispatch, malformed/oversized dialog configuration and escaped plain text SSR. Existing department count stays 991 (conflicting mandatory department scope gives 0); no data-access path is added by a dialog.
- SSR checks native dialog markup, accessible title/Close, no generated HTML/link, report light/dark colors and empty-title fallback. These are not actual focus-trap, Escape or fullscreen browser results.
- Synthetic `--dialogs` fixture generated at a new isolated owned path, port 8805; real manufacturing queries and existing permissions passed. No external DB instances were rerun. Earlier initial type inference issue in an existing test helper was corrected; final exact CI passed after title fallback fix.
- True Chromium 1440/1366/375 checked design persistence, preview/publish, literal text, focus, fullscreen and preservation of query context. [Screenshots](docs/screenshots/2026-11-17/next/dialog/README.md). No production deployment. [Runbook](docs/ui-stage4-dialog.md).

## 2026-11-17 · UI4-05 detail-table Excel local candidate

- Final `npm run ci`: **273 passed, 0 failures/skips**, ESLint, both TypeScript workspaces, Vite production build and actual native-TypeScript/Fastify/SQLite runtime readiness passed.
- Two focused Excel tests pass. Production host/context/query/table-sheet/XLSX code is used with actual Fastify and SQLite; only download notification/delivery is intercepted. The exported ID set equals independent SQL for the target's own `id <= 2000` condition combined with department 1 navigation/slicer filters. Workbook uses literal escaped strings, no formula nodes.
- Local denial guards submit no request; server denial 403, response-time revocation 409 and a changed current context produce no additional file. Repeat-click handler gate suppresses duplicates until pending export finishes. Existing authorization and button regressions remain passing.
- Parent independently reported true Chromium authoring/reopen, draft denial, real download at 1440/1366/375, exact 991-ID set, clearing → 3,000 including null department IDs, and an allowed-page non-export actor generating neither export query nor file. Screenshot archiving and GitHub/dev gates remain pending parent work in this local report.
- No new dependencies, external database-instance retest, remote mutation or production operation. Source refresh/PDF/API actions remain unimplemented. See [scope and fixture](docs/ui-stage4-excel.md).

- Excel 动作：273 测试，Chromium 1440/1366/375 实际下载 991 行，清除 3,000，独立 SQLite 对账、预览及无权限账号无下载。[截图](docs/screenshots/2026-11-17/next/excel/README.md)。

## 2026-11-17 · UI5-01 desktop library drag

`npm run ci`: **274 tests passed, 0 failed**, ESLint, both TypeScript checks, Vite build and actual backend/SQLite/HTML runtime smoke passed. Added native dragstart/end handler and store insertion assertions: invalid types/positions rejected, no premature/outside insertion, selected new object, existing binding preserved, undo/redo, JSON persistence, tiny-canvas containment. Source: `server/test/component-library.test.ts`.

These are local tests, not native mouse-browser evidence. True Chromium drag, zoom/edge, reload and responsive screenshots are a separate pending parent gate. Fixture/steps: [UI5-01](docs/ui-stage5-library-drag.md). No external database compatibility claims or production operations in this UI-only increment.

- 组件库拖放：274 自动化测试，真实 Chromium 1440/1366 px 拖放前后、撤销重做及重开、覆盖对象不改绑定、旧字段拖放取数；375px 触屏点击替代。[截图](docs/screenshots/2026-11-17/next/library-drag/README.md)。

## 2026-11-17 · MR-01 compact published mobile reader

`npm run ci`: **277 passed, 0 failed/skipped**, ESLint, both TypeScript checks, Vite build and actual Node/SQLite/HTML runtime smoke passed. New layout tests cover ordering and original object identity/no document mutation, bounded frames, safe text, unsupported/connected/overlapping/invalid/empty fallbacks. Existing Viewer recovery harness includes new layout state and all recovery tests pass.

Native 375px matched screenshots, actual query counts on toggle, filter/navigation preservation, desktop geometry and PNG restoration remain parent browser gates. No claim that unit tests replace those. Fixture port8809 and explicit scope: [MR-01](docs/ui-mobile-reader.md).

- 手机单列阅读：277 自动化测试，Chromium 375px 同报表前后、44px 触点、切换零新查询、991/3,000、权限、复杂回退及 PNG 原稿比；桌面 1440/1366 同布局。[证据](docs/screenshots/2026-11-17/next/mobile-reader/README.md)。

## 2026-11-17 · UI5-02 component library preferences

`npm run ci`: **279 tests passed, 0 failed/skipped**, ESLint, both TS checks, Vite build and real backend/SQLite/HTML smoke passed. Preference tests cover allowlisting, JSON/oversize/malformed handling, dedupe/recent12 cap, account key isolation, no anonymous writes, denied storage fallback, favorite toggle and data minimization. Existing transformed library native click/drag/store tests now assert no nested buttons and accessible favorite names.

Synthetic8811 fixture includes a second editor with explicit report permissions; actual login/design GET200 and SQLite count checks pass. Browser screenshots, same-browser real account switching and canceled-vs-successful drag recency remain separate pending parent gates, not inferred from storage doubles. [Scope](docs/ui-stage5-library-preferences.md).

- 组件收藏和最近插入：279 项通过，真实 Chromium 1440/1366/375 验证筛选、键盘、原生拖放取消、刷新和同浏览器实际账号隔离。[实拍](docs/screenshots/2026-11-17/next/library-preferences/README.md)。

## 2026-11-17 · UI5-03 positioning lock

`npm run ci`: **281 passed, 0 failed/skipped**, ESLint, both TS checks, Vite build and real backend/SQLite/HTML smoke passed. Added store regression for default unlocked compatibility, history, mixed movement/resize/alignment/distribution no-op, format editing with xywh protection, reload/unlock and locked flow arrangement no-op. Existing real Fastify/SQLite test verifies authenticated save/reopen/publish of lock metadata and unchanged991 plus ACL behavior.

Actual native pointer/keyboard/screenshot and remote gates remain parent-owned, not claimed from store tests. [Fixture8813 and acceptance](docs/ui-stage5-position-lock.md).

UI5-03 native-review follow-up: actual pointer-handler regression now covers locked mixed-group plain click collapse, subthreshold jitter and attempted-drag retention with zero geometry requests. Full CI rerun: **282 passed, 0 failed/skipped**, lint/types/build/runtime passed; this corrects the browser-discovered selection UX gap rather than weakening the lock.

- 组件位置锁定：282 自动化测试，真实 Chromium 1440/1366/375 检查位置保护、混合选择单击恢复、样式、重开、撤销重做及发布查询 991。[证据](docs/screenshots/2026-11-17/next/position-lock/README.md)。

## 2026-11-17 · UI5-04 personal appearance presets

`npm run ci`: **285 passed, 0 failed/skipped**, lint, both TS checks, Vite build and actual Node/SQLite/HTML runtime passed. New tests cover explicit privacy allowlist (title/content/series/field/action secrets excluded), bounds/type compatibility, target binding/content/geometry/lock preservation, undo/redo, malformed/oversized storage,20 cap, dedupe IDs/account isolation and explicit storage denial.

Browser apply/save/reopen/account-switch/screenshots remain a separate parent gate. Fixture8815 includes real synthetic SQLite and second design-authorized editor. [Scope](docs/ui-stage5-style-templates.md).

- 个人样式模板：285 测试；真实 Chromium 验证 1440/1366/375、兼容应用、撤销重做、重开、账号隔离和删除不撤销原图。[证据](docs/screenshots/2026-11-17/next/style-templates/README.md)。

## 2026-11-17 · CH-03 bubble chart

`npm run ci`: **287 passed, 0 failed/skipped**, ESLint, both TS checks, Vite build and actual backend/SQLite/HTML runtime passed. New actual ECharts renderer and Fastify/SQLite tests cover positive-area sizing/bounds, invalid and all-invalid data, escaped formatted raw tooltip, null selection, unchanged legacy Scatter, independent join totals, save/reopen/publish, missing-size400,5000 cap with3 invalid-row warnings and each bound field's ACL denial.

Seed8817 independently reconciles all4 unrestricted groups and the single department1 group with SQL. Actual Chromium authoring/screenshots/remote gate remains pending parent; this does not newly certify external SQL Server/MySQL/PostgreSQL. [Exact data and scope](docs/ui-bubble-chart.md).

CH-03 browser-review edge correction: full `npm run ci` rerun **288 passed, 0 failed/skipped**, lint/types/build/runtime passed. New real ECharts convertToPixel test verifies configured92px/hover radius stays within chart at all fixed axis extremes;150px chart adapts diameter,60px returns explicit space hint. Actual Chromium screenshot retest remains parent gate.

- 气泡图：288 自动化测试，真实 Chromium 1440/1366/375、直径保存发布、4组/受限1组、悬停与边缘像素通过。[截图](docs/screenshots/2026-11-17/next/bubble/README.md)。

## 2026-11-17 · UI4-06 guarded PDF

`npm run ci`: **291 passed, 0 failed/skipped**, lint, both TS checks, Vite build and actual backend/SQLite/HTML runtime passed. Tests include action shape, duplicate report job prevention, fresh scoped snapshot, no download after authority/export change, no draft/no-export API dispatch; real Fastify/SQLite save/publish, scoped pages, session-bound opaque fingerprints, forged/stale409, row-scope3000→991 and revoked403 without export fingerprint.

Actual PDF writer with a valid4×4 synthetic JPEG produced a1-page PDF1.4; local `pdfinfo` confirmed960×720pt, no JavaScript/forms/encryption. Orchestration capture is a test double; actual browser capture/render/download screenshots remain pending parent. [Fixture8818 and scope](docs/ui-stage4-pdf.md).

- 发布版 PDF：291 自动化测试；真实 Chromium 1440/1366/375 生成实际整份 6 页／仅授权 1 页；无权限和草稿无文件，Poppler 解析和渲染通过。[实拍](docs/screenshots/2026-11-17/next/pdf-button/README.md)。

## CH-04 目标进度卡
- 新增数字边界与React实际渲染测试；真实Fastify/SQLite保存、重开、发布、聚合对账、字段拒绝、筛选和强制部门权限。
- 合成生产总计 1,011,134 / 1,135,400，部门4为492,185 / 553,503。
- 原生浏览器截图与GitHub检查尚待父任务，未将静态渲染冒充浏览器。其他三种外部数据库真实实例本次未测。
- 最终 npm run ci：294 测试通过、0失败/跳过，ESLint、前后端类型检查、Vite构建及真实运行冒烟通过。

- 目标进度卡：294 自动化，Chromium 1440/1366/375 验证真值、权限、零目标/无匹配区分和手机单列，编辑格式已保存并发布。[截图](docs/screenshots/2026-11-17/next/progress-card/README.md)。

## UI4-07 静态外部链接
- Fastify/SQLite保存重开发布/作用域；纯函数无效URL边界；React原生安全锚点及设计/预览/无效URL点击处理。
- 真实浏览器新标签/请求隔离与截图待验。测试仅保留 .invalid 合成域名，不连接真实第三方。
- 最终 npm run ci：298 测试通过，0失败/跳过；ESLint、前后端类型检查、Vite及原生后端/SQLite/HTML运行冒烟通过。
- 浏览器反馈后的初始焦点修复：showModal后强制焦点到关闭；实际组件effect顺序测试覆盖重复setup/cleanup与触发按钮恢复。重新全量CI：299通过，0失败/跳过；浏览器复验待执行。
- 合成链接卡片移位后：重建fixture API验证通过，两页mobilePageReason均为null；全量CI再跑299通过、0失败/跳过。原生截图复验由父任务执行。

- 外链按钮：299 测试，真实 Chromium 1440/1366/375，取消零请求、继续才浏览器本地拦截保留域新页且无来源/业务参数，ACL 不变。[实拍](docs/screenshots/2026-11-17/next/external-link/README.md)。

## UI4-08 授权跨看板
- 真实Fastify/SQLite保存重开发布、目标授权裁剪/撤权/取消发布/删除/无可用页面；异步点击再校验及参数/URL输入边界。
- 合成目标独立订单计数3000，来源筛选不得传入。浏览器与远端门禁待验。
- 最终 npm run ci：303通过，0失败/跳过；ESLint、前后端类型检查、Vite构建及原生后端/SQLite/HTML冒烟通过。实际组件测试覆盖重复点击、设计/预览禁用及卸载后失效；早期测试夹具误将React不可变host原地变更，已改为真实cleanup生命周期验证。

- 跨看板跳转：303 测试，真实 Chromium 1440/1366/375、编辑重开发布、991→独立3000、预览/无权阻断、合成真实中途撤权留原页。[实拍](docs/screenshots/2026-11-17/next/report-link/README.md)。

## UI6-01 临时筛选重置
- 306测试通过，0失败/跳过；ESLint、类型检查、Vite与原生后端/SQLite/HTML运行冒烟通过。
- 实际ActionButton事件、状态范围/幂等/默认恢复与Fastify/SQLite固定+强制条件保护测试。
- fixture独立SQL：订单id<=2000且部门1为670；真实浏览器验证与截图尚待父任务，不以状态测试冒充浏览器。
- 原生验收后的fixture文案修正：仅重置场景目标卡标题改为“订单数 · 按当前条件”，避免沿用无固定条件的991说明；保留旧fixture后重建并验证发布标题/SQL670，全量CI再次306通过。无运行时代码改动。

- 真实 Chromium 1440/1366/375：临时冲突 0→670；旧清除 2,000、重置 670；受限账号不越权；编辑器保存重开发布、预览禁用、连续重置幂等且保存快照不变。[实拍](docs/screenshots/2026-11-17/next/reset-filters/README.md)。

## CH-05 雷达图
- 本地CI309通过，0失败/跳过；ESLint/类型/Vite/原生后端SQLite冒烟。
- 实际ECharts SVG、数值边界/tooltip、真实SQLite+Fastify聚合对账/保存重开发布/字段拒绝/筛选/12类截断/缺失。
- decimal-string形态是模拟驱动包裹SQLite，不是外部数据库实例验证；真实浏览器截图/远端门禁待验。

- 雷达图：[真实 Chromium 1440/1366/375、样式保存重开发布、点选 3,000→996、授权范围与缺失提示](docs/screenshots/2026-11-17/next/radar/README.md)。

## UI1-02 手机筛选条
- 新增实际React渲染/事件测试，覆盖固定条件无移除动作、长文本及转义、空列表和回调不自动执行。
- 原生浏览器320/375/1366/1440、暗色、滚动和权限回归待根任务，不把SSR当作浏览器通过。
- 完整npm run ci：308通过，0失败/跳过；ESLint、双工作区类型检查、Vite构建、真实后端SQLite/HTML启动冒烟通过。首轮测试类型导入触发无JSX的服务器TS配置错误，移除测试中不必要的TSX类型导入后重新全量通过。
- 既有合成reset fixture已新建并通过独立SQL/权限自检，未覆盖旧数据。
- 与已验证Radar证据1106714合并后的完整CI：311通过，0失败/跳过；ESLint、双TS、Vite构建和真实后端/SQLite/HTML启动再次通过。仅本地rebase，无远端推送。

- 手机筛选条：[真实 Chromium 320/375/1366/1440、前后对照、长条件和深色](docs/screenshots/2026-11-17/next/mobile-filter-bar/README.md)；组合 CI 311通过，隔离数据权限和保存快照不变。

## UI1-03 手机单列文字
- React真实渲染/属性验证及布局边界测试，覆盖中文、换行、大字号、超长上限、转义和原始对象不变。
- 320/375真实浏览器、首尾滚动、主题和原始/导出几何尚待验收。
- 全量npm run ci：314通过，0失败/跳过；ESLint、双TypeScript、Vite和真实后端/SQLite/HTML启动通过。独立合成reset fixture创建和SQL/权限自检通过。

- 手机单列文字：[真实 Chromium 320/375/1366/1440 与原尺寸 PNG](docs/screenshots/2026-11-17/next/mobile-plain-text/README.md)；314项自动化通过，保存快照不变。

## UI4-04 本页真实回源
- 实际SQLite授权行加12345后，新代次立即取新值，普通旧缓存/其他页/会话/actor仍旧值；重放同token不再次绕过缓存。
- 覆盖固定+强制行条件、额外筛选、真实存储按钮、伪/跨页/跨会话/跨actor/过期/发布变化/撤权拒绝；容量/冷却/最新代次限制与真实按钮事件。
- 原生浏览器/三外部数据库实例/多worker未验证，不能冒充通过；父任务负责浏览器截图与远端门禁。
- 本地基线CI314通过、0失败/跳过；Lint/前后端类型/Vite及原生后端SQLite冒烟通过。组合后续手机证据基线后再次执行，单独记录。
- 已rebase到手机标题正式证据 c58155b156891d2d799584ecfb01a3d507efbd79，保留双方文档追加；组合最终CI317通过、0失败/跳过，Lint/类型/构建/运行冒烟通过。原生回源截图与远端门禁仍待父任务。

- 回源刷新：[真实 Chromium 1440/1366/375、普通缓存不变、受限范围和 Excel](docs/screenshots/2026-11-17/next/source-refresh/README.md)；组合 CI 317通过。

## UI5-05 持久化组件组合
- Store状态/撤销重做/整组与孤立标识/复制与跨页隔离，实际画布指针函数验证分数相对坐标；真实Fastify/SQLite保存重开发布与3000/强制991及单成员拒绝。
- 原生Chromium三视口、保存重开/锁定/复制和截图待根任务，不把函数模拟当作实际拖拽通过。
- 最终完整npm run ci：323通过，0失败/跳过；ESLint、前后端TypeScript、Vite构建和实际后端/SQLite/HTML启动通过。首轮测试夹具修复（注入实际分组helper与使用viewer身份验证权限）后重新全量通过；未放宽权限代码。

- 持久化组件组合：[真实 Chromium 1440/1366/375、拖动复测、独立副本与发布权限](docs/screenshots/2026-11-17/next/visual-groups/README.md)；全量 CI 323 项通过。

## CH-06 瀑布图本地候选
`npm run ci`：ESLint、前后端类型检查、Vite构建、320测试全部通过（0失败/跳过）、真实后端SQLite和构建资产启动检查通过。新增3个测试覆盖真实SQLite/Fastify保存发布、必选绑定、强制行过滤/字段拒绝、100类截断；累计正负跨零/零/缺失/溢出；真实ECharts SVG、区间像素几何、格式及转义、点选和完整总计边界。`--waterfall`合成夹具成功，8842。浏览器截图、远端CI及dev尚待父任务门禁；不宣称其他三种数据库实例验证。

CH-06组合复验：rebase onto `989a0af` 成组真实证据基线后，`npm run ci` 实际326通过、0失败/跳过，lint/双端类型/Vite/SQLite启动全部通过。两套全新 `--groups` / `--waterfall` 夹具均独立生成并通过各自真实API断言；原瀑布夹具保留为before-groups-rebase。未推送远端；8842服务未运行，待父任务启动浏览器验收。

- 瀑布图：[真实 Chromium 1440/1366/375、实际跨零、联动、总计、缺失与授权遮蔽](docs/screenshots/2026-11-17/next/waterfall/README.md)；组合CI 326 项通过。

## CH-07 排名卡本地候选
最终实际`npm run ci`330通过、0失败/跳过：ESLint、双端TypeScript、Vite、完整本地测试和SQLite后端/资产启动通过。新增4项覆盖真实Fastify/SQLite保存发布/直接聚合/强制行约束/字段拒绝、Bottom单SQL与NULL末尾、Top并列截断/20条限界；竞争排名/负值零值/空值；React SSR安全转义/原生button事件/编辑禁用；手机单列不变更原坐标绑定。三种外部方言只验证现有NULL末尾生成，不称真实服务通过。8844合成夹具成功；真实浏览器截图、GitHub及dev尚待父任务。

CH-07夹具复验：修正fixture排名format合并以保留标题/背景/边框，备份旧夹具后重新生成；最终exact全量CI再次330通过、0失败/跳过。此修正未改变运行组件代码。已确认上一步瀑布AI/dev ccc2602的真实Chromium和远端三项门禁，排名本身仍待验。

### CH-07 原生门禁发现与修复：草稿排名参数
原生8844实测发现：作者TOP3实际显示5项，先前发布路径正确并不能证明草稿正确。根因是草稿queryRequest只序列化matrix/slicer、查询缓存key也遗漏ranking。现仅传递ranking.direction/count，并将同一提取函数加入hook查询身份；颜色/字号仍不进入请求或触发重查。补充实际host序列化→Fastify/SQLite草稿TOP3→BOTTOM2→TOP3和实际hook effect key断言。修复后原生页面复验仍待父任务，未将原错误记录为通过。
最终纠错CI实际331通过、0失败/跳过，ESLint/双端类型/Vite/后端SQLite启动检查通过；未重启8844，候选须由父任务重新加载后复验。

- 排名卡：[真实 Chromium 1440/1366/375，草稿 TOP3→BOTTOM2、保存发布、键盘与触控、NULL和并列截断](docs/screenshots/2026-11-17/next/ranking-card/README.md)；全量331项通过。

## UI4-09 本页按钮筛选
真实 Fastify/SQLite 保存重开/发布、固定与强制权限、无权字段、无关联失败关闭；合成夹具 670→6 独立 SQL 对账。React 按钮/状态测试；原生浏览器、截图、GitHub 尚待根验收，不报告为通过。见 docs/ui-page-filter-button.md。

UI4-09 组合排名证据 807776b 后最终 npm run ci：336 项通过、0失败/跳过；ESLint、双端TypeScript、Vite、原生后端SQLite/静态资产启动均通过。筛选栏清除全部另有真实handler回归，手工/固定与其他页不受影响。未推送、原生浏览器待根任务。

- 同页筛选按钮：[真实 Chromium 1440/1366/375、670→6、精确明细和只清本页](docs/screenshots/2026-11-17/next/page-filter-button/README.md)；组合 CI 336 项通过。

## UI5-06 设备预览候选
实际React iframe与按钮测试、Viewer恢复/专用模式、真实SQLite草稿ACL与只读快照回归；合成制造夹具8848。浏览器真实视口、焦点和截图尚待根任务，不伪称已通过。见 docs/ui-device-preview.md。

UI5-06 exact 最终 npm run ci：340通过，0失败/跳过；ESLint、双端TypeScript、Vite和原生后端SQLite/静态资产启动通过。没有修改生产数据或发布main；真实浏览器门禁仍待执行。

- 设备预览：[真实 Chromium 核验5种CSS视口、375触控与只读权限](docs/screenshots/2026-11-17/next/device-preview/README.md)；完整 CI 340项通过。

## UI4-10 跨报告单键候选
独立基线完整CI341通过（0失败/跳过）后rebase到设备预览证据ce7c32b；双方Viewer/ReportCanvas/ActionButton行为合并，设备预览显式不读临时跨参数上下文，draft query不携token。源保存范围条件只在服务器strict mandatory加入，真实值证明不信client字段/目标；目标query注入参数且禁止nav与exportRows/exportContext/refreshContext混用，普通导出保留。真实SQLite包括数字/文字键、固定范围不可省略、目标670交集、source查询期间撤权不签发token；Viewer真实组件受控门禁测试捕获并修复render位置遗漏，再验证typed/ordinary同report切换先阻止绘制。
新8849合成夹具生成，CustomerId1目标20行与独立SQL一致；旧夹具保留before-device-rebase。原生浏览器/截图/远端仍待父任务。
最终组合exact `npm run ci`：345通过、0失败/跳过；ESLint、前后端TypeScript、Vite、实际后端SQLite/HTML启动全部通过。设备预览即使history包含需要参数标记也只访问review，不读transfer。安全文件检查另行完成。8849未启动，等待父任务原生验收。

- 客户键跨看板：[真实 Chromium 1440/1366/375、精确20行、会话隔离、缺失和撤权拒绝](docs/screenshots/2026-11-17/next/customer-parameter/README.md)；组合 CI 345项通过。

## UI5-07 个人纯样式交换候选
实际React导入检查/取消/确认/导出与严格安全schema回归，原有模板隔离/应用撤销继续执行；纯合成夹具8850和合法/拒绝JSON就绪。浏览器截图、实际下载和远端门禁尚待根任务。见 docs/ui-style-transfer.md。

UI5-07 最终 npm run ci：343通过，0失败/跳过；ESLint、双端TypeScript、Vite、原生SQLite后端及静态资产启动均通过。未推送，真实浏览器和下载未伪称通过。

UI5-07 合并基线639e67b（跨看板证据）后最终npm run ci：348通过，0失败/跳过，完整lint/双端类型/Vite/原生后端SQLite资产启动通过。样式schema/React实现与冻结候选一致；8850合成夹具和合法/拒绝JSON复验通过，未启动服务或推送。

- 个人样式交换：[实际文件、下载回读、前后外观、账号隔离和Chromium三尺寸](docs/screenshots/2026-11-17/next/style-transfer/README.md)；组合 CI 348项通过。
## CH-08 两阶段桑基（本地候选）
- 原基线完整 `npm run ci`：347通过、0失败、0跳过；包括真实Fastify/SQLite保存发布/ACL/聚合、真实ECharts SVG及运行时启动。
- 夹具8853生成并实际查询：正边15/20/30，略去4组；没有伪造外部数据库兼容测试。
- 真实浏览器截图与GitHub远端门禁尚待根任务执行。
- 组合样式交换证据基线 a9c334c 后完整重跑：350通过、0失败、0跳过；lint、双端类型、Vite构建、运行时启动全部通过；文件策略613通过。合成8853夹具已重新生成，原夹具保留备份。

- 两阶段桑基图：[真实 Chromium 1440/1366/375、3条合65、单边双字段联动和权限](docs/screenshots/2026-11-17/next/sankey/README.md)；组合CI 350项通过。

## UI-F01 · 工作区设计系统首批

- ESLint、TypeScript（双端）、生产 Vite 构建、Fastify/SQLite 启动与静态资源、完整单元与本地集成 353 通过 / 0 失败 / 0 跳过。新增 3 项键盘导航测试（空表、修饰键在事件层、输入移动键与列表边界策略）。
- 原生云端真实 Chromium 156.0.8078.79、实际合成 Fastify/SQLite，1440 / 1366 / 375 CSS px，前后无页面错误；实际验证跳过、键盘搜索、回焦点、双主题、密度及减少动画。 [截图和复现](docs/screenshots/2026-11-17/ui-foundation/README.md)。
- [同环境生产构建体积](docs/ui-build-measurement.md)：与基线相比，JS +810 原始/+320 gzip 字节；CSS +1,966 原始/+402 gzip 字节。确实改动产品界面；不是首屏性能测试。
- 未验证屏幕阅读器、其他浏览器或数据库兼容性；无障碍不能以此标为整体通过。后续 Playwright+axe 与 Storybook 分开验收。


## UI5-08 草稿保存竞争恢复候选
真实Fastify/SQLite保存竞争、权限/强制范围/数据源/角色/会话及发布拒绝；实际React hook一次恢复与取消边界。原生延迟夹具8852就绪，真实截图和远端待根验收。见 docs/ui-draft-query-recovery.md。

UI5-08 独立基线a9c334c完整CI352通过；rebase桑基证据cbd5f63后完整CI354通过、0失败/跳过，lint/双端类型/Vite/原生SQLite后端及静态资产启动通过。权限+rev同发与会话失效均实测拒绝，原生浏览器尚待根任务。

UI5-08原生终端运行真实Chromium/Fastify/SQLite，实际UI应用样式与原autosave产生409 draft_revision_changed→一次新授权请求200，卡片与明细均恢复，计数3000；保存颜色核对、已发布快照未改。原生四项负例/有界hook测试通过。[真实截图与时序](docs/screenshots/2026-11-17/next/draft-recovery/README.md)，没有声称远端发布或375验收。

UI5-08 最新视觉候选整合：以 d5073d832e641a19408bca7c1748b8919333bb22 建独立工作区，仅移植已验恢复源代码/测试和旧基线实拍证据，保留新UI工具及文档历史。独立 npm ci --offline 安装锁定450包（无共享node_modules），完整 npm run ci 364通过、0失败/跳过；lint/双端类型/Vite/原生SQLite及静态资产通过。旧三张截图只证明原0566519基线，不替代此整合基线浏览器复验。新独立8854合成真SQLite延迟夹具与原生脚本已准备，当前视觉/axe/Storybook/截图golden未在此整合候选重跑；未推送或晋升dev/main。

UI5-08 新视觉整合精确36b13caca原生复验通过：真实Chromium/Fastify/SQLite，受控保存10.426s、双视觉409在13.656/13.668s、各一次新授权200在17.803/17.806s；应用后无人工刷新，发布快照不变。原生4项定向/拒绝测试通过；既有全量364通过。新增[三张实拍与边界](docs/screenshots/2026-11-17/next/draft-recovery-integration/README.md)；本归档不改运行时，远端及视觉8fc6de7精确门禁仍待。
## CH-09 箱线图（本地候选）
- 完整 `npm run ci`：353通过、0失败、0跳过；ESLint、双端类型、Vite构建与实际Fastify/SQLite/构建资源启动通过。
- 三项新增测试覆盖授权精确频数/重复样本/三限界/字段拒绝/查询中撤权/summary-only、独立R7和实际ECharts SVG；类型字符串包装仅为模拟，不当真实外部数据库兼容结果。
- `.tmp/boxplot-review` 8855合成夹具实际查询核实A=[1,1,1.5,2,2,6,1]；服务未启动，真实浏览器和远端门禁仍待根任务。
- 原生门禁发现C全等箱为细线难命中，新增真实可见分组按钮支持鼠标/Enter，不伪造箱高，D无效组排除。完整重跑354通过0失败0跳过；新增回归验证全5统计原样与合法选择。修改后真实浏览器需重新验收。
- 修复后代码 efeb3592 实际原生Chromium完整通过：1440/1366/375、A/B真指针6/3、C按钮鼠标及Enter2、清回11、无分组11、登录完成后部门可见仅sales且箱图查询404，pageerror0。像素检查与压缩证据见 [README](docs/screenshots/2026-11-17/next/boxplot/README.md)。375仍小尺寸固定画布，不当作移动体验已完成。浏览器作者编辑流程不在本次脚本内，保存发布由自动化验证；GitHub/dev待门禁。

## CH-09 与当前UI/草稿恢复基线集成（待原生复验）
- 在独立工作区从18ddc552组合已原生验证的箱线候选，保留当前EChart同步策略与seed的显式输出目录能力；统计、权限、C组原生控制未扩大或改变。
- 使用与该基线一致的已安装依赖缓存后完整 `npm run ci`：368通过、0失败、0跳过，lint/双端类型/Vite构建及真实后端SQLite启动通过。初次旧依赖缓存缺Storybook类型的失败没有算通过。
- 新CLI `--boxplot .tmp/boxplot-integration-review` 在空目录实际生成并对账；8855未启动，新原生runner拒绝占用并只停止自身PID。旧efeb3592截图仍是历史证据，组合后实拍须根任务另验，不自动沿用为新SHA成功。
- 当前集成代码296e998已由根任务原生完整复验：独立SQLite频数与摘要、1440/1366/375、A/B指针6/3、C鼠标/Enter2、D空组不伪造、清除11、未分组11、已登录部门箱线404及pageerror0全部通过。当前6张实拍及白名单来源摘要已更新；自动化仍为同runtime的368通过。没有把旧efeb截图当新版本证据，也未宣称GitHub/dev发布。

## 2026-11-18 · Synthetic manufacturing credential migration

- `npm run ci`: 382 passed, zero failures/skips. Lint, typechecks, build and real Fastify assets/SQLite runtime passed. Manufacturing load test with fresh viewer credentials: 2,300 successful dashboard loads.
- Node Playwright on native Chromium at 1440/1366/375: 40 passed, two intentional non-desktop skips for the authoring-only smoke case. Python Playwright: six existing browser flows ran and passed, including shipped login, viewer, datasource/model, initial workspace and keyboard/filter checks. [Screenshots and provenance](docs/screenshots/2026-11-18/random-fixture-credentials/README.md).
- `picomatch@4.0.7` is dev-only in the lockfile but the full high/critical audit remains mandatory. Local registry requests did not complete; prior hosted audit failure remains a release hold. No official pixel comparison or external database regression pass claimed here. No production credentials or data were used.

## 2026-11-18 · 纺织查看端凭据轮换

- 本地 CI 383 项通过。两个隔离预览均通过真实 HTTP 登录、重跑后旧密码及旧会话 401、三项发布菜单及筛选取数验证。壳内 Chromium 在首次导航前因套接字权限终止，桌面实拍待复核。[命令、结果与截图目录](docs/screenshots/2026-11-18/next/textile-viewer-credentials/README.md)

- Parent native Chromium 156.0.8078.79 rerun: actual login, menu selection and both published dashboard filter flows passed at 1440 × 1000. Three genuine screenshots archived; no page/API error in either scoped browser flow. No external database or official visual pixel-comparison assertion is added.

## 2026-11-18 · 智能分析授权与草稿预览

- 本地 CI 383 项通过，0 失败、0 跳过。独立 Playwright HTTP 用例在真实临时 SQLite 上验证三个账号角色、设计者的分析、草稿写入和撤销、11 个按月预览结果、完整发布快照。受限壳内 Chromium 首启受阻后，云桌面原生 Chromium 156.0.8078.79 三尺寸共 9 项通过，0 跳过，完成管理员手动刷新、受限设计者零公共列请求、真实草稿预览与撤销，及六张截图。[数据、命令与浏览器门禁](docs/screenshots/2026-11-18/next/smart-analysis-scope/README.md)

## 2026-11-18 · P0 工作区密度

- `npm run ci` 通过，涵盖 ESLint、服务端与 Web 类型检查、生产前端构建、385 项本地测试，以及真实后端 SQLite 就绪与静态资源检查。`npm test` 通过 385 项，33 项专用 PostgreSQL、MySQL、SQL Server 实例测试按配置跳过。
- Chromium 156 连接临时 SQLite 实例，基线三尺寸 3 项通过，本次专项 6 项通过。全量 `test:ui` 64 项通过，2 项是既定的仅 1440 px 创作测试在其他尺寸的跳过。两套 Python 浏览器回归共 12 项检查通过。Storybook 类型和构建通过，4 项浏览器测试与静态服务单测通过。
- 两个桌面尺寸的画布客户区均增宽 74 px、增高 58 px。原始 PNG、变换矩阵、双轴拟合值、跨标签页偏好、草稿几何与发布快照核对见[实测记录](docs/screenshots/2026-11-18/next/work-area-density/README.md)。
- 原有 `npm run audit:dependencies` 返回 1，报告 13 个 high，涉及 picomatch。官方逐像素比较命令已执行，两个用例在启动浏览器时终止。本机为 Debian 13／系统 Chromium 156，缺少基准要求的 Ubuntu 24.04／Playwright Chromium 159 环境。发布门禁仍待满足。

- 执行：本任务由 Codex 云端实现并执行验证（请求 GPT-6.2 Astra、最大推理、标准速度，运行端未单独提供模型遥测）；Dot 复核关键截图、日志和提交内容并进行 GitHub 交付。未另调用 Work 或购买额外 Credits。

## 2026-11-18 · 组件库到图表字段绑定

- ESLint、服务端和 Web 类型检查、生产构建、SQLite 与静态资源运行时检查分别通过。`npm run test:ci` 通过 386 项，0 跳过。`npm test` 通过 386 项，另有 33 项外部数据库实例测试按配置跳过。
- 只读基线在 375 px 复现了键盘插入图表后焦点落到 `body`。本版焦点进入「X 轴 · 选择字段」，1440 和 1366 px 仍在组件库图块。基线与本版专项各通过 3 项。全量 Chromium 通过 67 项，既有仅 1440 px 的创作用例在其他两个尺寸跳过。两套 Python 浏览器回归分别通过 7 和 5 项。Storybook 类型与构建通过，静态服务测试 1 项、浏览器测试 4 项通过。
- 真实 SQLite 的销售订单状态分组与保存重开后的三个柱形提示逐项相符，已完成 2,509，待交付 418，已取消 73。三尺寸覆盖实际绑定、聚合、样式、撤销、自动保存、重新打开和设备预览。[实拍与查询](docs/screenshots/2026-11-18/next/chart-authoring/README.md)
- 完整 `npm run audit:dependencies` 返回 1，`picomatch@4.0.7` 的依赖链共报告 13 个 high。官方 `npm run test:ui:visual` 返回 1，两项均在启动时缺少 Playwright 1255 浏览器。当前主机为 Debian 13，官方像素对比要求 Ubuntu 24.04 与 Chromium 159.0.8154.6，像素结果待验证。
- 执行：Codex 云端完成实现与浏览器验证（请求 GPT-6.2 Astra、最大推理、标准速度）；Dot 复核改动、证据和 GitHub 交付。未另调用 Work 或购买额外 Credits。


## 2026-11-18 · CH-10 状态卡

- `npm run ci` 通过 ESLint、服务端与 Web TypeScript、生产构建、388 项本地测试、SQLite 就绪和静态资源检查。另跑 `npm test` 通过 388 项，33 项外部数据库实例测试按配置跳过。
- 真实 Chromium 156.0.8078.79 在 1440、1366、375 px 的专项共 3 项通过。全量浏览器回归 70 项通过，既有的仅 1440 px 创作冒烟用例在另两个尺寸跳过。Python 浏览器回归 7 项检查通过。Storybook 类型、构建、静态服务单测和 4 项目录浏览器测试通过，产物索引含状态卡的 5 个示例。
- 专项从组件库插入，核对有序规则的撤销与重做、保存重开、独立发布和授权读者。固定 2026-01-01 快照后，真实 SQLite 库存为 1,069、928 和 0 件，空集显示「无数据」。字段或页面被拒绝时返回 HTTP 404。11 张原始截图与散列均已核对。[实拍、SQL 和运行环境](docs/screenshots/2026-11-18/next/status-card/README.md)
- `npm run audit:dependencies` 返回 1，picomatch 依赖链仍报告 13 项 high。正式像素比较两项均在启动时缺少锁定的 Chromium 159。请求的 Chromium 160 系列也未在本机安装。AI 分支交付不等同 dev 晋升，后者仍待全部门禁。本次通过 Dot 云端 Codex 执行，请求 GPT-6.2 Astra / max，标准额度。会话未提供实际模型与推理档位标识，未发起额外 Credits 购买。

## 2026-11-18 · 页面与图层定位

- 基线 Chromium 在 1440 × 900、1366 × 768、375 × 812 均选中了跨页订单卡和同组卡片，但订单卡仍在视口外。修复后的 9 项专项全部通过，覆盖鼠标、Enter、空格、焦点、双轴与单轴溢出、筛选面板、120% 缩放和适应窗口。独立 SQLite 订单数为 3,000，与草稿和发布查询一致。定位后草稿、版本和发布内容逐项相等，移动后撤销与重开也已验证。[七张原始截图与视口测量](docs/screenshots/2026-11-18/next/outline-reveal/README.md)
- `npm run ci` 通过 ESLint、服务端与 Web 类型检查、构建、388 项本地测试及运行时就绪检查。`npm test` 通过 388 项，按配置跳过 33 项专用外库测试。标准单 worker Chromium 全套通过 85 项，既有的桌面限定用例跳过 2 项。额外三 worker 并行运行时，1366 px 的既有跨看板按钮用例在身份切换时记录过一次 HTTP 401，在上述标准全套复核中通过。Python 默认与组件库浏览器检查分别通过 7 项和 6 项。Storybook 类型、构建、1 项静态服务测试与 4 项浏览器用例通过。
- `npm run audit:dependencies` 返回 1，锁文件中的 picomatch 依赖链报告 13 项 high。正式像素用例均在启动时缺少锁定的 Chromium 159.0.8154.6 headless shell。本机为 Debian 13，项目正式基线要求 Ubuntu 24.04。本次交互及实拍使用系统 Chromium 156.0.8078.79。

## 2026-11-18 · P1 新增交互按钮传递跨看板参数

- 在基线 `3bef2d1` 独立构建后，1440 px 实测复现了选择参数动作却自动保存为空页面跳转的错误。修复后的专项在 1440 × 900、1366 × 768、375 × 812 各通过 2 项。新建按钮的五项外观、空白草稿、授权绑定、保存重开和显式发布均已核对。两个预览入口的参数准备请求为零。[九张实拍与逐行 SQL 核对](docs/screenshots/2026-11-18/next/button-parameter-authoring/README.md)
- 三个尺寸上，合成读者点击本次新建的按钮后均看到客户 1 的 20 笔订单。订单号、客户号、部门号逐行符合独立只读 SQLite 查询，目标 URL 仅含报告路径。未完整配置的按钮无法执行，无参数跨看板与同看板对照分别得到 1,968 与 991 笔。全量浏览器也覆盖夹具原有的带参按钮。
- 使用与基线锁文件一致的已安装依赖副本。`npm run ci` 通过 ESLint、服务端与 Web 类型检查、构建、388 项本地测试及真实服务就绪检查。另跑 `npm test` 通过 388 项，专用外库测试按配置跳过 33 项。全量 Chromium 通过 76 项，既有的桌面限定用例跳过 2 项。Python 浏览器回归通过 7 项检查。Storybook 类型、构建、静态服务单测及 4 项浏览器用例通过。
- `npm run audit:dependencies` 返回 1，含开发依赖的完整审计仍报告 picomatch 链上的 13 项 high。正式像素门禁两项均在 Chromium 1255 headless shell 启动前失败。此主机为 Debian 13，正式基线要求 Ubuntu 24.04 与 Chromium 159.0.8154.6，交互验收使用系统 Chromium 156.0.8078.79。

### 交互按钮属性面板宽度复核

- 上节全量 Chromium 的 76 项通过、2 项跳过及全量服务端结果对应 `f34ddf1`。本轮重新通过 ESLint、服务端与 Web 类型检查、生产构建，以及三个视口的 9 项 Chromium 专项，0 失败、0 跳过。每个尺寸覆盖新建按钮的保存、预览、发布和 20 行 SQL 核对，另覆盖未完整配置、无参和同看板操作，以及预置带参按钮。
- 新布局消除了 1440 px 基线实测的 137 px 水平溢出。三尺寸的所有动作控件均在面板内，完整受理名称显示两行，Tab 可见聚焦。[面板测量与更新后的三张实拍](docs/screenshots/2026-11-18/next/button-parameter-authoring/README.md#按钮属性面板宽度复核)

## 2026-11-18 · P1 饼图与环形图键盘联动

- 在精确基线 `f34ddf12` 的独立构建上，1440 × 900、1366 × 768、375 × 812 的真实读者均无法用 Tab 从环形图选择地区。改后专项 6 项通过。每个图只有一个筛选入口，选择、加选、清除、Escape 和重新取数后的焦点均已实测。
- 事业部读者可见 991 笔订单。键盘选择华东为 196 笔，加选西南为 385 笔，空白地区为 74 笔，清除后恢复 991 笔。鼠标点击同一扇区也得到 196 笔。三个视口的订单卡及每行订单号、客户和数量均与独立只读 SQLite 查询一致。手机单列、恢复原画布、隐藏图例与实际 2560 × 1920 PNG 导出均已验证。[前后实拍、导出及测量记录](docs/screenshots/2026-11-18/next/pie-keyboard-linkage/README.md)
- `npm run ci` 通过 ESLint、服务端与前端类型检查、生产构建、391 项测试、真实 SQLite 服务就绪和静态资源检查。另跑 `npm test` 通过 391 项，专用外库测试按配置跳过 33 项。Storybook 类型与构建、静态服务测试和 4 项目录浏览器用例通过。Python 浏览器回归通过 7 项检查。
- 全量 `npm run test:ui` 按仓库默认的单个工作进程运行，82 项通过。既有的仅桌面创作冒烟用例在其余两个尺寸跳过。此前另一次双进程运行的 6 项饼图专项全部通过，手机状态卡权限用例因两个控制台 HTTP 404 失败。该用例在默认全量复跑中通过。
- 完整依赖审计返回 1，原锁文件中的 picomatch 依赖链仍报告 13 项高危。官方视觉门禁在两项用例启动时均找不到 Playwright 1255 的 Chromium。此主机是 Debian 13，交互实拍使用 Chromium 156.0.8078.79，官方像素对比须在 Ubuntu 24.04 和 Chromium 159.0.8154.6 上运行。这两项门禁仍待通过。

