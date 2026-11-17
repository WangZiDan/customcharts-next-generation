import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import * as library from '../../web/src/editor/component-library.ts';
import * as visuals from '../../shared/visuals.ts';
import { isChart } from '../../web/src/visuals/defaults.ts';
import { addVisual, currentPage, useEditor } from '../../web/src/editor/store.ts';
import type { ReportFull } from '../../shared/types.ts';

test('library exposes only existing semantic renderers, with unique types and complete categories', () => {
  const custom = ['actionButton', 'trendKpi', 'card', 'multiCard', 'table', 'matrix', 'parentChildTable', 'slicer', 'text', 'flowCard', 'colorCards'];
  assert.equal(library.COMPONENT_TYPES.length, 28);
  assert.equal(new Set(library.COMPONENT_TYPES).size, 28);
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
    if (name === 'react') return { useState: (value: any) => { const i = index++; if (!(i in hooks)) hooks[i] = value; return [hooks[i], (next: any) => hooks[i] = next]; } };
    if (name === 'react/jsx-runtime') return { jsx: (type: any, props: any) => ({ type, props }), jsxs: (type: any, props: any) => ({ type, props }) };
    if (name === './component-library.ts') return library;
    if (name === '../../../shared/visuals.ts') return visuals;
    return {};
  } });
  const render = () => { index = 0; return nodes(exports.ComponentLibrary({ onInsert: addVisual })); };
  render().find(n => n.type === 'input').props.onChange({ target: { value: 'line' } });
  let tiles = render().filter(n => n.props['data-component-type']);
  assert.equal(tiles.length, 1);
  assert.equal(tiles[0].props.type, 'button', 'native button provides Enter/Space activation');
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
});
