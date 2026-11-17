import assert from 'node:assert/strict';
import { test } from 'node:test';
import { modelDiagnostics } from '../../shared/model-diagnostics.ts';
import type { ModelDoc, ModelTable, Relationship } from '../../shared/types.ts';

const table = (id: string): ModelTable => ({ id, name: id, schema: 's', kind: 'table', x: 0, y: 0,
  columns: [{ name: 'id', dbType: 'int', dataType: 'number', nullable: false }] });
const rel = (id: string, fromTable: string, toTable: string): Relationship => ({
  id, fromTable, toTable, fromColumn: 'id', toColumn: 'id', fromCard: 'one', toCard: 'one', active: true,
});
const model = (relationships: Relationship[], ids = ['a', 'b', 'c', 'd']): ModelDoc => ({ tables: ids.map(table), relationships, measures: [] });

test('model diagnostics detects equal weighted paths without changing model or relationship order', () => {
  const m = model([rel('ab', 'a', 'b'), rel('ac', 'a', 'c'), rel('bd', 'b', 'd'), rel('cd', 'c', 'd')]);
  const before = JSON.stringify(m);
  const findings = modelDiagnostics(m, 'a');
  assert.deepEqual(findings.filter((i) => i.code === 'ambiguous-path').map((i) => i.tableId), ['d']);
  assert.equal(JSON.stringify(m), before);
  assert.equal(modelDiagnostics(m).filter((i) => i.code === 'ambiguous-path').length, 0, 'path check needs an explicit root');
});

test('model diagnostics respects up/down weights and inactive edges', () => {
  const m = model([rel('ab', 'a', 'b'), rel('ac', 'a', 'c'), rel('bd', 'b', 'd'), { ...rel('cd', 'c', 'd'), toCard: 'many' }]);
  assert.equal(modelDiagnostics(m, 'a').filter((i) => i.code === 'ambiguous-path').length, 0);
  m.relationships[3] = { ...rel('cd', 'c', 'd'), active: false };
  assert.equal(modelDiagnostics(m, 'a').filter((i) => i.code === 'ambiguous-path').length, 0);
});

test('model diagnostics reports dangling columns/tables, self links, duplicate IDs and reversed links', () => {
  const m = model([
    rel('ab', 'a', 'b'), rel('ba', 'b', 'a'), rel('self', 'a', 'a'),
    rel('gone', 'a', 'missing'), { ...rel('ab', 'a', 'b'), toColumn: 'gone' },
  ]);
  m.tables.push(table('a'));
  const codes = modelDiagnostics(m, 'a').map((i) => i.code);
  for (const code of ['duplicate-table', 'duplicate-link', 'self-link', 'missing-endpoint', 'duplicate-relationship']) assert.ok(codes.includes(code as any), code);
  assert.equal(codes.filter((c) => c === 'missing-endpoint').length, 2);
});

test('model diagnostics flags mismatched types and never treats the check as live cardinality verification', () => {
  const m = model([rel('ab', 'a', 'b')], ['a', 'b']);
  m.tables[1]!.columns[0]!.dataType = 'string';
  const findings = modelDiagnostics(m, 'a');
  assert.equal(findings.length, 1);
  assert.equal(findings[0]!.code, 'type-mismatch');
  assert.match(findings[0]!.message, /按文本比较/);
});

test('model diagnostics handles isolated/unknown roots and cycles without looping', () => {
  assert.deepEqual(modelDiagnostics(model([], ['a']), 'missing'), []);
  assert.deepEqual(modelDiagnostics(model([], ['a']), 'a'), []);
  const m = model([rel('ab', 'a', 'b'), rel('bc', 'b', 'c'), rel('ca', 'c', 'a')], ['a', 'b', 'c']);
  assert.deepEqual(modelDiagnostics(m, 'a'), []);
});
