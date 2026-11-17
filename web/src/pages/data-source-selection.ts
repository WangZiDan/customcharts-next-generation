import type { DataSource } from '../../../shared/types.ts';

/** Never leave actions targeting an external connection hidden by the current filter. */
export function selectedDataSource(list: readonly DataSource[], visible: readonly DataSource[], selectedId: string): DataSource | undefined {
  const selected = list.find(source => source.id === selectedId);
  if (selected?.category === 'system') return selected;
  return visible.find(source => source.id === selectedId) ?? visible[0] ??
    (list.some(source => source.category !== 'system') ? undefined : list.find(source => source.category === 'system'));
}

/** Preserve each useful filter independently; relax only a control hiding the saved source. */
export function sourceFiltersAfterSave(source: DataSource, summary: string, query: string, kind: string): { query: string; kind: string } {
  const matchesQuery = `${source.name} ${summary}`.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase());
  return { query: matchesQuery ? query : '', kind: kind === 'all' || kind === source.kind ? kind : 'all' };
}
