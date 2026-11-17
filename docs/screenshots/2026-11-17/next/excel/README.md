# 当前筛选下的明细表 Excel：浏览器验收

真实 Chromium + Fastify + SQLite 合成制造业。运行时代码候选 `d3232bdf6d8c6b4718e0e54e67f41b7b0dff990b`，tree `f2ec9b389ba29e3251c2055bc06466628cb12cd9`。本证据提交不改运行时代码，不存工作簿或生产数据。

- [设计器 1440px](editor-1440.jpg)：选择同页明细表、改按钮文字、保存重开；预览不会触发下载。
- [实际下载 1440px](filtered-download-1440.jpg)、[1366px](filtered-download-1366.jpg)、[375px](filtered-download-375.jpg)：真实打开下载的 XLSX，表头正确，不含公式；订单号/事业部与独立 SQLite 查询精确一致，筛选 **991** 行，清除后 **3,000** 行（包含空事业部）。
- [无导出权限 1366px](denied-1366.jpg)：可以查看已授权的明细表，但不会产生导出请求，也没有下载文件。
- 新增动作，无旧版 Excel 组件前图。移动端看板仍为缩放。未复测外部数据库实例。
