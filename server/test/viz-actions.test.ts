import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import * as visuals from '../../shared/visuals.ts';
import * as library from '../../web/src/editor/component-library.ts';
import * as conversion from '../../web/src/editor/chart-conversion.ts';
import type { Visual, VisualType } from '../../shared/types.ts';

async function compileComponent(name: string) {
  const file = name + '.tsx';
  const source = readFileSync(new URL('../../web/src/editor/' + file, import.meta.url), 'utf8');
  const transformed = await transformWithOxc(source, file, { jsx: { runtime: 'automatic' } });
  return transformed.code
    .replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g, (_all, bindings, path) =>
      `const {${bindings.replace(/\bas\b/g, ':')}} = require(${JSON.stringify(path)});`)
    .replace(/import ["'][^"']+["'];/g, '')
    .replace('export function ' + name, 'function ' + name) + `\nexports.${name} = ${name};`;
}
const [compiledPane, compiledPicker] = await Promise.all(['VizPane', 'ChartTypePicker'].map(compileComponent));

type Element = { type: unknown; props: Record<string, any> };
function descendants(node: any): Element[] {
  if (Array.isArray(node)) return node.flatMap(descendants);
  if (!node?.props) return [];
  return [node, ...descendants(node.props.children)];
}
function pane(type?: VisualType, special = false) {
  const calls: unknown[][] = [];
  const hookState: unknown[] = [];
  let hookIndex = 0;
  const current: Visual | null = type ? {id: 'selected', type, format: {}, wells: {}, filters: [], x: 0, y: 0, w: 50, h: 50, z: 1} : null;
  const state = { model: { tables: [], relationships: [], measures: [] }, rightTab: 'build',
    selectedIds: current ? ['selected'] : [], selectedLinkId: special ? 'link' : null, set: () => {} };
  const exports: any = {}, picker: any = {};
  const requireModule = (name: string) => {
    if (name === './ChartTypePicker.tsx') return picker;
    if (name === './chart-conversion.ts') return conversion;
    if (name === 'react') return { useEffect: () => {}, useState: (initial: unknown) => { const slot = hookIndex++; if (!(slot in hookState)) hookState[slot] = initial; return [hookState[slot], (value: unknown) => { hookState[slot] = value; }]; } };
    if (name === './component-library.ts') return library;
    if (name === 'react/jsx-runtime') {
      const jsx = (type: unknown, props: unknown) => type === picker.ChartTypePicker && typeof type === 'function' ? type(props) : {type, props};
      return {jsx, jsxs: jsx};
    }
    if (name === '../../../shared/visuals.ts') return visuals;
    if (name === '../visuals/defaults.ts') return { CARTESIAN: [] };
    if (name === '../visuals/host.tsx') return { autoTitle: () => 'Selected chart' };
    if (name === '../ui.tsx') return { cx: (...parts: unknown[]) => parts.filter(Boolean).join(' ') };
    if (name === './store.ts') return {
      selectedVisual: () => current, useEditor: (select: (s: unknown) => unknown) => select(state),
      addVisual: (type: string) => calls.push(['add', type]),
      prepareChartTypeChange: (id: string, type: VisualType) => current && current.id === id ?
        {source: current, model: state.model, plan: conversion.planChartConversion(current, type)} : null,
      applyChartTypeChange: (review: {source: Visual; plan: conversion.ChartConversion}) => {
        calls.push(['change', review.source.id, review.plan.target]); return true;
      },
    };
    return {};
  };
  vm.runInNewContext(compiledPicker, {exports: picker, require: requireModule});
  vm.runInNewContext(compiledPane, {exports, require: requireModule});
  const render = () => { hookIndex = 0; return descendants(exports.VizPane()); };
  const button = (text: string) => {
    const hit = render().find((item) => item.type === 'button' && (item.props.children === text || item.props['aria-label'] === text));
    assert.ok(hit, `button ${text} exists`); return hit;
  };
  return { render, button, calls };
}

test('inspector never offers insertion, and no selection keeps page guidance', () => {
  const h = pane();
  assert.equal(h.render().some(n => n.type === 'select'), false);
  assert.equal(h.render().some(n => n.props['aria-label'] === '新增视觉对象类型'), false);
});
for (const type of ['table', 'flowCard', 'colorCards', 'parentChildTable'] as const) {
  test(`inspector changes only the selected ${type} through explicit type control`, () => {
    const h = pane(type);
    const select = h.render().find(n => n.type === 'select' && n.props['aria-label'] === '更改当前类型')!;
    assert.equal(select.props.value, type);
    select.props.onChange({ currentTarget: { value: 'line', focus() {} } });
    assert.deepEqual(h.calls, [['change', 'selected', 'line']]);
  });
}
test('selected link retains property-only inspector', () => {
  assert.equal(pane(undefined, true).render().some(n => n.type === 'select'), false);
});
