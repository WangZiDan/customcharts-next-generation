# UI4-07 静态外部 HTTPS 链接

显式作者URL，不取任何报表、字段、筛选、行数据，不作动态替换。不接受查询串、片段、凭据、端口、IP字面值、常见本地后缀、国际域名编码或占位符。首版路径仅ASCII字母数字/横线/下划线/点/斜线，复杂URL暂不支持。

**限制**：只做语法和已知本地名称排除；不作服务端DNS查询或抓取，不能保证公共外观域名实际解析到公网，也不能控制外部站点的重定向。作者只应配置可信站点；本功能不构成网络隔离/SSRF代理或企业域名策略。

设计时点击仅选中；预览与发布阅读时显式点击打开原生确认对话框，预览标题明确标记测试。展示完整目标/域名，再点击原生链接才新建标签页。锚点强制 target=_blank、rel=noopener noreferrer、referrerPolicy=no-referrer。自动聚焦关闭按钮，Escape/关闭恢复触发按钮焦点；复用全屏portal。无预连接、自动打开、服务端请求或特权API。

字段shape允许作者清空/重打地址，执行时再次验证无效则不生成锚点。页面/组件可见性沿用服务器授权。没有扩大报告查询权限。

## 验收
运行 node scripts/seed-manufacturing-review.ts --links，然后 node --env-file=.tmp/link-review/.env server/src/index.ts。
端口8821；r_manufacturing_review 的 button_source/button_target，组件 link_button_source/link_button_target。合成链接 https://docs.example.invalid/guide，只能拦截该保留测试域名，不连接真实第三方。

- 1440/1366/375：域名指示、确认目标、Escape/focus、键盘Enter/Tab；打开确认前及取消不得网络请求。
- 拦截新标签页的保留域请求，验证请求没有Referer、原页opener隔离，无CustomerId/筛选/报表标识。
- 编辑器改变按钮label和URL，清空时不回退动作，保存重开发布。
- 设计点击不打开；预览打开明确“预览测试”确认。
- 部门账号仍不能看到button_target；外链不改变同页筛选/查询。

测试：实际Fastify/SQLite保存重开发布与作用域，URL安全边界，真实React确认锚点与模拟React事件处理。真实浏览器截图/新标签页隔离待父任务，不能以SSR代替。无新增依赖/外部服务。

合成布局复验：两个链接均移到 x640/y205/w540/h72，不遮挡 Excel；重新生成 fixture 前保留旧数据。独立读取保存报告并执行 mobilePageReason，两页均无叠放且符合手机阅读。运行时代码未改变。
