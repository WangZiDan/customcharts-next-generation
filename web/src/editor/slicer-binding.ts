import type { ModelDoc, Page, Visual } from '../../../shared/types.ts';
import { isButtonAction } from '../../../shared/button-action.ts';
import { parameterColumn } from '../../../shared/report-parameter.ts';

function rawBinding(visual: Visual, model: ModelDoc) {
  const items = visual.wells.axis, item = items?.[0];
  if (visual.type !== 'slicer' || items?.length !== 1 || item?.kind !== 'column' || !item.field ||
      (item.grain && item.grain !== 'raw')) return null;
  const column = parameterColumn(model, item.field);
  return column && ['number', 'string'].includes(column.dataType) ? { field: item.field, column } : null;
}
export function bindingLabel(visual: Visual, model: ModelDoc): string {
  const item = visual.wells.axis?.[0];
  if (!item?.field) return '未绑定字段';
  const table = model.tables.find(t => t.id === item.field!.table);
  const column = table?.columns.find(c => c.name === item.field!.column);
  return `${table?.label || table?.name || item.field.table} · ${column?.label || item.field.column}${item.grain && item.grain !== 'raw' ? `（${item.grain}）` : ''}`;
}
/** Local, scoped references only. Existing unusable source bindings are not a new regression. */
export function affectedSlicerBindings(source: Visual, proposed: Visual, model: ModelDoc, page: Page, reportId: string) {
  const before = rawBinding(source, model), after = rawBinding(proposed, model);
  if (!before || proposed.type !== 'slicer' || (after && before.field.table === after.field.table && before.field.column === after.field.column)) return [];
  return page.visuals.flatMap(button => {
    const action = button.buttonAction;
    return button.type === 'actionButton' && isButtonAction(action) && action.kind === 'reportParameter' &&
      action.sourceVisualId === source.id && action.reportId && action.reportId !== reportId && action.pageId
      ? [{id: button.id, label: action.label.trim() || '配置交互按钮'}] : [];
  });
}
