import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import * as runtime from 'react/jsx-runtime';
import * as icons from 'lucide-react';
import { renderToStaticMarkup } from 'react-dom/server';

const transformed = await transformWithOxc(readFileSync(new URL('../../web/src/canvas/FilterBar.tsx', import.meta.url), 'utf8'), 'FilterBar.tsx', { jsx: { runtime: 'automatic' } });
const code = transformed.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g, (_all, bindings, name) => `const {${bindings.replace(/\bas\b/g, ':')}} = require(${JSON.stringify(name)});`).replace('export function FilterBar', 'function FilterBar') + '\nexports.FilterBar = FilterBar;';
const exports: any = {};
vm.runInNewContext(code, { exports, require: (name: string) => name === 'react/jsx-runtime' ? runtime : icons });
function nodes(n: any): any[] { return Array.isArray(n) ? n.flatMap(nodes) : n?.props ? [n, ...nodes(n.props.children)] : []; }

test('filter bar renders semantic named region/list and preserves long names, fixed ownership, and escaping', () => {
  const text = '超长客户事业部'.repeat(25) + '<img src=x>';
  const items = [{ key: 'a', from: '切片器', text, clear: () => {} }, { key: 'b', from: '这一页的筛选', text: '订单编号 ≤ 2000' }];
  const view = exports.FilterBar({ items, color: '#123456', onClear: () => {} });
  const html = renderToStaticMarkup(view);
  assert.match(html, /<section[^>]*aria-label="当前生效的筛选"/);
  assert.match(html, /<ul class="filter-bar-list">/);
  assert.match(html, /固定条件，不可在此清除/);
  assert.match(html, /&lt;img src=x&gt;/);
  assert.equal(html.includes('<img'), false);
  assert.ok(nodes(view).some(n => n.props['aria-label'] === `去掉「${text}」`));
  assert.equal(nodes(view).filter(n => n.type === 'li').length, 2);
});

test('clear callbacks remain explicit, fixed items have no clear control, empty and fixed-only lists expose no clear-all', () => {
  let single = 0, all = 0;
  const fixed = { key: 'fixed', from: '这一页的筛选', text: '订单编号 ≤ 2000' };
  const items = [fixed, { key: 'a', from: '切片器', text: '部门 1', clear: () => single++ }];
  const view = exports.FilterBar({ items, color: '#123456', onClear: () => all++ });
  assert.equal(single + all, 0);
  const buttons = nodes(view).filter(n => n.type === 'button');
  assert.equal(buttons.length, 2);
  buttons.find(n => n.props['aria-label'])!.props.onClick();
  assert.equal(single, 1); assert.equal(all, 0);
  buttons.find(n => n.props.className === 'filter-bar-clear')!.props.onClick();
  assert.equal(all, 1);
  const fixedOnly = exports.FilterBar({ items: [fixed], color: '#123456', onClear: () => all++ });
  assert.equal(nodes(fixedOnly).filter(n => n.type === 'button').length, 0);
  assert.equal(exports.FilterBar({ items: [], color: '#123456', onClear: () => all++ }), null);
});
