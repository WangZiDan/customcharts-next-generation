# 参数来源字段变更：真实运行截图

这 12 张 PNG 均来自隔离的合成验收数据、真实 Chromium 运行，直接复制原始文件，未裁切、重绘、标注或美化。不是业务客户数据，也不是设计稿。

## 对比内容

- `baseline-1440/375-baseline-unreviewed-removal.png`：旧版直接清空来源字段，没有编辑前提示。
- `baseline-1440/375-baseline-unreviewed-replacement.png`：旧版将客户字段替换为部门字段，没有提示参数含义变化。
- `candidate-*-field-removal-review.png`：移除前显示原字段、未绑定的新状态及受影响按钮名称。
- `candidate-*-same-type-field-review.png`：同为数字的不同字段也提示含义变化，不只检查类型。
- `candidate-*-text-field-review.png`：客户编号改为客户名称时提示影响。

候选弹窗明确保留“取消”，说明只修改草稿、不执行按钮、不更改已发布版本且可一步撤销。截图中默认取消按钮有焦点环；JSON 的 `focused=false` 仅表示被测弹窗容器本身不是焦点，不代表取消按钮没有焦点。

## 来源与校验

- 基线：`af8753d1e0f7a40f33d48aad3325bba54d418f2b`
- 候选：`541589eb8698a7cce372fe6e6a2f0310f02c81aa`
- 候选源码树：`94a8b7b60f571f8941bf8c73954e06c1444eefde`
- 原始 ZIP SHA-256：`d3add31f1281ded5ac924f2c2af13b9eff6774af347d197b8e6481e600e3f043`
- 主线程提供的 artifact / job：`14464815243` / `135071222710`。两项不在 ZIP 内重复记录，未把它们当成嵌入清单验证结果。

已验证 ZIP 无绝对/越界路径、重复路径或符号链接；42 项清单哈希全部匹配。3 个身份文本与指定提交/源码树完全相符（它们不在原始逐文件清单内，由整个 ZIP 哈希覆盖）。原包包含 21 张 PNG、21 份几何 JSON；本图集精选 12 张。

## 尺寸与观察

桌面截图为 1440×900、1366×900；手机为 375×812。候选桌面弹窗 460×388.5 CSS px，手机弹窗 327×426.1875 CSS px，手机左右各保留 24 px。21 份原始几何记录均报告控件可见、页面横向溢出 0、面板横向溢出 0。已逐张查看本图集所有 PNG：字段、按钮名称、取消及确认操作可读，手机弹窗无裁切；手机背景编辑器仍为其既有抽屉布局。

`measurements.json` 保留精选图的原始测量、源文件映射与 PNG 哈希；`SHA256SUMS` 校验本目录除清单自身外的文件。

## 推荐四张附件

1. `baseline-1440-baseline-unreviewed-replacement.png`：旧版静默改变字段含义。
2. `candidate-1440-same-type-field-review.png`：新版桌面具名影响提示。
3. `candidate-375-field-removal-review.png`：手机删除字段提示。
4. `candidate-1440-text-field-review.png`：数字字段改为文本字段的另一真实场景。

## 测试范围

主线程已确认候选聚焦 Chromium 9 项（新增 3 项及删除依赖回归 6 项）、基线 3 项以及 426 项 CI 测试通过。本图集只核验其原始截图和测量，不独立替代运行日志，也不宣称仍在执行的全量浏览器回归已完成。未上传、发布或修改运行时代码。
