import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModelDoc, Visual, WellItem } from '../../shared/types.ts';
import { needsConversionReview, planChartConversion } from '../../web/src/editor/chart-conversion.ts';
import { applyChartTypeChange, prepareChartTypeChange, selectedVisual, updateVisual, useEditor } from '../../web/src/editor/store.ts';

const col = (id: string, column: string, props: Partial<WellItem>): WellItem =>
  ({id, kind: 'column', field: {table: 'production_orders', column}, ...props});
function original(): Visual {
  return {id: 'trend', type: 'columnClustered', x: 10, y: 27, w: 500, h: 270, z: 2, filters: [],
    format: {title: {text: '每月计划与完成量'}},
    wells: {axis: [col('month', 'order_date', {grain: 'month', agg: 'none'})],
      values: [col('plan', 'planned_quantity', {agg: 'sum', label: '计划'}),
        col('done', 'completed_quantity', {agg: 'sum', label: '完成', format: {decimals: 0}})]},
    sort: {itemId: 'done', dir: 'desc'}, topN: {itemId: 'done', n: 5, dir: 'top'}};
}
function setup() {
  const visual = original();
  const model: ModelDoc = {tables: [], relationships: [], measures: []};
  useEditor.setState({loaded: true, view: 'report', rightTab: 'build', reportId: 'r', pageId: 'p', model,
    doc: {filters: [], theme: {mode: 'light', palette: 'default'}, pages: [{id: 'p', name: '生产', width: 1280, height: 960, filters: [], visuals: [visual, {...original(), id: 'other'}]}]},
    selectedId: visual.id, selectedIds: [visual.id], selectedLinkId: null, past: [], future: []});
  return visual;
}

test('monthly clustered column to pie previews the exact dropped binding and both dependent settings without mutation', () => {
  const v = original(), snapshot = structuredClone(v);
  const plan = planChartConversion(v, 'pie');
  assert.deepEqual(v, snapshot);
  assert.deepEqual(plan.dropped, [{wellKey: 'values', item: v.wells.values[1]}]);
  assert.ok(needsConversionReview(plan)); assert.ok(plan.clearSort); assert.ok(plan.clearTopN);
  assert.deepEqual(plan.wells.axis[0], {...v.wells.axis[0], agg: undefined});
  assert.deepEqual(plan.wells.values, [v.wells.values[0]]);
  assert.deepEqual(plan.wells.axis.map(f => f.id), ['month']); assert.deepEqual(plan.wells.values.map(f => f.id), ['plan']);
});

test('a lossless column/bar switch retains original wells, bindings, sort and Top N; a no-op is also quiet', () => {
  const v = original();
  for (const target of ['barClustered', 'columnClustered'] as const) {
    const plan = planChartConversion(v, target);
    assert.equal(plan.wells, v.wells); assert.equal(needsConversionReview(plan), false);
  }
  v.sort!.itemId = 'plan';
  const pie = planChartConversion(v, 'pie');
  assert.equal(pie.clearSort, false); assert.equal(pie.clearTopN, true);
});

test('redistribution without loss keeps dimension-first table ordering, IDs, grains and aggregation', () => {
  const v = original(), plan = planChartConversion(v, 'table');
  assert.equal(needsConversionReview(plan), false);
  assert.deepEqual(plan.wells.columns.map(item => [item.id, item.agg]), [['month','none'],['plan','sum'],['done','sum']]);
  assert.equal(plan.wells.columns[0].grain, 'month');
});

test('dropping dimension hierarchy/unknown wells, or clearing an already-invalid reference, remains visible in the plan', () => {
  const v = original();
  v.wells.axis.push(col('dept', 'department_id', {agg: 'none'}));
  v.wells.old = [col('legacy', 'quality', {agg: 'sum'})];
  const pie = planChartConversion(v, 'pie');
  assert.deepEqual(pie.dropped.map(d => d.item.id), ['dept','done','legacy']);
  const stale = original(); stale.sort!.itemId = 'removed';
  const noLostFields = planChartConversion(stale, 'barClustered');
  assert.deepEqual(noLostFields.dropped, []); assert.ok(noLostFields.clearSort); assert.ok(needsConversionReview(noLostFields));
});

test('preparing enters no history; applying, undoing and redoing are one exact document change', () => {
  const source = setup(), s = useEditor.getState(), before = s.doc;
  const review = prepareChartTypeChange(source.id, 'pie')!;
  assert.deepEqual(useEditor.getState().doc, before); assert.equal(useEditor.getState().past.length, 0);
  assert.ok(applyChartTypeChange(review));
  const after = useEditor.getState(), converted = selectedVisual(after)!;
  assert.equal(converted.type, 'pie'); assert.deepEqual(converted.wells, review.plan.wells);
  assert.equal(converted.sort, undefined); assert.equal(converted.topN, undefined);
  assert.equal(converted.format, source.format); assert.equal(after.past.length, 1);
  assert.equal(applyChartTypeChange(review), false, 'a pending choice cannot be committed twice');
  after.undo(); assert.deepEqual(useEditor.getState().doc, before); assert.equal(useEditor.getState().past.length, 0);
  useEditor.getState().redo(); assert.deepEqual(useEditor.getState().doc, after.doc);
});

test('selection, source, model, view, page or report changes invalidate the reviewed request without a partial write', () => {
  for (const alter of [
    () => useEditor.getState().set({selectedId: 'other'}),
    () => updateVisual('trend', v => { v.wells.values[1].agg = 'avg'; }),
    () => updateVisual('trend', v => { v.topN!.n = 7; }),
    () => useEditor.setState({model: structuredClone(useEditor.getState().model)}),
    () => useEditor.setState({view: 'model'}),
    () => useEditor.setState({pageId: 'changed'}),
    () => useEditor.setState({reportId: 'another'}),
  ]) {
    setup(); const review = prepareChartTypeChange('trend', 'pie')!;
    alter();
    const s = useEditor.getState();
    assert.equal(applyChartTypeChange(review), false);
    assert.equal(useEditor.getState().doc, s.doc); assert.equal(useEditor.getState().past, s.past);
  }
});

test('a conversion is applied only to the selected page even when imported visual IDs repeat across pages', () => {
  const source = setup(), {doc} = useEditor.getState(), first = doc.pages[0], second = {...first, id: 'second', visuals: [structuredClone(source)]};
  useEditor.setState({doc: {...doc, pages: [first, second]}, pageId: second.id});
  const review = prepareChartTypeChange(source.id, 'pie')!;
  assert.equal(review.source, second.visuals[0]); assert.ok(applyChartTypeChange(review));
  const after = useEditor.getState().doc.pages;
  assert.equal(after[0], first); assert.equal(after[0].visuals[0].type, 'columnClustered');
  assert.equal(after[1].visuals[0].type, 'pie');
});
