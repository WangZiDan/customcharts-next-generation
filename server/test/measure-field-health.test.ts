import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModelDoc, Visual } from '../../shared/types.ts';
import { brokenMeasuresOf, measureLeafFields, measuresUsingTable, missingMeasureFields } from '../../shared/measure-health.ts';
import { hasRemovableMissingFields, withoutMissingFields } from '../../web/src/editor/actions.ts';
import { DIALECTS } from '../src/db/dialect.ts';
import { queryVisual } from '../src/engine/visual.ts';
import { QueryError } from '../src/engine/sql.ts';

// Synthetic model: 毛利 = SUM(qty) − SUM(cost), but cost is no longer in the model.
const model: ModelDoc = {
  tables: [
    { id: 'orders', schema: 's', name: 'orders', kind: 'table', x: 0, y: 0, columns: [{ name: 'qty', dataType: 'number', dbType: 'int', nullable: false }, { name: 'region', dataType: 'string', dbType: 'text', nullable: false }] },
    { id: 'plan', schema: 's', name: 'plan', kind: 'table', x: 0, y: 0, columns: [{ name: 'target', dataType: 'number', dbType: 'int', nullable: false }] },
  ],
  relationships: [],
  measures: [
    { id: 'margin', name: '毛利', table: 'orders', expr: { t: 'op', op: '-', a: { t: 'agg', agg: 'sum', field: { table: 'orders', column: 'qty' } }, b: { t: 'agg', agg: 'sum', field: { table: 'orders', column: 'cost' } } } },
    { id: 'total', name: '数量', table: 'orders', expr: { t: 'agg', agg: 'sum', field: { table: 'orders', column: 'qty' } } },
    { id: 'rate', name: '达成率', table: 'orders', expr: { t: 'op', op: '/', a: { t: 'agg', agg: 'sum', field: { table: 'orders', column: 'qty' } }, b: { t: 'agg', agg: 'sum', field: { table: 'plan', column: 'target' } } } },
  ],
};
const card = (measureId: string): Visual => ({ id: 'v', type: 'card', x: 0, y: 0, w: 200, h: 100, z: 1, wells: { values: [{ id: 'i', kind: 'measure', measureId }] }, filters: [], format: {} });

test('finds missing fields inside an existing computed measure, de-duplicated and in reading order', () => {
  assert.deepEqual(measureLeafFields(model.measures[0]!.expr), [{ table: 'orders', column: 'qty' }, { table: 'orders', column: 'cost' }]);
  assert.deepEqual(missingMeasureFields(model, model.measures[0]!), [{ table: 'orders', column: 'cost' }]);
  assert.deepEqual(missingMeasureFields(model, model.measures[1]!), []);
  const broken = brokenMeasuresOf(model, card('margin'));
  assert.equal(broken.length, 1);
  assert.equal(broken[0]!.measure.name, '毛利');
  assert.deepEqual(broken[0]!.fields, [{ table: 'orders', column: 'cost' }]);
  assert.deepEqual(brokenMeasuresOf(model, card('total')), []);
  assert.deepEqual(brokenMeasuresOf(model, card('deleted')), [], 'a deleted measure is handled by the existing replacement flow');
});

test('“移除失效字段” is offered only when it would change the visual', () => {
  const broken = card('margin');
  assert.deepEqual(withoutMissingFields(broken, model).wells, broken.wells, 'removal cannot fix a field inside a measure');
  assert.equal(hasRemovableMissingFields(broken, model), false);
  assert.equal(hasRemovableMissingFields(card('deleted'), model), true);
  const column: Visual = { ...card('total'), wells: { values: [{ id: 'c', kind: 'column', field: { table: 'orders', column: 'gone' } }] } };
  assert.equal(hasRemovableMissingFields(column, model), true);
  assert.equal(hasRemovableMissingFields(card('total'), model), false);
});

test('table removal names every measure it would delete, including cross-table expressions', () => {
  assert.deepEqual(measuresUsingTable(model, 'plan').map(m => m.name), ['达成率']);
  assert.deepEqual(measuresUsingTable(model, 'orders').map(m => m.name), ['毛利', '数量', '达成率']);
});

test('query names the measure and missing field before touching the database', async () => {
  let calls = 0;
  const driver = new Proxy({}, { get: () => () => { calls++; throw new Error('must not query'); } });
  const ctx = { dsId: 'measure-health', model, dialect: DIALECTS.sqlite, driver, sql: [] as string[], warnings: new Set<string>() } as any;
  await assert.rejects(queryVisual(ctx, card('margin'), []), (e: unknown) =>
    e instanceof QueryError && e.code === 'missing_field' && /指标「毛利」/.test(e.message) && /「cost」/.test(e.message) && !/视觉对象中移除/.test(e.message));
  assert.equal(calls, 0);
  assert.equal(ctx.sql.length, 0);
});
