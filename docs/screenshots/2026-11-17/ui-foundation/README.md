# UI-F01 · UI 基础、全局搜索及键盘导航

来自实际 Fastify + 内部及外部 SQLite 合成制造环境，Chromium 156.0.8078.79；均为真实浏览器 JPEG（原 PNG 无裁剪缩放重编码），不含真实客户数据。这里比较现有发布目录与新 UI 工作区基础，未改动 BI 图表、模型/发布协议或报表主题。

| 视口（CSS px） | 基线 dev `872eec9` | 改造后 |
|---|---|---|
| 1440 × 900 | [之前](before-1440.jpg) | [之后](after-1440.jpg) |
| 1366 × 900 | [之前](before-1366.jpg) | [之后](after-1366.jpg) |
| 375 × 900 | [之前](before-375.jpg) | [之后](after-375.jpg) |

- [深色工作区](dark-1440.jpg) · [舒适密度](comfortable-1440.jpg) · [键盘焦点](keyboard-1440.jpg)
- 验证实际 Tab→跳过导航→主工作区、Ctrl+K→方向键在已授权结果/输入间切换→Escape关闭并回焦点、实际切换两种主题和密度，检查 reduced-motion 与根元素无横向溢出。前后各三尺寸浏览器页面错误 0。
- [复现程序](../../../../scripts/browser-ui-foundation.py)。需要 Python Playwright 与 Chromium；安装并构建项目后从仓库根运行 `python3 scripts/browser-ui-foundation.py after`。基线可使用干净 dev 工作树，通过 `CC_UI_SOURCE_ROOT` 显式传入并指定 `before`；输出位置由 `CC_UI_EVIDENCE_DIR` 覆盖。
