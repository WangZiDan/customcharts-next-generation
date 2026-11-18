import type { VisualType } from '../../../shared/types.ts';
import { VISUAL_LABELS } from '../../../shared/visuals.ts';
export const COMPONENT_TYPES: VisualType[] = [
  "columnClustered",
  "columnStacked",
  "column100",
  "barClustered",
  "barStacked",
  "bar100",
  "line",
  "area",
  "areaStacked",
  "combo",
  "pie",
  "donut",
  "trendKpi",
  "progressCard",
  "statusCard",
  "rankingCard",
  "heatmap",
  "scatter",
  "bubble",
  "radar",
  "boxplot",
  "sankey",
  "waterfall",
  "funnel",
  "treemap",
  "gauge",
  "card",
  "multiCard",
  "table",
  "matrix",
  "slicer",
  "actionButton",
  "text",
  "flowCard",
  "colorCards",
  "parentChildTable",
];

export const COMPONENT_GROUPS = { all: '全部', charts: '图表', cards: '指标卡', tables: '表格', controls: '控件', content: '内容' } as const;
export type ComponentGroup = keyof typeof COMPONENT_GROUPS;
export function componentGroup(type: VisualType): ComponentGroup {
  if (['card', 'multiCard', 'gauge', 'trendKpi', 'progressCard', 'statusCard', 'rankingCard'].includes(type)) return 'cards';
  if (['table', 'matrix', 'parentChildTable'].includes(type)) return 'tables';
  if (['slicer', 'actionButton'].includes(type)) return 'controls';
  if (['text', 'flowCard', 'colorCards'].includes(type)) return 'content';
  return 'charts';
}
export function searchComponents(query: string, group: ComponentGroup = 'all'): VisualType[] {
  const words = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return COMPONENT_TYPES.filter(type => (group === 'all' || componentGroup(type) === group) &&
    words.every(word => `${VISUAL_LABELS[type]} ${type} ${COMPONENT_GROUPS[componentGroup(type)]}`.toLocaleLowerCase().includes(word)));
}
