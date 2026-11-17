import type { ModelDoc } from './types.ts';

export interface ModelDiagnostic {
  code: 'duplicate-table' | 'duplicate-relationship' | 'duplicate-link' | 'missing-endpoint' | 'self-link' | 'type-mismatch' | 'ambiguous-path';
  severity: 'error' | 'warning';
  message: string;
  tableId?: string;
  relationshipId?: string;
}

/** Read-only model lint. It deliberately does not select or change SQL paths. */
export function modelDiagnostics(model: ModelDoc, rootId?: string): ModelDiagnostic[] {
  const issues: ModelDiagnostic[] = [];
  const tables = new Map(model.tables.map((table) => [table.id, table]));
  const seenTables = new Set<string>(), seenRelationships = new Set<string>();
  const links = new Map<string, string>();
  const graph = new Map<string, { to: string; cost: number }[]>();
  const add = (from: string, to: string, cost: number) => graph.set(from, [...(graph.get(from) ?? []), { to, cost }]);
  for (const table of model.tables) {
    if (seenTables.has(table.id)) issues.push({ code: 'duplicate-table', severity: 'error', tableId: table.id, message: `表标识重复：${table.label || table.name}。请检查模型来源。` });
    seenTables.add(table.id);
  }
  for (const rel of model.relationships) {
    const base = { relationshipId: rel.id };
    if (seenRelationships.has(rel.id)) issues.push({ ...base, code: 'duplicate-relationship', severity: 'error', message: '关联标识重复，可能无法准确选择或编辑这条关联。' });
    seenRelationships.add(rel.id);
    const from = tables.get(rel.fromTable), to = tables.get(rel.toTable);
    const fromCol = from?.columns.find((c) => c.name === rel.fromColumn);
    const toCol = to?.columns.find((c) => c.name === rel.toColumn);
    if (!from || !to || !fromCol || !toCol) {
      issues.push({ ...base, code: 'missing-endpoint', severity: 'error', message: `关联端点不存在：${from?.label || from?.name || rel.fromTable}.${rel.fromColumn} → ${to?.label || to?.name || rel.toTable}.${rel.toColumn}。` });
      continue;
    }
    if (rel.fromTable === rel.toTable) {
      issues.push({ ...base, code: 'self-link', severity: 'warning', tableId: from.id, message: `「${from.label || from.name}」存在自关联，当前查询引擎忽略同表自关联。` });
      continue;
    }
    const key = JSON.stringify([[rel.fromTable, rel.fromColumn], [rel.toTable, rel.toColumn]].sort((a, b) => JSON.stringify(a).localeCompare(JSON.stringify(b))));
    if (links.has(key)) issues.push({ ...base, code: 'duplicate-link', severity: 'warning', message: `「${from.label || from.name}」与「${to.label || to.name}」的同一字段对有重复关联（包含反向关联）。` });
    links.set(key, rel.id);
    if (fromCol.dataType !== toCol.dataType) issues.push({ ...base, code: 'type-mismatch', severity: 'warning', message: `关联字段类型不同：${fromCol.dataType} / ${toCol.dataType}。现有引擎按文本比较，请确认匹配语义与索引性能。` });
    if (!rel.active) continue;
    // Same positive weights as the existing SQL planner; direction is intentional.
    add(rel.fromTable, rel.toTable, rel.toCard === 'one' ? 1 : 1000);
    add(rel.toTable, rel.fromTable, rel.fromCard === 'one' ? 1 : 1000);
  }
  // Inspect one selected root, keeping the interaction bounded for large models.
  if (!rootId || !tables.has(rootId)) return issues;
  const distances = new Map<string, number>([[rootId, 0]]);
  const counts = new Map<string, number>([[rootId, 1]]);
  const visited = new Set<string>();
  while (true) {
    let current: string | undefined, best = Infinity;
    for (const [id, cost] of distances) if (!visited.has(id) && cost < best) { current = id; best = cost; }
    if (current === undefined) break;
    visited.add(current);
    for (const edge of graph.get(current) ?? []) {
      const next = best + edge.cost, previous = distances.get(edge.to) ?? Infinity;
      if (next < previous) {
        distances.set(edge.to, next);
        counts.set(edge.to, counts.get(current)!);
      } else if (next === previous) {
        counts.set(edge.to, Math.min(2, (counts.get(edge.to) ?? 0) + counts.get(current)!));
      }
    }
  }
  const root = tables.get(rootId)!;
  for (const [id, count] of counts) if (id !== rootId && count > 1) {
    const target = tables.get(id)!;
    issues.push({ code: 'ambiguous-path', severity: 'warning', tableId: id, message: `从「${root.label || root.name}」到「${target.label || target.name}」有多条同代价最短路径。现有引擎仍按原顺序选路，请确认业务口径。` });
  }
  return issues;
}
