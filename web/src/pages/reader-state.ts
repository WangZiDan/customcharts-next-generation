import type { FilterDef, ModelDoc } from '../../../shared/types.ts';

/** Remove only one page's transient filters/context, preserving all other pages. */
export function withoutPageFilters<T>(state: Record<string, T[]>, pageId: string): Record<string, T[]> {
  if (!Object.hasOwn(state, pageId)) return state;
  const { [pageId]: _removed, ...rest } = state;
  return rest;
}

/** Page bookmarks contain no query results, field names or filter values. */
export function readerBookmarkKey(userId: string, reportId: string, review: boolean): string {
  return `cc:reading-page:v1:${encodeURIComponent(userId)}:${encodeURIComponent(reportId)}:${review ? 'review' : 'published'}`;
}
export function validBookmark(value: string | null, pages: { id: string }[]): string | null {
  return value && pages.some(page => page.id === value) ? value : null;
}
export function readerFields(model: ModelDoc) {
  return model.tables.flatMap(table => table.columns
    .filter(column => !column.hidden && column.dataType !== 'other')
    .map(column => ({ key: JSON.stringify([table.id, column.name]), table: table.id,
      column: column.name, dataType: column.dataType,
      label: `${table.label || table.name} · ${column.label || column.name}` })));
}
/** Only known, visible model fields and typed equality values can enter reader scope. */
export function readerFilter(model: ModelDoc, fieldKey: string, raw: string): FilterDef | null {
  const field = readerFields(model).find(item => item.key === fieldKey);
  if (!field || !raw.trim()) return null;
  let value: string | number | boolean = raw.trim();
  if (field.dataType === 'number') {
    value = Number(value);
    if (!Number.isFinite(value)) return null;
  } else if (field.dataType === 'boolean') {
    if (value !== 'true' && value !== 'false') return null;
    value = value === 'true';
  }
  return { id: `nav_reader_${fieldKey}`, field: { table: field.table, column: field.column }, op: 'eq', values: [value] };
}
export function replaceReaderFilter(filters: FilterDef[], filter: FilterDef): FilterDef[] {
  return [...filters.filter(item => item.id !== filter.id), filter];
}
