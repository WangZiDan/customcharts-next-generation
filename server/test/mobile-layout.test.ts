import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mobileLayout, mobilePageReason, mobileTextHeight } from '../../web/src/canvas/mobile-layout.ts';
import type { Page, Visual } from '../../shared/types.ts';
const visual = (id: string, type: Visual['type'], x:number, y:number): Visual => ({ id,type,x,y,w:200,h:64,z:1,wells:{},filters:[],format:{} });
const page: Page = { id:'p', name:'test', width:1280, height:900, filters:[], visuals:[visual('table','table',24,430), visual('button','actionButton',640,110), visual('card','card',24,100)] };
test('compact reading lays out original keyed objects in stable y/x/z order without changing saved config', () => {
  const original=JSON.stringify(page);
  const layout=mobileLayout(page,343)!;
  assert.deepEqual(layout.ordered.map(v=>v.id),['card','button','table']);
  assert.equal(layout.ordered[0],page.visuals[2]);
  assert.deepEqual(layout.frames.get('card'),{x:12,y:12,w:319,h:144});
  assert.deepEqual(layout.frames.get('button'),{x:12,y:168,w:319,h:64});
  assert.equal(layout.frames.get('table')!.h,400);
  assert.equal(layout.height,656);
  assert.equal(JSON.stringify(page),original);
  assert.equal(mobileLayout(page,NaN),null);
  assert.equal(mobileLayout(page,199),null);
});
test('freeform, connected, overlapping, empty and invalid layouts fail closed to original canvas', () => {
  assert.match(mobilePageReason({...page,links:[{} as any]})!,/连线/);
  assert.match(mobilePageReason({...page,visuals:[visual('flow','flowCard',0,0)]})!,/自由布局/);
  assert.match(mobilePageReason({...page,visuals:[visual('a','card',0,0),visual('b','card',0,0)]})!,/叠放/);
  assert.ok(mobilePageReason({...page,visuals:[]}));
  assert.ok(mobilePageReason({...page,visuals:[{...page.visuals[0]!,w:Infinity}]}));
  assert.equal(mobileLayout({...page,visuals:[visual('flow','flowCard',0,0)]},350),null);
});

test('boxplot pages reflow to single column with room for the chart and its group selection row', () => {
  const boxPage: Page = { ...page, visuals:[visual('box','boxplot',24,100), visual('count','card',700,100)] };
  assert.equal(mobilePageReason(boxPage), null);
  const layout = mobileLayout(boxPage,343)!;
  assert.deepEqual(layout.ordered.map(v=>v.id),['box','count']);
  assert.deepEqual(layout.frames.get('box'),{x:12,y:12,w:319,h:380});
  assert.deepEqual(layout.frames.get('count'),{x:12,y:404,w:319,h:144});
});

test('plain text heading is safe and has bounded scrollable reading space', () => {
  const heading = visual('heading','text',0,0);
  const layout = mobileLayout({...page, visuals:[heading,...page.visuals]},343)!;
  assert.equal(layout.ordered[0],heading);
  assert.equal(layout.frames.get('heading')!.h,96);
});


test('compact plain text reserves bounded wrap/newline height while keeping authored geometry untouched', () => {
  const heading = { ...visual('heading','text',0,0), format: { text: { content: '部门订单目标页 | 合成数据 · 非真实经营数据', fontSize: 24 } } };
  const before = JSON.stringify(heading);
  const narrow = mobileTextHeight(heading, 256), wide = mobileTextHeight(heading, 320);
  assert.ok(narrow > 96 && narrow >= wide);
  assert.ok(mobileTextHeight({ ...heading, format: { text: { content: '甲\n乙\n丙\n丁', fontSize: 36 } } }, 256) >= 4 * 36 * 1.4 + 24);
  assert.equal(mobileTextHeight({ ...heading, format: { text: { content: '甲'.repeat(10000), fontSize: 120 } } }, 256), 480);
  assert.equal(mobileTextHeight({ ...heading, format: { text: { content: '', fontSize: 120 } } }, 256) <= 480, true);
  const result = mobileLayout({ ...page, visuals: [heading, ...page.visuals] }, 280)!;
  assert.equal(result.frames.get('heading')!.h, narrow);
  assert.equal(JSON.stringify(heading), before);
  assert.equal(heading.h, 64);
});
