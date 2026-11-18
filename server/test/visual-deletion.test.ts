import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ButtonAction, Page, ReportDoc, Visual } from '../../shared/types.ts';
import { scopedDoc } from '../../shared/access.ts';
import { planVisualDeletion } from '../../web/src/editor/visual-deletion.ts';
import { applyVisualDeletion, prepareVisualDeletion, removeVisuals, useEditor, visualDeletionIsCurrent } from '../../web/src/editor/store.ts';

const visual = (id: string, type: Visual['type'], title = id): Visual => ({
  id, type, x: 0, y: 0, w: 80, h: 40, z: 1, format: {title: {text: title}}, filters: [], wells: {},
});
const button = (id: string, action: ButtonAction): Visual => ({...visual(id, 'actionButton'), buttonAction: action});
const go = (id = 'go', source = 'source', label = '选择客户') => button(id,
  {kind: 'reportParameter', label, sourceVisualId: source, reportId: 'private_destination', pageId: 'private_receiver'});
const excel = (id = 'xlsx', target = 'table', label = '下载订单') => button(id, {kind: 'exportExcel', label, targetVisualId: target});
const page = (id: string, visuals: Visual[]): Page => ({id, name: id, width: 1280, height: 720, filters: [], visuals});
const doc = (pages: Page[]): ReportDoc => ({pages, theme: {mode: 'light', palette: 'default'}, filters: []});
function fixture() {
  const s = visual('source', 'slicer', '客户筛选'), detail = visual('table', 'table', '订单明细');
  const here = page('p', [s, detail, go(), excel(), visual('card', 'card'), go('another', 'unused', '无关按钮')]);
  here.links = [{id: 'line', from: {id: 'source', side: 'right'}, to: {id: 'card', side: 'left'}}];
  const other = page('q', [visual('source', 'slicer', '另页同 ID'), go('other', 'source', '另页私用按钮')]);
  const saved = doc([here, other]);
  useEditor.setState({loaded: true, view: 'report', reportId: 'r', pageId: 'p', doc: saved,
    selectedIds: ['source'], selectedId: 'source', selectedLinkId: null, past: [], future: []});
  return {s, detail, here, other, saved};
}

test('plan reports the visible surviving parameter/Excel buttons, uses captions, and does not expose remote IDs', () => {
  const {here, saved} = fixture(), before = structuredClone(saved);
  const plan = planVisualDeletion(here, ['source', 'table', 'source']);
  assert.deepEqual(plan.ids, ['source', 'table']);
  assert.deepEqual(plan.affected, [
    {buttonId: 'go', label: '选择客户', kind: 'reportParameter', sourceTitle: '客户筛选'},
    {buttonId: 'xlsx', label: '下载订单', kind: 'exportExcel', sourceTitle: '订单明细'},
  ]);
  assert.doesNotMatch(JSON.stringify(plan.affected), /private_destination|private_receiver|另页私用|无关按钮/);
  assert.deepEqual(saved, before);
});

test('group expansion reports a surviving sibling but not a dependent included in the deletion', () => {
  const {here} = fixture();
  for (const v of here.visuals.filter(v => ['source', 'go', 'table'].includes(v.id))) v.groupId = 'g';
  const picked = planVisualDeletion(here, ['source']);
  assert.deepEqual(picked.ids, ['source', 'table', 'go']); assert.deepEqual(picked.affected.map(b => b.buttonId), ['xlsx']);
  assert.deepEqual(planVisualDeletion(here, [...picked.ids, 'xlsx']).affected, []);
  assert.deepEqual(planVisualDeletion(here, ['card']).affected, []);
  assert.deepEqual(planVisualDeletion(here, ['missing']), {ids: [], affected: []});
});

test('scoped-out, wrong-kind and malformed action links cannot enter a delete warning', () => {
  const {here, saved} = fixture();
  here.visuals.push(go('wrong', 'table', '错误'), {...go('malformed'), buttonAction: {kind:'reportParameter',label:'不完整'} as ButtonAction});
  const scoped = scopedDoc(saved, {tables:[], relationships:[], measures:[]},
    {actions:['design'], pageIds:['p'], visualIds:['source','table','xlsx','wrong','malformed'],
      hiddenBlockIds:[], deniedFields:[], filters:[], managed:true});
  assert.deepEqual(planVisualDeletion(scoped.pages[0], ['source','table']).affected.map(v => v.buttonId), ['xlsx']);
});

test('preparation/cancel does not edit history; confirm, undo and redo are single page-scoped snapshots', () => {
  const {saved, other} = fixture(), s = useEditor.getState();
  const plan = prepareVisualDeletion(['source'])!;
  assert.equal(s.doc, saved); assert.equal(s.past.length, 0); assert.equal(s.future.length, 0);
  removeVisuals(['source']); // No accidentally unreviewed removal via the legacy primitive.
  assert.equal(useEditor.getState().doc, saved); assert.equal(useEditor.getState().past.length, 0);
  assert.equal(applyVisualDeletion(plan), true);
  const after = useEditor.getState();
  assert.equal(after.doc.pages[1], other); assert.equal(after.doc.pages[1].visuals[0].id, 'source');
  assert.deepEqual(after.doc.pages[0].links, []); assert.ok(!after.doc.pages[0].visuals.some(v => v.id === 'source'));
  assert.equal(after.doc.pages[0].visuals.find(v => v.id === 'go'), saved.pages[0].visuals.find(v => v.id === 'go'));
  assert.equal(after.past.length, 1); assert.deepEqual(after.selectedIds, []); assert.equal(applyVisualDeletion(plan), false);
  after.undo(); assert.equal(useEditor.getState().doc, saved); assert.equal(useEditor.getState().past.length, 0);
  useEditor.getState().redo(); assert.equal(useEditor.getState().doc, after.doc);
});

test('changed report, page, selection, source, remaining button or group invalidates approval without a write', () => {
  for (const alter of [
    () => useEditor.setState({reportId: 'other'}),
    () => useEditor.setState({view: 'model'}),
    () => useEditor.getState().set({pageId: 'q'}),
    () => useEditor.getState().set({selectedId: 'table'}),
    () => useEditor.getState().set({selectedLinkId: 'line'}),
    () => useEditor.getState().change(d => {d.doc.pages[0].visuals[0].format.title.text = '重命名';}),
    () => useEditor.getState().change(d => {d.doc.pages[0].visuals[2] = go('go', 'table');}),
    () => useEditor.getState().change(d => {d.doc.pages[0].visuals.push(go('new-dependent'));}),
    () => useEditor.getState().change(d => {d.doc.pages[0].visuals[2] = go('go', 'source', '另一个按钮名称');}),
    () => useEditor.getState().change(d => {d.doc.pages[0].visuals = d.doc.pages[0].visuals.filter(v => v.id !== 'go');}),
    () => useEditor.getState().change(d => {for (const v of d.doc.pages[0].visuals.slice(0, 2)) v.groupId = 'new';}),
    () => useEditor.getState().change(d => {d.doc.pages[0].links![0].label = 'New connector label';}),
  ]) {
    fixture(); const pending = prepareVisualDeletion(['source'])!; alter();
    const before = useEditor.getState(); assert.equal(visualDeletionIsCurrent(pending), false);
    assert.equal(applyVisualDeletion(pending), false); assert.equal(useEditor.getState().doc, before.doc); assert.equal(useEditor.getState().past, before.past);
  }
});

test('an unrelated local edit is preserved when reviewed components are removed and undone', () => {
  fixture(); const review = prepareVisualDeletion(['source'])!;
  useEditor.getState().change(d => { d.doc.pages[0].visuals.find(v => v.id === 'card')!.format.title.text = 'Updated elsewhere'; });
  const beforeDelete = useEditor.getState().doc; assert.equal(visualDeletionIsCurrent(review), true);
  assert.equal(applyVisualDeletion(review), true);
  assert.equal(useEditor.getState().doc.pages[0].visuals.find(v => v.id === 'card')!.format.title.text, 'Updated elsewhere');
  useEditor.getState().undo(); assert.equal(useEditor.getState().doc, beforeDelete);
});
