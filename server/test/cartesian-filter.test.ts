import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Cell, ResultField, Visual, VisualType } from '../../shared/types.ts';
import { buildChart } from '../../web/src/visuals/chartOption.ts';
import { defaultFormat } from '../../web/src/visuals/defaults.ts';
import { BLANK } from '../../web/src/visuals/format.ts';
import { themeOf } from '../../web/src/visuals/theme.ts';

const axis: ResultField = { key: 'region', itemId: 'r', well: 'axis', role: 'dim', label: '地区', dataType: 'string', field: { table: 'sales', column: 'region' } };
const measure: ResultField = { key: 'sales', itemId: 's', well: 'values', role: 'measure', label: '销量', dataType: 'number' };
const wells: Visual['wells'] = { axis: [{ id: 'r', kind: 'column', field: axis.field }], values: [{ id: 's', kind: 'column', field: { table: 'sales', column: 'quantity' }, agg: 'sum' }] };
const build = (type: VisualType, rows: Cell[][], fields = [axis, measure], binding = wells) =>
  buildChart({ id: 'v', type, x: 0, y: 0, w: 400, h: 280, z: 1, format: {}, filters: [], wells: binding },
    defaultFormat(type), { main: { truncated: false, fields, rows }, warnings: [], ms: 0 },
    themeOf(undefined), null, { w: 400, h: 280 });

test('clustered keyboard choices reuse visible positive and negative series points', () => {
  for (const type of ['columnClustered', 'barClustered'] as const) {
    const { option, categoryPoints } = build(type, [['A', 5], ['B', 0], ['C', -2], ['D', null]]);
    assert.deepEqual(categoryPoints?.map(p => [p.name, p.legendName]), [['A', '销量'], ['C', '销量']]);
    assert.equal(categoryPoints![0]!.sel, option.series[0].data[0].sel);
    assert.equal(categoryPoints![1]!.sel, option.series[0].data[2].sel);
    assert.equal(build(type, [['B', 0], ['D', null]]).categoryPoints, undefined);
  }
});

test('display collisions distinguish SQL NULL, empty, literal text and typed values', () => {
  const { option, categoryPoints } = build('barClustered', [[null, 1], ['', 2], [BLANK, 3], [`${BLANK} · NULL`, 4], ['1', 5], [1, 6], ['普通分类', 7]]);
  assert.ok(categoryPoints);
  assert.deepEqual(categoryPoints.map(p => p.name), [`${BLANK} · NULL (2)`, `${BLANK} · 空字符串`, `${BLANK} · 文本`, `${BLANK} · NULL`, '1 · 文本', '1 · 数值', '普通分类']);
  assert.deepEqual(categoryPoints.map(p => [p.sel.filters[0]!.op, p.sel.filters[0]!.values]),
    [['isNull', []], ['in', ['']], ['in', [BLANK]], ['in', [`${BLANK} · NULL`]], ['in', ['1']], ['in', [1]], ['in', ['普通分类']]]);
  categoryPoints.forEach((p, i) => assert.equal(p.sel, option.series[0].data[i].sel));
});

test('the 60/61 boundary follows the existing ECharts dataZoom eligibility', () => {
  for (const type of ['columnClustered', 'barClustered'] as const) {
    const rows = Array.from({ length: 61 }, (_, i) => [`category-${i + 1}`, i + 1]);
    const short = build(type, rows.slice(0, 60));
    assert.equal(short.categoryPoints?.length, 60);
    assert.deepEqual(short.option.dataZoom, []);
    const long = build(type, rows);
    assert.equal(long.categoryPoints, undefined);
    assert.deepEqual(long.option.dataZoom.map((z: { type: string }) => z.type), ['inside', 'slider']);
    assert.equal(long.option.series[0].data.length, 61);
  }
});

test('unsupported types, legends, multi-field charts and unbound dimensions have no picker', () => {
  const rows = [['A', 4]];
  for (const type of ['columnStacked', 'barStacked', 'column100', 'bar100', 'line', 'area', 'combo'] as const)
    assert.equal(build(type, rows).categoryPoints, undefined);
  assert.equal(build('columnClustered', rows, [axis, measure], { ...wells, legend: wells.axis }).categoryPoints, undefined);
  assert.equal(build('columnClustered', [['A', 4, 'A']], [axis, measure, { ...axis, well: 'legend' }]).categoryPoints, undefined);
  assert.equal(build('columnClustered', [['A', 4, 8]], [axis, measure, { ...measure, itemId: 'v2' }]).categoryPoints, undefined);
  assert.equal(build('columnClustered', rows, [{ ...axis, field: undefined }, measure]).categoryPoints, undefined);
  assert.equal(build('columnClustered', rows, [axis, measure], { ...wells, axis: [...wells.axis!, ...wells.axis!] }).categoryPoints, undefined);
});
