import { test } from 'node:test';
import assert from 'node:assert/strict';
import { inGalleryGroup, matchesFieldKind, requestedStudioView } from '../../web/src/editor/studio-structure.ts';

test('studio chart filtering keeps all visual types available through All', () => {
  for (const type of ['columnClustered','line','table','matrix','parentChildTable','flowCard','colorCards','text'] as const) assert.equal(inGalleryGroup(type,'all'),true);
  assert.equal(inGalleryGroup('line','trend'),true);
  assert.equal(inGalleryGroup('columnClustered','compare'),true);
  assert.equal(inGalleryGroup('colorCards','content'),true);
  assert.equal(inGalleryGroup('parentChildTable','detail'),true);
  assert.equal(inGalleryGroup('line','detail'),false);
});
test('studio fields type filter is descriptive, not a change to aggregation semantics', () => {
  assert.equal(matchesFieldKind('number','metrics'),true);
  assert.equal(matchesFieldKind('datetime','dimensions'),true);
  assert.equal(matchesFieldKind('number','dimensions'),false);
  for (const type of ['number','string','date','datetime','boolean'] as const) assert.equal(matchesFieldKind(type,'all'),true);
});

test('studio accepts new catalog model links and preserves old page/view links', () => {
  assert.equal(requestedStudioView('?design=model'), 'model');
  assert.equal(requestedStudioView('?view=model&page=overview'), 'model');
  assert.equal(requestedStudioView('?view=data'), 'data');
  assert.equal(requestedStudioView('?page=overview'), null);
  assert.equal(requestedStudioView('?design=unknown'), null);
});
