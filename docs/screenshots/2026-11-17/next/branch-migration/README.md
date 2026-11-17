# 三分支迁移：真实运行证据

2026-11-17（北京时间），云桌面 Chromium，1331×894。CI 改进已应用；此批不修改产品界面，因此没有伪造前后视觉对比。

- [after.jpg](after.jpg)：合成制造销售看板，未筛选订单 3,000 单。
- [interaction.jpg](interaction.jpg)：在实际页面点击事业部 1，联动后显示 991 单、销售净额 ¥5,664.67 万。

使用此批代码执行 npm ci、npm run ci、node scripts/seed-manufacturing-review.ts，再用生成的隔离配置在回环地址启动，登录合成查看者并打开已发布销售页。未使用生产或真实客户数据。这里是手动浏览器冒烟，不代表 PR #5 全量自动化验收。
