import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import * as visuals from '../../shared/visuals.ts';
import * as studio from '../../web/src/editor/studio-structure.ts';
import type { VisualType } from '../../shared/types.ts';

const source = readFileSync(new URL('../../web/src/editor/VizPane.tsx', import.meta.url), 'utf8');
const transformed = await transformWithOxc(source, 'VizPane.tsx', { jsx: { runtime: 'automatic' } });
const compiled = transformed.code
  .replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g, (_all, bindings, name) =>
    `const {${bindings.replace(/\bas\b/g, ':')}} = require(${JSON.stringify(name)});`)
  .replace(/import ["'][^"']+["'];/g, '')
  .replace('export function VizPane', 'function VizPane') + '\nexports.VizPane = VizPane;';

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
  const current = type ? { id: 'selected', type, format: {}, wells: {} } : null;
  const state = { model: { tables: [], relationships: [], measures: [] }, rightTab: 'build',
    selectedIds: current ? ['selected'] : [], selectedLinkId: special ? 'link' : null, set: () => {} };
  const exports: any = {};
  vm.runInNewContext(compiled, { exports, require: (name: string) => {
    if (name === 'react') return { useState: (initial: unknown) => { const slot = hookIndex++; if (!(slot in hookState)) hookState[slot] = initial; return [hookState[slot], (value: unknown) => { hookState[slot] = value; }]; } };
    if (name === './studio-structure.ts') return studio;
    if (name === 'react/jsx-runtime') return { jsx: (type: unknown, props: unknown) => ({ type, props }), jsxs: (type: unknown, props: unknown) => ({ type, props }) };
    if (name === '../../../shared/visuals.ts') return visuals;
    if (name === '../visuals/defaults.ts') return { CARTESIAN: [] };
    if (name === '../visuals/host.tsx') return { autoTitle: () => 'Selected chart' };
    if (name === '../ui.tsx') return { cx: (...parts: unknown[]) => parts.filter(Boolean).join(' ') };
    if (name === './store.ts') return {
      selectedVisual: () => current, useEditor: (select: (s: unknown) => unknown) => select(state),
      addVisual: (type: string) => calls.push(['add', type]), changeType: (id: string, type: string) => calls.push(['change', id, type]),
    };
    return {};
  } });
  const render = () => { hookIndex = 0; return descendants(exports.VizPane()); };
  const button = (text: string) => {
    const hit = render().find((item) => item.type === 'button' && (item.props.children === text || item.props['aria-label'] === text));
    assert.ok(hit, `button ${text} exists`); return hit;
  };
  return { render, button, calls };
}

test('VizPane no selection explicitly adds and disables changing a nonexistent object', () => {
  const h = pane();
  assert.equal(h.button('新增视觉对象').props['aria-pressed'], true);
  assert.equal(h.button('更改当前类型').props.disabled, true);
  h.button(`新增${visuals.VISUAL_LABELS.line}`).props.onClick();
  assert.deepEqual(h.calls, [['add', 'line']]);
});

test('VizPane selected object can separately add without converting it, then explicitly change', () => {
  const h = pane('table');
  assert.equal(h.button('更改当前类型').props['aria-pressed'], true);
  h.button('新增视觉对象').props.onClick();
  const add = h.button(`新增${visuals.VISUAL_LABELS.line}`);
  assert.equal(add.props['aria-pressed'], undefined, 'add buttons are actions, not selected chart toggles');
  add.props.onClick();
  h.button(`新增${visuals.VISUAL_LABELS.card}`).props.onClick();
  assert.deepEqual(h.calls, [['add', 'line'], ['add', 'card']]);
  h.button('更改当前类型').props.onClick();
  h.button(`更改为${visuals.VISUAL_LABELS.line}`).props.onClick();
  assert.deepEqual(h.calls.at(-1), ['change', 'selected', 'line']);
});

for (const type of ['flowCard', 'colorCards', 'parentChildTable'] as const) {
  test(`VizPane preserves ${type} gallery action and existing selected-object path`, () => {
    const h = pane(type);
    assert.equal(h.button(`更改为${visuals.VISUAL_LABELS[type]}`).props['aria-pressed'], true);
    h.button(`更改为${visuals.VISUAL_LABELS[type]}`).props.onClick();
    assert.deepEqual(h.calls, [['change', 'selected', type]]);
    h.button('新增视觉对象').props.onClick();
    h.button(`新增${visuals.VISUAL_LABELS[type]}`).props.onClick();
    assert.deepEqual(h.calls.at(-1), ['add', type]);
  });
}

test('VizPane selected link retains its existing property-only panel', () => {
  const h = pane(undefined, true);
  assert.equal(h.render().some((item) => item.props['aria-label'] === '视觉对象操作'), false);
});
