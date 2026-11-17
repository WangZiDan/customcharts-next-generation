import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import * as runtime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { defaultFormat } from '../../web/src/visuals/defaults.ts';
const result = await transformWithOxc(readFileSync(new URL('../../web/src/visuals/PlainText.tsx', import.meta.url), 'utf8'), 'PlainText.tsx', { jsx: { runtime: 'automatic' } });
const code = result.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g, (_all, bindings, name) => `const {${bindings.replace(/\bas\b/g, ':')}} = require(${JSON.stringify(name)});`).replace('export function PlainText', 'function PlainText') + '\nexports.PlainText = PlainText;';
const exports: any = {};
vm.runInNewContext(code, { exports, require: () => runtime });
const text = defaultFormat('text').text;
const render = (values: object, editable = false) => exports.PlainText({ text: { ...text, ...values }, editable, color: '#123456', muted: '#777777' });
test('plain text preserves desktop alignment and contains mobile-only safe overflow alignment', () => {
  for (const [valign, legacy, safe] of [['top','flex-start','flex-start'],['middle','center','safe center'],['bottom','flex-end','safe flex-end']]) {
    const node = render({ valign, content: '第一行\n第二行', fontSize: 120 });
    assert.equal(node.props.style.justifyContent, legacy);
    assert.equal(node.props.style['--reading-text-alignment'], safe);
    assert.equal(node.props.style.fontSize, 120);
    assert.equal(node.props.children.props.children, '第一行\n第二行');
  }
});
test('plain text stays escaped, empty viewer stays empty, author placeholder unchanged', () => {
  const html = renderToStaticMarkup(render({content:'<img src=x>\n第二行'}));
  assert.ok(!html.includes('<img'));
  assert.match(html, /&lt;img src=x&gt;/);
  assert.equal(render({ content: '' }).props.children, null);
  assert.match(renderToStaticMarkup(render({content:''}, true)), /在右侧「格式」里输入文字/);
});
