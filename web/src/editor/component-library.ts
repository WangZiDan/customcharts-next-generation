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
export function matchesComponent(type: VisualType, query: string, group: ComponentGroup, name = ''): boolean {
  const category = componentGroup(type);
  if (group !== 'all' && category !== group) return false;
  const label = `${name} ${VISUAL_LABELS[type]} ${type} ${COMPONENT_GROUPS[category]}`.toLocaleLowerCase();
  return query.trim().toLocaleLowerCase().split(/\s+/).every(word => label.includes(word));
}
export function searchComponents(query: string, group: ComponentGroup = 'all'): VisualType[] {
  return COMPONENT_TYPES.filter(type => matchesComponent(type, query, group));
}
