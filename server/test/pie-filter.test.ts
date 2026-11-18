import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ResultField, Visual, VisualData } from '../../shared/types.ts';
import { buildChart } from '../../web/src/visuals/chartOption.ts';
import { defaultFormat } from '../../web/src/visuals/defaults.ts';
import { themeOf } from '../../web/src/visuals/theme.ts';

const category: ResultField = { key: 'region', itemId: 'r', well: 'axis', role: 'dim', label: '地区', dataType: 'string', field: { table: 'sales', column: 'region' } };
const value: ResultField = { key: 'sales', itemId: 's', well: 'values', role: 'measure', label: '销量', dataType: 'number' };
const data: VisualData = { main: { truncated: false, fields: [category, value], rows: [['A', 4], [null, 2], ['B', 0], ['C', -3], ['D', null]] }, warnings: [], ms: 0 };
const visual: Visual = { id: 'v', type: 'pie', x: 0, y: 0, w: 400, h: 280, z: 1, format: {}, filters: [],
  wells: { axis: [{ id: 'r', kind: 'column', field: category.field }] } };
const build = (v: Visual, d: VisualData) => buildChart(v, defaultFormat(v.type), d, themeOf(undefined), null, { w: 400, h: 280 });

test('pie and donut expose the exact point objects of their painted category slices', () => {
  for (const type of ['pie', 'donut'] as const) {
    const { pieSlices, option } = build({ ...visual, type }, data);
    assert.deepEqual(pieSlices?.map(slice => slice.name), ['A', '（空白）']);
    pieSlices!.forEach((slice, i) => assert.equal(slice.sel, option.series[0].data[i].sel));
    assert.equal(pieSlices![1]!.sel.filters[0]!.op, 'isNull');
  }
});

test('unbound, ambiguous and entirely unpainted pies expose no category picker', () => {
  assert.equal(build({ ...visual, wells: {} }, data).pieSlices, undefined);
  assert.equal(build({ ...visual, wells: { axis: [...visual.wells.axis!, ...visual.wells.axis!] } }, data).pieSlices, undefined);
  assert.equal(build(visual, { ...data, main: { truncated: false, fields: [category, value, { ...category, well: 'other' }], rows: [['A', 4, 'X']] } }).pieSlices, undefined);
  assert.equal(build(visual, { ...data, main: { truncated: false, fields: [category, value], rows: [['A', 0]] } }).pieSlices, undefined);
});
