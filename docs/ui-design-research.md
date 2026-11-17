# CustomCharts Next UI / 低代码设计依据

核对基线：GitHub dev 55ffba9。此文档记录设计取舍和依赖，未实现项不作验收结论。

## 设计参照

| 官方参考 | 对 Next 的取舍 |
| --- | --- |
| [Power BI 导航](https://learn.microsoft.com/en-us/power-bi/consumer/end-user-home) · [按钮动作](https://learn.microsoft.com/en-us/power-bi/create-reports/desktop-buttons) | 直接打开最近/收藏的发布看板，查找入口保持可见。动作类型显式可选，不能把任意链接当作可执行动作。 |
| [Tableau 内容导航](https://help.tableau.com/current/pro/desktop/en-us/navigating.htm) | 全局搜索和收藏平级；画布内页面属于第二级，而不是打开工作区后再次找目录。 |
| [Grafana 看板操作](https://grafana.com/docs/grafana/latest/visualizations/dashboards/use-dashboards/) | 用折叠和专注模式换回画布空间；保留退出和实际用途。搜索必须过滤为当前授权范围，不复制会显示无权标题的做法。 |
| [Metabase 探索](https://www.metabase.com/docs/latest/exploration-and-organization/exploration) · [自定义点击目标](https://www.metabase.com/learn/metabase-basics/querying-and-dashboards/dashboards/custom-destinations) | 减少跨目录步骤；跳转时只映射明确、经过验证的字段，不自动转发原页所有筛选和参数。 |
| [Apache Superset Explore](https://superset.apache.org/docs/creating-charts-dashboards/exploring-data/) | 保持数据/渲染/样式是清晰可分的概念，每种组件要求数据角色和无效配置反馈。 |
| [FineBI 组件跳转](https://help.fanruan.com/finebi/doc-view-1595.html) · [网格和自由布局](https://help.fanruan.com/finebi5.1/doc-view-157.html) | 对齐、跳转、过滤互补，不能把跳转误当筛选操作。原有看板坐标与分页保留，布局行为渐进添加。 |
| [Apache ECharts 能力列表](https://echarts.apache.org/en/feature.html) · [数据角色映射](https://echarts.apache.org/handbook/en/concepts/dataset/) | 图表库支持不等于 BI 引擎已支持：显示类型之外必须设计字段角色、可用聚合、空值、保存、权限、导出与发布。 |

## 不重复实现的基线

- 支持柱/条（含堆叠、百分比）、折线、面积、组合、饼/环、散点、漏斗、树图、仪表盘、KPI/多指标卡、明细表、父子表、矩阵（交叉汇总）、切片器、文本、流程卡和色样卡的既有 VisualType 标识；保留旧 JSON 判别值。逐个检查实际绑定与配置，不因有标识就宣布所有边界已通过。
- 现有同看板页链接、表格行携带字段跳转、字段缺失阻断、基础钻取、页书签、切片器、刷新、Excel 和看板区域全屏。先复用边界再做统一按钮，不发明第二套查询权限。
- 新增候选：热力图（两维+指标）、气泡（X/Y/大小）、雷达（多指标并可比较）、瀑布（有序维度/带符号变化）、趋势/目标/排名/状态卡。箱线（分位算法/大量数据）、桑基（源和目标+权重/循环）、地图（可信地理数据和边界许可）、图片（本地资源策略）单独评审后实施。不用已有矩阵换名冒充新透视功能。
- 按钮先做已授权同报表页、复制既有过滤/跳转能力与安全 HTTP(S) 外链。跨报表参数、刷新/导出、弹窗、业务连接动作逐项加权限和失败处理。敏感参数不得经外部 URL。业务连接能力必须明确服务端动作白名单与审计，不允许任意 HTTP 请求、URL、凭据或执行代码。

## Stage 2 实现边界

现有 25 种真实渲染器已组织为左侧可搜索组件库；页面/图层保留为相邻入口，右侧只配置选中对象。共享字段井提供需求提示，既有图标是明确标注的类型示意。模板/导入、新渲染器和按钮/事件不在本阶段虚构实现；详见 [Stage 2 实现与验收](ui-stage2-library.md)。
