# 复制后的按钮，仍然使用复制后的组件

复制一页带「导出本页客户明细」按钮的看板，作者通常希望它导出**副本页的明细表**，而不是原页的表。跨看板参数按钮也一样：复制后应读取副本里的切片器，但已经发布的接收看板和接收页不变。旧版给视觉对象分配了新 ID，却让按钮继续寻找原 ID。下面对照的是同一操作，不是用不同报表画面模拟前后效果。

## 三个视口的实拍

本目录只保留 12 张完整视口 PNG；全部直接取自托管 Chromium 原始证据包，未裁切、标注或重新编码。「旧版」均是**已复制并保存新页后**的按钮检查；「刷新后」是候选副本已保存并重新打开后，而不只是编辑器中的临时预览。

| 视口 | 复制页面：旧版与候选版 | 复制单个按钮或一组组件 |
| --- | --- | --- |
| 1440 × 900 | 参数：[旧版找不到本页来源](1440-parameter-page-copy-stale.png) ／ [新版已选副本切片器](1440-parameter-page-copy-ready.png) | Excel：[同页只粘按钮，保留原明细表](1440-excel-button-only-original-source.png) ／ [跨页带上整对，使用新明细表](1440-excel-cross-page-pair-ready.png) |
| 1366 × 768 | Excel：[旧版找不到本页目标](1366-excel-page-copy-stale.png) ／ [保存、刷新后目标仍正确](1366-excel-page-copy-reopened.png) | 参数：[同页复制选区](1366-parameter-selection-copy-ready.png) ／ [跨页复制后用新的切片器](1366-parameter-cross-page-pair-ready.png) |
| 375 × 812 | 参数：[旧版来源不可用](375-parameter-page-copy-stale.png) ／ [手机视口内的副本来源](375-parameter-page-copy-ready.png) | Excel：[只复制按钮，不会误绑到同 ID 的旧表](375-excel-cross-page-paste-rejected.png) ／ [连同目标表复制，粘贴成功](375-excel-cross-page-pair-ready.png) |

名字相同不代表是同一个组件，所以还逐个比较了 SQLite 草稿中的视觉对象 ID、按钮实际保存的引用，以及检查面板当前选择的值。六个场景均证实：

- **复制整页、复制选区及粘贴组合：**按钮与它引用的切片器或明细表一起复制时，按钮改指本次产生的新组件。组合有新的组 ID；原页、原组件和原按钮不变，不改写跨看板参数的受理看板或受理页。每份完整页面只产生一次草稿保存；撤销、重做后内容与预期完全一致，刷新后副本仍显示「配置已齐」。
- **同页只复制按钮：**没有复制被引用的组件时，原本有效的本页来源或目标仍然有效；复制并不会新建一张表或切片器。
- **跨页只复制按钮：**测试目标页刻意放入一个原始 ID 相同、但实际毫无关系的组件。系统提示「未粘贴组件」，让作者把来源切片器或目标明细表一起复制。这次粘贴产生 **0 次写入**；另有原生回归检查混合选择也不会只粘贴一部分。关闭提示回到原页，还能用同一剪贴板再粘贴。把按钮与来源或目标成对带到目标页会产生 **1 次写入**；一次撤销精确还原，目标页已有的同 ID 组件没有被误用或修改。
- **权限与数据：**编辑流未执行按钮，没有参数跳转、导出查询、下载或发布；原发布快照和存储的权限规则未变。独立的 Fastify/SQLite 集成测试还验证了只读账号不能写草稿，读者所见发布内容仍按原权限过滤。测试仅用临时凭据及合成数据，不代表生产环境或真机认证。

## 可复核的来源

[托管 Chromium 专项 44396154204 / 135126448782](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44396154204/job/135126448782)：候选 `62b0f2b4ace6318496cf60875827ec58363ba389`（树 `2321781c9fabb4857f754a66ce8cd0a0f8c185a6`），**9/9** 通过（2.8 分钟），其中 6 项是本次复制，3 项是既有的切片器字段编辑回归。另从未改动的基线 `541589eb8698a7cce372fe6e6a2f0310f02c81aa` 独立构建，**6/6** 复现旧版问题（37.5 秒）。[同一提交的构建和集成测试](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44396154208/job/135126450497)另有 **436/436** 项 Node 测试通过，0 失败、0 跳过；不将专项计数当作全量浏览器测试。

六个场景、**54 组**截图和对应几何记录均已复核：指定检查面板或提示框完整进入视口，中心及四个内侧采样点均可命中；页根及对应面板或弹窗正文横向溢出均为 **0 CSS px**。跨页粘贴提示框在桌面为 **440 × 267.53 CSS px**，在 375 px 视口为 **327 × 267.53 CSS px**，左右各留 24 px，「返回编辑」完整可见且有键盘焦点。

[原始证据包 14471956106](https://github.com/WangZiDan/customcharts-next-generation/actions/runs/44396154204/artifacts/14471956106) 共 7,018,020 字节；ZIP SHA-256 为 `3fbda0b29f5913d2abb4cbe0b77765f43285b6eb154af9753c930b4bc72cf298`。已逐项核验包内 114 条摘要：54 张原始 PNG（候选 42、基线 12）、54 份几何记录、6 份行为结果；另核验 3 个源码标识。包内原清单 SHA-256 为 `971f46e556a634a7903fa8f801fa1c4b30c9877a791c0ff86dfce643d3719b33`。[逐图来源、摘要、坐标与用例结果](measurements.json)。在本目录运行 `sha256sum -c SHA256SUMS` 可复核[所选 12 张原图及两份说明的摘要](SHA256SUMS)。

候选复现：`npm run test:ui -- copied-button-references.spec.mjs slicer-binding-dependencies.spec.mjs --reporter=list`。重现旧行为时，独立构建上述基线，只复制候选的 `scripts/ui-tests/copied-button-references.spec.mjs`，运行 `CC_COPY_BUTTON_CAPTURE=baseline npm run test:ui -- copied-button-references.spec.mjs --grep baseline --reporter=list`。
