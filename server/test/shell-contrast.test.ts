import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

function ratio(a: string, b: string) {
  const luminance = (hex: string) => {
    const rgb = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map(v => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4);
    return .2126 * rgb[0]! + .7152 * rgb[1]! + .0722 * rgb[2]!;
  };
  const [x, y] = [luminance(a), luminance(b)];
  return (Math.max(x!, y!) + .05) / (Math.min(x!, y!) + .05);
}
test('shell aliases readable workspace semantic tokens only inside rail and topbar', () => {
  const css = readFileSync(new URL('../../web/src/styles/ui-foundation.css', import.meta.url), 'utf8');
  assert.match(css, /\.next-rail, \.next-topbar \{ --next-muted: var\(--text-2\); --next-violet: var\(--accent\); \}/);
});
test('actual light and dark token pairs meet normal-text contrast on shell backgrounds', () => {
  const theme = readFileSync(new URL('../../web/src/styles/workspace-theme.css', import.meta.url), 'utf8');
  const next = readFileSync(new URL('../../web/src/next/next-product.css', import.meta.url), 'utf8');
  const token = (css: string, name: string) => {
    const value = css.match(new RegExp('--' + name + ':\\s*(#[a-fA-F0-9]{6}|#[a-fA-F0-9]{3})'))?.[1];
    assert.ok(value, name); return value.length === 4 ? '#' + [...value.slice(1)].map(c => c + c).join('') : value;
  };
  for (const mode of ['light', 'dark']) {
    const workspaceBlock = theme.slice(theme.indexOf(`:root[data-workspace-theme="${mode}"]`)).split('}')[0]!;
    const shellBlock = mode === 'light' ? next.split('}')[0]! : next.slice(next.indexOf(':root[data-workspace-theme="dark"]')).split('}')[0]!;
    for (const background of ['next-surface', 'next-paper']) assert.ok(ratio(token(workspaceBlock, 'text-2'), token(shellBlock, background)) >= 4.5, `${mode} muted on ${background}`);
    assert.ok(ratio(token(workspaceBlock, 'accent'), token(shellBlock, 'next-soft')) >= 4.5, `${mode} active navigation`);
  }
});
