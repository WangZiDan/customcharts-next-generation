# 模型小地图：手机定位订单表时不再遮住字段

在 375 × 812 的浏览器里，用模型搜索定位到 `main.sales_orders`。过去右下角的 200 × 150 小地图覆盖画布的 **30.87%**，挡住了 6 个字段中 5 个的中心。[改前](before-located-375.png)与[改后](after-located-375.png)是同一张合成销售订单表：新版默认收起小地图，6 个字段的中心和四角附近的测试点全部可见、可命中。

需要看全图时，按「显示小地图」即可恢复拖动平移与滚轮缩放。[手机展开](toggled-375.png)后为 128 × 96，占此时画布的 12.36%；没有挡住字段中心，但仍会覆盖后三行的部分右侧区域。再按一次即可继续查看全部字段。按钮是 80 × 44，位于画布外，不会挤占搜索框或遮住工具按钮。桌面默认保留原来的 200 × 150 小地图。

| 视口 | 模型总览 | 搜索定位后 | 切换与还原 | 拖动和滚轮后 |
| --- | --- | --- | --- | --- |
| 1440 × 900 | [旧](before-overview-1440.png)／[新](after-overview-1440.png) | [旧](before-located-1440.png)／[新](after-located-1440.png) | [收起](toggled-1440.png)／[重新展开](restored-1440.png) | [平移与缩放](navigated-1440.png) |
| 1366 × 768 | [旧](before-overview-1366.png)／[新](after-overview-1366.png) | [旧](before-located-1366.png)／[新](after-located-1366.png) | [收起](toggled-1366.png)／[重新展开](restored-1366.png) | [平移与缩放](navigated-1366.png) |
| 375 × 812 | [旧](before-overview-375.png)／[新](after-overview-375.png) | [旧](before-located-375.png)／[新](after-located-375.png) | [展开](toggled-375.png)／[重新收起（完整证据包）](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44331688193#artifacts) | [平移与缩放](navigated-375.png) |

## 实测范围

大模型夹具共 16 张表、21 条关联。按 Tab 到按钮，用 Enter 和空格切换后，键盘焦点仍在按钮上；搜索词、选中表、画布视角和表的模型坐标 (930, 840) 都不变。实际在小地图上拖动时只平移视角，再滚动才改变缩放。375 与 1366 px 在同次打开中分别保留各自的选择，重新加载回到默认状态。6 表边界用例在三个视口均无小地图也无开关。

使用真实 Fastify、独占合成 SQLite 与每次随机生成的凭据。操作后等待超过保存防抖时间，未产生编辑写请求；SQLite 中完整报表行（含草稿、发布快照与版本）和授权策略行未变，也未新增撤销记录。

[托管 Chromium 专项作业](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44331688193/job/134897475875)：基线 `59f13a7bf96ccb195fb8d75ac660ba4fc983b98d` 3 项通过；候选 `408bcc424f6e2cdc8c33e8a6cc3f82a5ed420400` 6 项通过。候选树 `c9bdd57060bd092bbfe3e360479b18dafe418732` 含临时证据工作流；正式代码不含该工作流。证据包 `14440161842` 的 SHA-256 为 `9d955ad67ee5dab7271143458d670e6f23f9658a69e3973b9ac79063b8ad153d`。

托管证据包的 21 张 PNG 已逐张检查。下列索引归档其中 20 张；另 1 张手机重新收起原图仍在完整证据包。仓库原图仅重命名，未裁切或重编码。见[逐图几何测量与视角变化](measurements.json)、[PNG SHA-256](SHA256SUMS)及[专项脚本](../../../../../scripts/ui-tests/model-minimap.spec.mjs)。可在本目录运行 `sha256sum -c SHA256SUMS` 复核。
