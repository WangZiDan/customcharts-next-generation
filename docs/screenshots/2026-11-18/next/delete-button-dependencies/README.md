# 删除组件前，先看哪些按钮会失去来源或目标

删掉切片器，「检查客户参数按钮」仍在画布上，却再也取不到参数。删掉明细表，「检查明细导出按钮」也会留下来，却没有表可以导出。旧版直到查看按钮配置才显示「需重新核对」。现在，删除前会先列出仍会保留的、受影响的本页可见按钮，并写明它失去的是哪个组件。默认焦点在「取消」；只有选择「仍然删除」才会更改草稿。

## 三种视口的实拍对照

下列 12 张 PNG 是托管 Chromium 的完整视口原图，只改了文件名。表中「旧版」是**删除已经保存之后**的按钮检查，不是未触发操作的画面；「恢复」是候选版确认删除、撤销、重做、再次撤销并刷新页面之后的状态。

| 视口与主要删除入口 | 旧版：删除后才发现 | 新版：参数按钮失去来源切片器 | 新版：Excel 按钮失去目标明细表 | 撤销、刷新：原按钮「配置已齐」 |
| --- | --- | --- | --- | --- |
| 1440 × 900，画布右键菜单 | [参数来源不可用](1440-parameter-legacy-stale.png) | [检查客户参数按钮](1440-parameter-warning.png) | [检查明细导出按钮](1440-excel-warning.png) | [原参数来源恢复](1440-parameter-restored.png) |
| 1366 × 768，工具栏 | [Excel 目标不可用](1366-excel-legacy-stale.png) | [检查客户参数按钮](1366-parameter-warning.png) | [检查明细导出按钮](1366-excel-warning.png) | [原目标明细表恢复](1366-excel-restored.png) |
| 375 × 812，Delete 键 | [参数来源不可用](375-parameter-legacy-stale.png) | [检查客户参数按钮](375-parameter-warning.png) | [手机上的完整导出提醒](375-excel-warning.png) | [原参数来源恢复](375-parameter-restored.png) |

## 实际验证了什么

- 隔离的 Fastify 和 SQLite 中，两种按钮在三个视口各走一遍。每次确认框均只列出 **1 个**受影响的本页按钮；不会列出同页无关按钮、别页按钮或跨看板的内部标识。测试特意让别页出现同名图层，并核对当前实际选中的组件 ID。未被引用的组件可以直接删除；全选本页并连同依赖按钮一起删，也不弹这个确认框。
- 每个场景分别按 Esc，以及在默认的「取消」上按 Enter；草稿保存请求均为 **0 次**，SQLite 保持原值，撤销仍不可用。明确确认则只产生 **1 次**保存；数据库里的完整草稿与「只移除选中组件」的预期对象完全相同。保留的按钮原配置未被自动清空或重绑，界面改为「需重新核对」。一次撤销恢复原草稿；重做再次删除，再撤销、刷新后，两个按钮都回到「配置已齐」。刷新检查的是**撤销后**的状态，不把权限过滤过的回读结果当作原始存储。
- 独立只读账号访问该编辑草稿、尝试写入都得到 **HTTP 403**，看不到删除控件。整个流程未触发参数跳转、刷新操作、发布、导出查询或下载；既有发布快照和权限策略未变。测试使用临时账号和合成数据，未执行实际按钮动作。
- 桌面两个确认框均为 **460 × 286.52 CSS px**；375 px 宽的确认框为 **327 × 321.05 CSS px**，左右各留 24 px，「取消」与「仍然删除」均完整可见。六个场景、36 个画面中的指定控件均在视口内，中心及四个内侧点均可命中；页根和对应面板横向溢出均为 **0 px**。这是浏览器视口实测，不是真机认证。

## 来源与复现

[托管 Chromium 专项：44372371141 / 135042317820](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44372371141/job/135042317820) 构建了两份独立源码：

- 旧版 `27b07d2aa8aa1700ce1d0b50fae3aa0acdcf10de`：**6/6**（53.7 秒）复现了不提示就删除的旧行为，不表示旧版有此保护。
- 候选 `af8753d1e0f7a40f33d48aad3325bba54d418f2b`，树 `96a115228b9f17b1f2959786f6acfaf84946dbb0`：**12/12**（3.3 分钟），其中 6 项是本次删除保护，另 6 项是已有的图表改型按钮依赖回归。[同一提交的构建和集成](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44372371128/job/135042319158)另有 **421/421** 项 Node 测试通过，0 失败、0 跳过。这些数字不等同于全量浏览器或生产验证。

[完整原始证据包 14459857204](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44372371141/artifacts/14459857204)：7,061,298 字节；ZIP SHA-256 为 `426b6a96685c4b6580b2045c969cad7ac4ce0d8076858764eba967b7b70bbeac`。已验证包内清单的 114 条摘要：共 54 张 PNG 与 60 份 JSON，其中本项为 36 张截图、36 份对应几何记录、6 份用例结果，其余属于已有改型回归。包内清单自身的 SHA-256 为 `5364eb1c8fe4b2a166172ef6c030cde64375550e02acbb69a13687c8876d5808`。[逐图来源、摘要、坐标和六个用例结果](measurements.json)；在本目录运行 `sha256sum -c SHA256SUMS` 可核对[本地文件摘要](SHA256SUMS)。

复现候选：`npm run test:ui -- delete-button-dependencies.spec.mjs chart-button-dependencies.spec.mjs --reporter=list`。重现旧版时，独立构建上述旧版，仅复制候选的 `scripts/ui-tests/delete-button-dependencies.spec.mjs` 测试脚本，运行 `CC_DELETE_BUTTON_CAPTURE=baseline npm run test:ui -- delete-button-dependencies.spec.mjs --grep baseline --reporter=list`。
