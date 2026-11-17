import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readerBookmarkKey, validBookmark, readerFields, readerFilter, replaceReaderFilter } from '../../web/src/pages/reader-state.ts';
import type { ModelDoc } from '../../shared/types.ts';
const model = { tables: [{ id: 't', name: 'Sales', columns: [
  {name:'category',dataType:'string'}, {name:'amount',dataType:'number'}, {name:'active',dataType:'boolean'},
  {name:'secret',dataType:'string',hidden:true}, {name:'blob',dataType:'other'}
] }], relationships: [], measures: [] } as unknown as ModelDoc;
const key = (name: string) => JSON.stringify(['t',name]);
test('reader bookmark is isolated by account/report/review and only resolves authorized pages', () => {
  const base = readerBookmarkKey('u','r',false);
  assert.notEqual(base,readerBookmarkKey('other','r',false));
  assert.notEqual(base,readerBookmarkKey('u','other',false));
  assert.notEqual(base,readerBookmarkKey('u','r',true));
  assert.notEqual(readerBookmarkKey('a:b','c',false),readerBookmarkKey('a','b:c',false));
  assert.equal(validBookmark('allowed',[{id:'allowed'}]),'allowed');
  assert.equal(validBookmark('removed',[{id:'allowed'}]),null);
  assert.equal(validBookmark(null,[{id:'allowed'}]),null);
});
test('reader filters accept only visible known fields and typed exact values', () => {
  assert.equal(readerFields(model).length,3);
  assert.equal(readerFilter(model,key('secret'),'x'),null);
  assert.equal(readerFilter(model,key('missing'),'x'),null);
  assert.equal(readerFilter(model,key('amount'),'not-number'),null);
  assert.equal(readerFilter(model,key('amount'),'Infinity'),null);
  assert.equal(readerFilter(model,key('amount'),'  '),null);
  assert.equal(readerFilter(model,key('amount'),'0')?.values[0],0);
  assert.equal(readerFilter(model,key('active'),'false')?.values[0],false);
  assert.equal(readerFilter(model,key('active'),'0'),null);
  const literal = "x' OR 1=1 --";
  assert.deepEqual(readerFilter(model,key('category'),literal)?.values,[literal]);
  assert.equal(readerFilter(model,key('category'),'West')?.op,'eq');
});
test('reader scope replacement preserves other conditions without mutating input', () => {
  const a=readerFilter(model,key('category'),'West')!;
  const b=readerFilter(model,key('amount'),'2')!;
  const original=[a,b];
  const updated=replaceReaderFilter(original,readerFilter(model,key('category'),'East')!);
  assert.equal(updated.length,2); assert.equal(updated[0],b);
  assert.equal(updated[1]?.values[0],'East'); assert.equal(original[0]?.values[0],'West');
});
