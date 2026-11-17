# QTX 导出兼容性：有界研究

核验日期：2026-11-15。范围：支持已同意的纺织色样六阶段、分支及实色卡片流程，研究新增 Lab/LCh、光谱与条件留存及 QTX 下载；不实现功能。仅核验公开一手资料，未读取业务数据库、data 目录或凭据。

## 1. 规范取得与证据边界

此前一轮**未取得 Datacolor 官方域名提供的、可完整逐字段核验的 QTX File Specification**。后续有界调查已直接读取带 Datacolor 2009 版权标记的原规范公开镜像及维护者 fixture，具体最小语法见第 5 节；镜像承载的是原规范正文，不是博客复述。此前 [TOOLS User Guide 官方直链](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-TOOLS-User-Guide.pdf)取文超时，未以搜索摘要代替正文。

已亲自读取的官方资料足以确认：QTX 是文本交换格式，包含标准样与批次信息，可承载光谱、色度坐标及样品业务信息；TRACK 的 Save QTX/Get QTX 支持文件交换。它们是产品手册，**不能代替完整语法规范或本项目兼容认证**。[Datacolor TRACK，印刷页 61、101](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-TRACK-Users-Guide-Rev1.pdf#page=67)

## 2. 能承载什么，哪些仍待确认

| 数据 | 已核验事实 | 尚不能据此承诺 |
| --- | --- | --- |
| 光谱 | Datacolor 明确说 QTX 包含光谱。PatchTool 官方只声明其 QTX Version-1 读取器支持反射光谱，接受 0–1 或百分比标度。[TRACK，页 61](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-TRACK-Users-Guide-Rev1.pdf#page=67)、[PatchTool 规格：QTX Version-1](https://babelcolor.com/patchtool_specifications.htm) | 不能推广成所有 QTX 接收器都支持透射、荧光、多角度或任意光谱类型。 |
| 波长轴 | TOOLS 字段表有光谱数组、起止波长等数据项。PatchTool 要求至少覆盖 400–700 nm；标称接受 5/10/20 nm，分别会过滤或插值到 10 nm。[TOOLS Form Editor，页 82](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-TOOLS-Form-Editor.pdf#page=86)、[PatchTool 规格](https://babelcolor.com/patchtool_specifications.htm) | 这些不是 QTX 全格式的波段限制；任意点数、不等距波长、缺点及带宽与采样间隔的映射仍未确认。 |
| Lab/LCh、XYZ | QTX 可携带色度坐标；TOOLS 字段表明确列出 XYZ、L*、a*、b*、C*、h。[TRACK，页 61](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-TRACK-Users-Guide-Rev1.pdf#page=67)、[Form Editor，页 84](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-TOOLS-Form-Editor.pdf#page=88) | 软件内部字段不自动构成 QTX 通用键表。仅 Lab 无光谱能否导入、全部 LabCh 是否保留、是否由接收器重算，均待目标验证。 |
| 设备与测量条件 | TOOLS 字段表有测量来源、仪器序列号、仪器条件及 UV 校准方法；TRACK 的 QTX 批次列含测量条件和光源信息。[Form Editor，页 82](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-TOOLS-Form-Editor.pdf#page=86)、[TRACK，页 28](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-TRACK-Users-Guide-Rev1.pdf#page=34) | 型号、序列号、几何、SCI/SCE、孔径、UV、校准时间等是否默认导出、如何编码、能否独立字段无损往返，未完整确认。 |
| 业务及自定义元数据 | QTX 有样品名、日期、客户、季节等。旧版 TOOLS 要求发送端与接收端配置自定义字段及交换字段清单。[TRACK，页 61](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-TRACK-Users-Guide-Rev1.pdf#page=67)、[Form Editor，页 67](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-TOOLS-Form-Editor.pdf#page=71) | 不能承诺任意新增字段均被接收器保留、显示或再次导出。 |

此前未确认的必填键、ASCII 基础编码、分隔及日期单位等，现由第 5 节补充或缩小不确定范围；中文编码、字符串转义、日期时区及目标软件具体解释仍未确认。

## 3. 测量条件与计算条件必须分开

**测量条件描述实际采集。** 仪器手册列出 d/8 几何、SCI/SCE、孔径、UV 状态及 UV 校准；这款仪器还采用滤光氙灯提供包含 UV 的 D65 照明。这里的真实光源/UV 设置不能从某条 Lab 的计算条件反推。对荧光样，厂商强调 UV 校准对测量准确性及跨仪器共享的重要性。[Datacolor Spectro 手册：Feature Summary、Controls and Indicators、UV Filter Calibration](https://www.datacolor.com/wp-content/uploads/2022/04/015-400672-Spectro-700_750_1000_1050-User-guide-Rev-B.pdf)

**计算条件描述如何解释光谱。** 标准照明体、标准色度观察者、参考白及波长积分/加权处理影响 XYZ 和 Lab。CIE 定义 Lab 使用指定参考白；LCh 是相关明度、彩度、色相的表达。10° 是标准观察者类别，与 d/8 的仪器几何角度不是同一参数。ICC 也明确要求处理测量、照明体、观察者数据的波段/间隔不匹配。[CIE Lab 定义](https://cie.co.at/eilvterm/17-23-076)、[CIE 1964 10° 数据](https://cie.co.at/datatable/cie-1964-colour-matching-functions-10-degree-observer)、[ICC Colorimetry Data](https://registry.color.org/colorimetry-data/)

**建议（设计推论）：** 每次测量保留原始光谱及波长轴/单位、来源、设备和实际测量条件；每组 Lab/LCh 单独关联计算照明体、观察者、参考白与算法/数据版本。未知条件留空并注明来源，不能由当前软件默认值补写为历史实测事实。仅有 Lab 时保留光谱缺失状态，不填造光谱。荧光样也不能仅靠切换计算照明体代替匹配 UV 条件的采集。

**D65/10° 可作为可配置的初始建议，须由客户标准或实际流程确认。** CIE 将 D65 推荐于需要代表室外日光的色度计算，并提供 1964 10° 观察者数据；这不构成所有纺织客户一律采用此组合的要求。应允许多组条件并保存实际选择；也不应把此建议宣称为 QTX 默认条件。[ISO/CIE 11664-2:2022 官方说明](https://www.cie.co.at/publications/colorimetry-part-2-cie-standard-illuminants-0)、[CIE 10° 数据](https://cie.co.at/datatable/cie-1964-colour-matching-functions-10-degree-observer)

## 4. 为什么要确认方言、版本并实机验收

Datacolor 2024 规格声明 QTX 与 Tools 1.x/2.x 向后兼容，范围是其产品承诺。PatchTool 则限定 Version-1、反射光谱和前 20 个批次，还会重采样；自定义字段另有双方配置要求。因此这里的“方言”是接收器版本、字段约定及配置差异的工作称呼，不能仅凭扩展名断言兼容。[Datacolor Tools 规格，第 2 页](https://www.datacolor.com/wp-content/uploads/2024/05/TOOLS-specsheet-EN-202405.pdf#page=2)、[PatchTool 规格](https://babelcolor.com/patchtool_specifications.htm)、[Form Editor，页 67](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-TOOLS-Form-Editor.pdf#page=71)

后续建议由主代理确认：

1. 接收方的软件、完整版本/build、导入入口及字段配置是什么？能否提供脱敏的原生导出样例、成功导入样例和厂商对应版本规范？
2. 原测色库是否仅只读接入，新增测量/条件是否写入本地补充存储？同一色样是否保留多次测量，并明确平均值或选用记录？这些是待定产品决策，本轮不访问原库。
3. 客户标准样以哪条记录及版本为比较基准？照明体/观察者、SCI/SCE、UV、色差公式和容差如何约定？导出标准样、批次及分支的对应关系是什么？
4. 在指定接收软件实机导入并再导出，核对样品关联、批次数、波长/标度、光谱及设备/条件元数据；比较双方在同一计算条件下的 Lab/LCh，记录重算、舍入、过滤或丢失。验收阈值由双方约定，结果只覆盖实测版本和配置。

以上验收步骤是建议，不代表本项目已经实现、测试或兼容 QTX。

## 5. 2026-11-15 增补：可实现的最小光谱语法

本次只查公开资料并更新本文件，未读业务数据、data/ 或凭据，未改数据库、UI 或业务代码。下述是导出器实现依据，**没有在 Datacolor 或其他接收软件实机导入验证**。

### 5.1 原始来源及其边界

- [Datacolor QTX File Specification，2009，8 页，原规范 Scribd 公开镜像](https://www.scribd.com/document/225898361/Datacolor-QTX-File-Specification)：已读正文、字段表和两个附录。另有[同一原规范的另一镜像](https://www.scribd.com/document/490355136/datacolor-qtx-file-specification-pdf)。未找到可直接核验的 Datacolor 域名规范下载，不能确认这是最新版本。
- [sinchan-s/QTX-reader 维护者的 sample.QTX 原始文件](https://raw.githubusercontent.com/sinchan-s/QTX-reader/main/sample.QTX)及[其解析源码 main.py](https://github.com/sinchan-s/QTX-reader/blob/main/main.py#L29-L49)：可核查数值行尾逗号、名称无引号、单行光谱列表。fixture 内容与规范附录高度一致，不能算独立仪器输出证明；第 32 行还把下一节头粘在前一行，不能照抄此排版错误。解析器靠正则提取，也不是完整格式验证器。
- [Datacolor ENVISION 官方手册，印刷页 48 / PDF 第 56 页](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-ENVISION-PLUS-PRO-User-Guide.pdf#page=56)：属性窗口图可见 `STD_CORD_ILLUM` 名称，但未给出序列化值域。

### 5.2 已确认键及结构

以下键表概括原规范第 1–5 页和附录 2；`P` 代表 `STD` 或 `BAT`，导出时必须展开成真实前缀。[原规范](https://www.scribd.com/document/225898361/Datacolor-QTX-File-Specification)

| 项目 | 已确认规则 |
| --- | --- |
| 文件与节 | ASCII 纯文本；`[STANDARD_DATA N]`、`[BATCH_DATA N]`；每行 `KEY=VALUE`；字段次序不重要。 |
| 多样品 | 一个文件可有多个标准，各有零到多个批次；标准索引递增，批次索引通常在每个标准下从 0 重启。 |
| 标准必填 | `STD_NAME`、`STD_DATETIME`、`STD_REFLPOINTS`、`STD_REFLINTERVAL`、`STD_REFLLOW`、`STD_R`。 |
| 批次必填 | `STD_NAME`、`BAT_NAME`、`BAT_DATETIME`、`BAT_REFLPOINTS`、`BAT_REFLINTERVAL`、`BAT_REFLLOW`、`BAT_R`。 |
| 名称 | `STD_NAME` 全文件唯一，批次用它关联标准；`BAT_NAME` 在同一标准下唯一。 |
| `P_REFLPOINTS` | 整数，等于 `P_R` 数量；旧产品 `-1` 表示三刺激值，不能用来表示缺光谱。 |
| `P_REFLLOW` / `P_REFLINTERVAL` | 起始波长 / 相邻采样间隔，nm，整数。 |
| `P_R` | 逗号分隔浮点列表，通常为 `%R` 或 `%T`。 |
| `P_DATETIME` | 自 1970-01-01 00:00:00 起的秒数；原文未明确时区。 |
| `P_VIEWING` | 测量条件字符串，含类型、孔径、SCI/SCE、几何、UV；几何可省略。如 `%R MAV SCI d/8 UV Inc`。 |

### 5.3 标点、未知条件与未确认项

[维护者 fixture](https://raw.githubusercontent.com/sinchan-s/QTX-reader/main/sample.QTX)中的数值标量及光谱列表常以逗号结尾，名称不加引号也不加尾逗号，小数用点；光谱数组可写为一个物理行。**这些是可核查实例，不是已证明的完整语法规则**。原规范自身的字段例子对尾逗号也不一致，因此不声称尾逗号一律必需或可随意省略。

**导出建议（推论）：** 最小实现跟随上述 fixture 的标点；每个节头单独一行；不用 PDF 折行作为光谱续行规则。根据点数与间隔定义，第 `i` 点为 `low + i * interval`，末点为 `low + (points - 1) * interval`。原数据必须已知单位；比例值 0–1 仅在明确单位后乘 100，不能由数值大小猜标度。百分比数据也不宜任意钳制到 100。

原规范把 `P_VIEWING`、`P_INST_TYPE`、`P_INSTRUMENT_SERIAL_NO` 列为强烈建议而非必填；`P_MEASDLL_PARAMS` 缺失时明确不应人工生成。因此**未知设备条件优先整行省略**；尚未确认 `KEY=` 空串、`null`、`N/A` 是通用未知值。仪器类型虽列有 `<Unknown>`，也不能据此给未知几何或 UV 填占位词。[原规范，第 1–5 页](https://www.scribd.com/document/225898361/Datacolor-QTX-File-Specification)

尚未确认：逗号、双引号、等号和换行出现在名称中的转义方法，CSV 双引号规则是否适用，中文/UTF-8/BOM、CRLF 必要性、字符串长度、科学计数法，以及非等距光谱。**建议先采用 ASCII 导出别名并对危险字符报错或建立明确映射，不凭空发明转义。**原名称如何映射是本项目产品策略，不是规范要求。

`STD_CORD_ILLUM` 已有官方界面字段存在证据，但本轮所读 2009 规范没有该键；`BAT_CORD_ILLUM`、准确值域（例如是否接受 `D65/10`）、分隔和编码均未确认。最小光谱导出中建议省略，不把 D65/10 当设备条件或历史默认值；本地计算条件另行保留。[ENVISION 官方手册，页 48](https://www.datacolor.com/wp-content/uploads/2022/04/Datacolor-ENVISION-PLUS-PRO-User-Guide.pdf#page=56)

### 5.4 最小合成示例

以下由必填键表及上述 fixture 标点派生，所有名称、日期、光谱均为**人工构造的语法说明**，不是用户数据、仪器输出或成功导入样本。两条曲线均为 400–700 nm、10 nm、31 点、百分比反射率；未知设备字段省略。真实导出须使用有来源的值，并明确日期语义。[规范](https://www.scribd.com/document/225898361/Datacolor-QTX-File-Specification)、[fixture](https://raw.githubusercontent.com/sinchan-s/QTX-reader/main/sample.QTX)

```text
[STANDARD_DATA 0]
STD_NAME=STD_DEMO
STD_DATETIME=1700000000,
STD_REFLPOINTS=31,
STD_REFLINTERVAL=10,
STD_REFLLOW=400,
STD_R=10.0,11.0,12.0,13.0,14.0,15.0,16.0,17.0,18.0,19.0,20.0,21.0,22.0,23.0,24.0,25.0,26.0,27.0,28.0,29.0,30.0,31.0,32.0,33.0,34.0,35.0,36.0,37.0,38.0,39.0,40.0,
[BATCH_DATA 0]
STD_NAME=STD_DEMO
BAT_NAME=BAT_DEMO
BAT_DATETIME=1700000001,
BAT_REFLPOINTS=31,
BAT_REFLINTERVAL=10,
BAT_REFLLOW=400,
BAT_R=11.0,12.0,13.0,14.0,15.0,16.0,17.0,18.0,19.0,20.0,21.0,22.0,23.0,24.0,25.0,26.0,27.0,28.0,29.0,30.0,31.0,32.0,33.0,34.0,35.0,36.0,37.0,38.0,39.0,40.0,41.0,
```

仅有 Lab 而无光谱，不应填造 `P_R`。旧 `REFLPOINTS=-1` 的完整色度载荷语法仍未取得，不能据这个标记就宣称支持通用 Lab-only QTX。多标准是规范能力；具体接收器可能受限，例如 [PatchTool 自己的规格](https://babelcolor.com/patchtool_specifications.htm)仅描述一个 STANDARD 组并读取前 20 个批次。这不推翻原规范，但应约束对接承诺。

## 6. CIEDE2000 与 Lab → LCh 的原始依据

[Sharma、Wu、Dalal 原作者页面](https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/)提供[2005 论文原文](https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/ciede2000noteCRNA.pdf)、[34 组公开测试对](https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/dataNprograms/ciede2000testdata.txt)、[MATLAB 函数](https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/dataNprograms/deltaE2000.m)和[测试程序](https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/dataNprograms/deltaE2000test.m)。数据列依次为 `L1 a1 b1 L2 a2 b2 expected_DE00`；原函数缺省 `kL=kC=kH=1`。作者注明这不是 CIE 官方实现，源码许可说明为个人或研究使用并需致谢；不要直接当作已确认可用于商业产品的代码许可。

便于立即建立独立实现测试，下面列出三组原作者数据；全部 34 组应从上述原始文件核对，覆盖零彩度及色相边界；只通过第一组不足以验证分支。[测试数据原文](https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/dataNprograms/ciede2000testdata.txt)

```text
50.0000  2.6772 -79.7751  50.0000  0.0000 -82.7485  2.0425
50.0000  0.0000   0.0000  50.0000 -1.0000   2.0000  2.3669
50.0000  2.4900  -0.0010  50.0000 -2.4900   0.0011  7.2195
```

Lab → LCh 的定义源为 [CIE S 017:2020 官方 e-ILV 条目 17-23-076，注 1](https://cie.co.at/eilvterm/17-23-076)，进一步指向 CIE 15 与 ISO/CIE 11664-4。可核对 [W3C CSS Color 4 的原始 `Lab_to_LCH` 算法示例](https://www.w3.org/TR/css-color-4/#color-conversion-code)：

```text
Lch.L = Lab.L
Lch.C = sqrt(a*a + b*b)
Lch.h = ((atan2(b, a) * 180 / pi) + 360) % 360
```

`h` 单位为度，`atan2` 参数顺序是 `(b,a)`；L 不变。零彩度的色相无意义，建议显示为缺失值（产品策略）。W3C 示例对极低彩度采用自身 epsilon 并返回 NaN，这是 CSS 的处理约定，不应冒称为所有工业色度的通用阈值。LCh 转换也不会更改原 Lab 的照明体、观察者或参考白。
