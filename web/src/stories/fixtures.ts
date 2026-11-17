// Synthetic, fixed component fixtures. No credentials, fetching, or customer records.
import type { VisualData, Visual, ResultField } from '../../../shared/types.ts';
import type { VisualHost } from '../visuals/host.tsx';
import { themeOf } from '../visuals/theme.ts';
export const theme = themeOf({ mode: 'light', palette: 'default' });
export const field = (id: string, label: string, role: 'dim' | 'measure'): ResultField => ({ key: id, itemId: id, label, role, well: 'columns', dataType: role === 'dim' ? 'string' : 'number' });
export const tableData: VisualData = { main: { fields: [field('region', '测试区域', 'dim'), field('sales', '测试销售额', 'measure')], rows: [['合成华东', 125000], ['合成华南', 98000], ['边界空值', null], ['边界负值', -120]], truncated: false }, warnings: [], ms: 0 };
export const progressData: VisualData = { ...tableData, main: { fields: [field('actual', '测试实际值', 'measure'), field('target', '测试目标值', 'measure')], rows: [[85000, 100000]], truncated: false } };
export const trendData: VisualData = { ...tableData, main: { fields: [field('month', '测试月份', 'dim'), field('sales', '测试销售额', 'measure')], rows: [['2026-01', 20], ['2026-02', 28], ['2026-03', null], ['2026-04', 35]], truncated: false } };
export const tableVisual: Visual = { id: 'catalog-table', type: 'table', x: 0, y: 0, w: 700, h: 300, z: 0, wells: {}, filters: [], format: {} };
// Explicit isolated host. Unsupported network/navigation operations are deliberately absent.
export const catalogHost: VisualHost = {
  mode: 'draft', reportId: 'synthetic-catalog', pageId: 'synthetic-page', model: { tables: [], relationships: [], measures: [] },
  theme, scale: 1, editable: false, canExport: false, reportFilters: [], pageFilters: [], refreshToken: 0,
  extraFor: () => [], selectedKeys: () => null, select: () => {}, slicerState: () => ({}), setSlicerState: () => {},
  drillOf: () => null, setDrill: () => {}, filtersFor: () => [],
};
