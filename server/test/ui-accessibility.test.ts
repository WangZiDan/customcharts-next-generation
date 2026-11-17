import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { hasScrollOverflow } from '../../web/src/visuals/scroll-region.ts';

test('scroll regions only enter tab order for visible overflow', () => {
  const size = { scrollWidth: 300, clientWidth: 300, scrollHeight: 200, clientHeight: 200 };
  assert.equal(hasScrollOverflow(size), false);
  assert.equal(hasScrollOverflow({ ...size, scrollWidth: 301 }), true);
  assert.equal(hasScrollOverflow({ ...size, scrollHeight: 201 }), true);
  assert.equal(hasScrollOverflow({ ...size, clientWidth: 0 }), false);
  assert.equal(hasScrollOverflow({ ...size, clientHeight: 0 }), false);
  assert.equal(hasScrollOverflow({ ...size, scrollWidth: 0, scrollHeight: 0 }), false);
});
function contrast(a: string, b: string) {
  const luminance = (hex: string) => {
    const c = [1,3,5].map(i => parseInt(hex.slice(i,i+2),16)/255).map(v => v <= .04045 ? v/12.92 : ((v+.055)/1.055)**2.4);
    return .2126*c[0]! + .7152*c[1]! + .0722*c[2]!;
  };
  const x=luminance(a),y=luminance(b);
  return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
}
test('reader semantic action text exceeds normal-text contrast in both themes', () => {
  const css=readFileSync(new URL('../../web/src/styles/next-reader.css',import.meta.url),'utf8');
  const palette=[...css.matchAll(/--reader-blue: (#[\da-f]{6}); --reader-blue-soft: (#[\da-f]{6});/g)];
  assert.equal(palette.length,2);
  for(const [,foreground,background] of palette) assert.ok(contrast(foreground!,background!)>=4.5);
  assert.ok(contrast('#ffffff',palette[0]![1]!)>=4.5);
});
test('native global search has instructions; disclosure state belongs to a button', () => {
  const source=readFileSync(new URL('../../web/src/pages/Portal.tsx',import.meta.url),'utf8');
  const input=source.match(/<input ref=\{searchInput\}[^\n]+?\/>/)?.[0];
  assert.ok(input?.includes('aria-describedby="global-search-help"'));
  assert.ok(!input?.includes('aria-expanded'));
  assert.match(source, /<button type="button" aria-label=\{searchOpen[^\n]+aria-expanded=\{searchOpen\}/);
});
