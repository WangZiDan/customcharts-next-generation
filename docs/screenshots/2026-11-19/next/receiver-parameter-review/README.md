# 跨看板跳转：替换或清除本页受理字段

原来编辑者把“销售订单 / customer_id”换成同为数值的“销售订单 / department_id”，或改选“不受理参数”，草稿都会直接保存。现在替换、清除已有字段会先说明后果。两字段同为数字并不意味着它们代表同一项业务；提示不搜索或列出其他来源看板。首次为未配置的页面指定字段仍直接保存。

| 实际 Chromium 视口 | 旧版：直接保存 | 新版：更换同类型字段 | 新版：清除 | 新版：恢复原字段并重新加载 |
| --- | --- | --- | --- | --- |
| 1440 × 900 | [直接替换](1440-baseline-silent-replacement.png) | [替换前提示](1440-same-type-receiver-warning.png) | [清除前提示](1440-receiver-removal-warning.png) | [恢复后](1440-receiver-restored.png) |
| 1366 × 900 | [直接清除](1366-baseline-silent-removal.png) | [替换前提示](1366-same-type-receiver-warning.png) | [清除前提示](1366-receiver-removal-warning.png) | [恢复后](1366-receiver-restored.png) |
| 375 × 812 | [直接替换](375-baseline-silent-replacement.png) | [替换前提示](375-same-type-receiver-warning.png) | [清除前提示](375-receiver-removal-warning.png) | [恢复后](375-receiver-restored.png) |

**证据来源。** [专项验收及日志](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44437993524/job/135271565252) 从同一批隔离的自有 Fastify / SQLite 夹具运行候选和基线。候选 [885dbdc](https://github.com/WangZiDan/customcharts-next-generation/commit/885dbdc4b6fde99c27be410660741f5fa9ccab62) 的完整提交是 `885dbdc4b6fde99c27be410660741f5fa9ccab62`，Git 树 `4be19a9ad67ae981bdc4474a5b63c67184c1f7df`；基线 [62b0f2b](https://github.com/WangZiDan/customcharts-next-generation/commit/62b0f2b4ace6318496cf60875827ec58363ba389) 的完整提交是 `62b0f2b4ace6318496cf60875827ec58363ba389`。旧图来自实际构建的基线，不是移除弹窗后拍摄的候选图。

- 专项候选 12/12（每个宽度各 4 项：受理字段、切片器来源字段及两种复制按钮引用），旧版对照 3/3。每个候选宽度都以真实键盘方向键打开受理字段提示，初始焦点在“取消”；按 Esc 焦点回到字段，原值未变，草稿写入 0 次。也覆盖从另一个控件持有焦点时触发字段变更的情况。
- 明确确认替换后，草稿共写 1 次；一次撤销恢复原字段，累计 2 次。打开清除提示再取消仍是 2 次；确认清除后累计 3 次；从无字段恢复为原字段累计 4 次。重载后，草稿与起点一致。整个流程没有发布或参数跳转请求。
- 独立只读 SQLite 对照：所有看板权限记录未变；目的看板的已发布快照、发布版本与时间、模型、可见性、查看者和导出设置未变；其他看板整行未变。截图只使用合成数据。
- 两个桌面视口的提示宽 460 px；手机为 327 px，左右各 24 px。全部 15 组记录中目标区域五点命中测试均通过，可视区和面板水平溢出均为 0 px。截图记录界面状态；草稿写入和权限不变结论来自测试断言，不是由画面推断。
- [源码验证、构建及原生测试](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44437993378/job/135271565586)：443/443，101 个原生测试文件；[依赖审计](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44437993378/job/135271565152)通过。[仓库历史扫描](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44437993330/job/135271565161)失败。专项成功不等于所有门禁均通过。
- [全量浏览器回归](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44437993352/job/135271564980)：待验收。[候选全量运行](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44437993352/job/135271564980) 在 35 分钟作业上限被取消：日志列出 184 项通过、4 项按既有条件跳过，未报断言失败；剩余 4 项及像素基线未执行完。[下一次重跑](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44443450133)未分配运行器，实际执行 0 项。后续改在已授权环境验证，不使用托管 Actions。

**原图与校验。** [完整归档 14489757176](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44437993524/artifacts/14489757176) 为 2,418,157 字节；SHA-256 为 `e552520f78dd7880b468b14f5ebf0e58d265541c149dcd452bc2939309373e31`。已校验 ZIP、来源提交/树、30 份内部文件哈希。归档含 15 张浏览器原始 PNG（旧版 6、新版 9），每张配 1 份原始几何 JSON。此目录保留其中 12 张（旧版 3、新版全部 9），仅改文件名，未裁剪或重编码。旧版 1440 与 375 的直接清除、1366 的直接替换只放在完整归档内。[全 15 组尺寸、几何及各自原始路径/哈希](measurements.json)；[本目录 12 张 PNG 校验和](SHA256SUMS)。
