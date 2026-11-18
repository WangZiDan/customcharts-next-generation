# 改图表类型前，先看哪些按钮会受影响

「客户编号」这个字段还在，不代表按钮还能用它。把来源切片器改成表格，跨看板参数按钮就不能再从它取值；把 Excel 按钮指向的明细表改成切片器，也就没有了原导出对象。旧版会直接切换，新版先点名本页受影响的按钮，说明要改选什么。默认焦点在「取消」；选「仍然更改」只转换对象，不替作者改写按钮。

**三种尺寸，同一次选择。** 每幅图都是完整浏览器视口，未裁切。旧版示例均取自实际选择目标类型后，并非弹窗出现前的截屏。

| 视口 | 跨看板参数：来源切片器 → 表格 | Excel：目标明细表 → 切片器 |
| --- | --- | --- |
| 1440 × 900 | [点名受影响的参数按钮](parameter-review-1440.png) | [旧：直接切换](excel-before-unguarded-1440.png) ／ [新：先核对](excel-review-1440.png) |
| 1366 × 768 | [参数按钮确认框](parameter-review-1366.png) | [导出按钮确认框](excel-review-1366.png) |
| 375 × 812 | [旧：直接切换](parameter-before-unguarded-375.png) ／ [新：先核对](parameter-review-375.png) | [手机上完整的导出提醒](excel-review-375.png) |

**确认之后还能撤销。** 两种按钮在同一次编辑会话中均从「配置已齐」变为「需重新核对」，撤销后恢复为「配置已齐」。可在图中对照原选项与恢复后的名称：

- 跨看板参数，375 px：[改型后来源不可用](parameter-confirmed-stale-375.png) ／ [撤销后恢复原来源、受理页和字段](parameter-undo-restored-375.png)。
- Excel，1366 px：[改型后目标明细表不可用](excel-confirmed-stale-1366.png) ／ [撤销后恢复原明细表](excel-undo-restored-1366.png)。

## 浏览器和存储复核

- 在三个视口分别测试两类按钮。六次独立合成场景中，每个确认框只列出实际受影响的 **1 个本页按钮**。不列不相关按钮或其他页面信息，也没有把跨看板受理页的内部标识放入提示。当前页还有一个未被按钮引用的组件；尽管别页存在相同 ID 且有按钮指向它，修改当前页的这个组件仍可直接切换，不会误报。
- 两个场景都完整保留了字段 `sales_orders.customer_id`、绑定 ID `w93` 和原始粒度。表格与切片器的字段槽名不同；从表格改成切片器时，未聚合是切片器字段的默认语义，不保留表格显式的 `agg: none`。不是丢了字段，而是按钮需要的对象类型变了。
- 每个场景分别按 Esc 和在「取消」上按 Enter，均无保存请求，草稿、发布记录、权限策略不变。明确确认后，转换产生 **1 次**草稿写入，SQLite 中的原按钮动作不变；再撤销 **1 次**，完整草稿恢复原值。整个编辑流程没有触发参数跳转、发布、导出查询、下载或站外请求。对 Excel 操作核对的是原始 SQLite 草稿，不把按权限过滤后的草稿回读结果当成原始存储。没有更改发布快照、运行时权限或授权数据范围。
- 两类确认框在 1440 和 1366 px 宽时均为 **460 × 286.52 CSS px**；在 375 px 宽时均为 **327 × 302.20 CSS px**，左右各留 24 px，取消与确认按钮完整可见。专项 36 份控件或弹窗测量全部通过中央及四个内侧点的命中检查；页根和相应面板／弹窗正文横向溢出均为 **0 px**。这是托管 Chromium 的视口实测，不是真机认证。

## 来源与复现

[托管专项作业](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44361438563/job/135003604007)：独立构建的基线 `9e826258b212210d2942601cc8d204295f4fc587` 已有字段丢失确认，但无本页按钮依赖提醒；本次基线实测 **6/6**（50.3 秒）。候选 `27b07d2aa8aa1700ce1d0b50fae3aa0acdcf10de`，树 `14c61c4dcfb2db0d4f0eca459d8aab0c13fc6063`，**9/9**（2.3 分钟）：以上 6 项，以及原有字段丢失回归在三种视口各 1 项。两类专项均使用隔离的 Fastify、SQLite 和每次生成的合成测试凭据。

[完整证据包 14455541193](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44361438563/artifacts/14455541193)为 5,078,112 字节，SHA-256 为 `17b8bfda5f43b6374979859c4226ec2bee853692c8b764189d7709558316733c`。已核对 81 条文件摘要（36 张本项原图、36 组对应几何记录、6 份分场景结果、3 张既有字段回归的起始原图）以及 3 份源码标识。本目录的 12 张 PNG 直接取自其中，只改文件名。[逐图来源、摘要、坐标及六个用例结果](measurements.json)；在本目录运行 `sha256sum -c SHA256SUMS` 可核对[原图摘要](SHA256SUMS)。

候选运行 `npm run test:ui -- chart-button-dependencies.spec.mjs chart-conversion-guard.spec.mjs`。重现旧行为时，另行构建基线，只复制[本次依赖专项脚本](../../../../../scripts/ui-tests/chart-button-dependencies.spec.mjs)，运行 `CC_CHART_BUTTON_CAPTURE=baseline npm run test:ui -- chart-button-dependencies.spec.mjs`。
