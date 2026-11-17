# 纯文本说明弹窗：真实 Chromium 验收

运行源码 `2186e9f18405738bcddfd07c367c81aa0f4a7e65`，tree `94ba530382ee779bfdb357e3b302f0aca9fe6f83`。独立 Fastify/SQLite 合成制造业数据，无真实客户信息，证据提交未改运行时代码。

- [设计器 1440px](editor-1440.jpg)：可配置动作、标题、正文；验证了清空标题不切换动作，保存重开与预览后发布。新增动作，无旧版弹窗前图。
- [已发布 1440px](published-open-1440.jpg)、[1366px](published-open-1366.jpg)、[375px](published-open-375.jpg)：真实弹窗适配视口，正文中的 HTML 标签按普通字符显示。Enter / 鼠标打开、关闭 / Escape 恢复按钮焦点。
- [全屏 1440px](fullscreen-1440.jpg)：首次 Escape 只关闭弹窗并回焦，仍保持看板全屏。
- 实测既有事业部跳转筛选与 991 单结果不被打开/关闭弹窗重置；权限不足者收不到受限页弹窗。深色主题由 SSR 测试覆盖；未进行外部 DB 实例回归。
