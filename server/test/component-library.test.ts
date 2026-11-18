import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import * as styles from '../../web/src/editor/style-templates.ts';
import * as preferences from '../../web/src/editor/component-preferences.ts';
import * as library from '../../web/src/editor/component-library.ts';
import * as visuals from '../../shared/visuals.ts';
import { isChart } from '../../web/src/visuals/defaults.ts';
import { addVisual, addLibraryComponent, currentPage, useEditor, getDrag, setDrag } from '../../web/src/editor/store.ts';
import type { ReportFull } from '../../shared/types.ts';

test('library exposes only existing semantic renderers, with unique types and complete categories', () => {
  const custom = ['statusCard', 'rankingCard', 'actionButton', 'progressCard', 'trendKpi', 'card', 'multiCard', 'table', 'matrix', 'parentChildTable', 'slicer', 'text', 'flowCard', 'colorCards'];
  assert.equal(library.COMPONENT_TYPES.length, 36);
  assert.equal(new Set(library.COMPONENT_TYPES).size, 36);
  for (const type of library.COMPONENT_TYPES) {
    assert.ok(isChart(type) || custom.includes(type), type);
    assert.ok(visuals.VISUAL_WELLS[type]);
    assert.ok(library.searchComponents('', library.componentGroup(type)).includes(type));
  }
  assert.deepEqual(library.searchComponents('  LINE  '), ['line']);
  assert.deepEqual(library.searchComponents('parentChild'), ['parentChildTable']);
  assert.deepEqual(library.searchComponents('切片', 'controls'), ['slicer']);
  assert.deepEqual(library.searchComponents('line', 'tables'), []);
  assert.deepEqual(library.searchComponents('heatmap'), ['heatmap']);
  assert.deepEqual(library.searchComponents('热力图', 'charts'), ['heatmap']);
  assert.deepEqual(visuals.VISUAL_WELLS.heatmap.map(w => [w.key, w.accepts, w.max]), [['x', 'dim', 1], ['y', 'dim', 1], ['values', 'measure', 1]]);
});

const transformed = await transformWithOxc(readFileSync(new URL('../../web/src/editor/ComponentLibrary.tsx', import.meta.url), 'utf8'), 'ComponentLibrary.tsx', { jsx: { runtime: 'automatic' } });
const compiled = transformed.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g, (_all, bindings, name) => `const {${bindings.replace(/\bas\b/g, ':')}} = require(${JSON.stringify(name)});`).replace('export function ComponentLibrary', 'function ComponentLibrary') + '\nexports.ComponentLibrary = ComponentLibrary;';
function nodes(n: any): any[] { return Array.isArray(n) ? n.flatMap(nodes) : n?.props ? [n, ...nodes(n.props.children)] : []; }
test('library search and category clicks insert real store objects without converting selection; undo/redo and serialization preserve bindings', () => {
  useEditor.getState().load({ id: 'r', name: 'Library test', datasourceId: 'd', model: { tables: [], measures: [], relationships: [] }, doc: { pages: [{ id: 'p', name: 'Page', width: 1280, height: 720, filters: [], visuals: [] }], filters: [], theme: { mode: 'light', palette: 'default' } } } as unknown as ReportFull);
  const existing = addVisual('table')!;
  useEditor.getState().change(d => { d.doc.pages[0]!.visuals[0]!.wells = { values: [{ id: 'field', kind: 'column', field: { table: 't', column: 'amount' }, agg: 'sum' }] }; });
  const before = structuredClone(currentPage(useEditor.getState())!.visuals[0]);
  let index = 0; const hooks: any[] = []; const exports: any = {};
  vm.runInNewContext(compiled, { exports, require: (name: string) => {
    if (name === 'react') return { useId: () => 'test-search-hint', useRef: () => ({current:null}), useEffect: () => {}, useState: (value: any) => { const i = index++; if (!(i in hooks)) hooks[i] = typeof value === 'function' ? value() : value; return [hooks[i], (next: any) => hooks[i] = next]; } };
    if (name === 'react/jsx-runtime') return { jsx: (type: any, props: any) => ({ type, props }), jsxs: (type: any, props: any) => ({ type, props }) };
    if (name === './component-preferences.ts') return preferences;
    if (name === './style-templates.ts') return styles;
    if (name === './store.ts') return { setDrag };
    if (name === './component-library.ts') return library;
    if (name === '../../../shared/visuals.ts') return visuals;
    return {};
  } });
  const render = () => { index = 0; return nodes(exports.ComponentLibrary({ onInsert: addVisual })); };
  render().find(n => n.type === 'input').props.onChange({ target: { value: 'line' } });
  let tiles = render().filter(n => n.props['data-component-type']);
  assert.equal(tiles.length, 1);
  for (const button of render().filter(n => n.type === 'button')) assert.equal(nodes(button.props.children).some(n => n.type === 'button'), false, 'interactive controls are siblings, not nested');
  assert.ok(render().some(n => n.props['aria-label'] === '收藏折线图'));
  assert.equal(tiles[0].props.type, 'button', 'native button provides Enter/Space activation');
  assert.equal(tiles[0].props.draggable, true);
  const transfer = { effectAllowed: '', setData: () => {} };
  tiles[0].props.onDragStart({ dataTransfer: transfer });
  assert.equal(transfer.effectAllowed, 'copy');
  assert.equal(getDrag()?.kind, 'component');
  assert.equal((getDrag() as { type: string }).type, 'line');
  assert.equal(currentPage(useEditor.getState())!.visuals.length, 1, 'starting a drag never inserts');
  tiles[0].props.onDragEnd();
  assert.equal(getDrag(), null, 'outside drop / Escape dragend clears payload without inserting');
  tiles[0].props.onClick();
  const added = useEditor.getState().selectedId!;
  assert.notEqual(added, existing);
  assert.equal(currentPage(useEditor.getState())!.visuals[1]!.type, 'line');
  assert.deepEqual(currentPage(useEditor.getState())!.visuals[0], before);
  useEditor.getState().undo();
  assert.equal(currentPage(useEditor.getState())!.visuals.length, 1);
  useEditor.getState().redo();
  assert.equal(currentPage(useEditor.getState())!.visuals[1]!.id, added);
  const doc = JSON.parse(JSON.stringify(useEditor.getState().doc));
  assert.deepEqual(doc.pages[0].visuals[0], before);
  assert.equal(doc.pages[0].visuals[1].type, 'line');
  render().find(n => n.type === 'input').props.onChange({ target: { value: '' } });
  render().find(n => n.type === 'button' && n.props.children === '控件').props.onClick();
  tiles = render().filter(n => n.props['data-component-type']);
  assert.deepEqual(tiles.map(n => n.props['data-component-type']), ['slicer', 'actionButton']);
  tiles[0].props.onClick();
  assert.equal(currentPage(useEditor.getState())!.visuals[2]!.type, 'slicer');
  const search = () => render().find(n => n.type === 'input');
  search().props.onChange({target:{value:'不存在'}});
  let prevented = 0;
  const key = (key: string, isComposing = false) => search().props.onKeyDown({key,nativeEvent:{isComposing},preventDefault:()=>prevented++,stopPropagation:()=>{}});
  key('Enter'); assert.equal(prevented,0,'empty results must not consume Enter');
  key('Escape',true); assert.equal(search().props.value,'不存在','IME Escape must not reset search');
  key('Escape'); assert.equal(search().props.value,'');
  assert.deepEqual(render().filter(n=>n.props['data-component-type']).map(n=>n.props['data-component-type']),['slicer','actionButton'],'Escape preserves category');
  key('Enter'); assert.equal(currentPage(useEditor.getState())!.visuals.length,3,'search Enter never inserts a component');
  render().find(n=>n.type==='button' && n.props.children==='重置筛选').props.onClick();
  assert.equal(render().filter(n=>n.props['data-component-type']).length,36,'reset restores all categories');

});

test('component drop validates type and position, preserves existing wells, clamps tiny edges and participates in history', () => {
  useEditor.getState().load({ id: 'r', name: 'Drag test', datasourceId: 'd', model: { tables: [], measures: [], relationships: [] }, doc: { pages: [{ id: 'p', name: 'Page', width: 1280, height: 720, filters: [], visuals: [] }], filters: [], theme: { mode: 'light', palette: 'default' } } } as unknown as ReportFull);
  addVisual('table');
  const original = structuredClone(currentPage(useEditor.getState())!.visuals);
  for (const type of ['__proto__', 'constructor', 'unknown', null]) assert.equal(addLibraryComponent(type, { x: 10, y: 10 }), null);
  for (const at of [{x: NaN, y: 3}, {x: 3, y: Infinity}, {x:-1,y:2}, {x:1281,y:2}, {x:3,y:721}]) assert.equal(addLibraryComponent('card', at), null);
  assert.equal(currentPage(useEditor.getState())!.visuals.length, 1);
  const id = addLibraryComponent('card', {x:640,y:360});
  const card = currentPage(useEditor.getState())!.visuals[1]!;
  assert.equal(useEditor.getState().selectedId, id);
  assert.equal(card.x, 532); assert.equal(card.y, 300);
  assert.deepEqual(currentPage(useEditor.getState())!.visuals[0], original[0]);
  useEditor.getState().undo(); assert.equal(currentPage(useEditor.getState())!.visuals.length, 1);
  useEditor.getState().redo(); assert.equal(currentPage(useEditor.getState())!.visuals[1]!.id, id);
  useEditor.getState().change(d => { d.doc.pages[0]!.width=101; d.doc.pages[0]!.height=51; });
  addLibraryComponent('table', {x:101,y:51});
  const tiny = currentPage(useEditor.getState())!.visuals.at(-1)!;
  assert.deepEqual([tiny.x,tiny.y,tiny.w,tiny.h], [0,0,101,51]);
  const saved = JSON.parse(JSON.stringify(useEditor.getState().doc));
  assert.deepEqual(saved.pages[0].visuals.at(-1), tiny);
});
