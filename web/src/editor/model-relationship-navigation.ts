import type { ModelTable, Relationship } from '../../../shared/types.ts';

/** Read-only index; model order and authored cardinality are preserved. */
export function relationshipNavigation(tables: readonly ModelTable[], relationships: readonly Relationship[], query: string) {
  const byId = new Map(tables.map(table => [table.id, table]));
  const terms = query.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
  return relationships.map(rel => {
    const from = byId.get(rel.fromTable), to = byId.get(rel.toTable);
    const endpoint = (table: ModelTable | undefined, id: string, column: string) => `${table?.label || table?.name || id}.${column}`;
    const fromLabel = endpoint(from, rel.fromTable, rel.fromColumn), toLabel = endpoint(to, rel.toTable, rel.toColumn);
    const cardinality = `${rel.fromCard === 'one' ? '一' : '多'}对${rel.toCard === 'one' ? '一' : '多'}`;
    const status = rel.active ? '已启用' : '未启用';
    const text = `${fromLabel} ${toLabel} ${from?.schema}.${from?.name} ${to?.schema}.${to?.name} ${cardinality} ${status}`.toLocaleLowerCase();
    return { rel, fromLabel, toLabel, cardinality, status, available: !!from && !!to, text };
  }).filter(item => terms.every(term => item.text.includes(term)));
}
