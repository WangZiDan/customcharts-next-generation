import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { searchFocusIndex } from '../../web/src/pages/search-keyboard.ts';

describe('global catalog keyboard focus', () => {
  it('cycles through real links and returns to the search input', () => {
    assert.equal(searchFocusIndex('ArrowDown', -1, 3), 0);
    assert.equal(searchFocusIndex('ArrowDown', 0, 3), 1);
    assert.equal(searchFocusIndex('ArrowDown', 2, 3), -1);
    assert.equal(searchFocusIndex('ArrowUp', -1, 3), 2);
    assert.equal(searchFocusIndex('ArrowUp', 0, 3), -1);
  });
  it('leaves input Home/End editing alone but navigates results', () => {
    assert.equal(searchFocusIndex('Home', -1, 3), null);
    assert.equal(searchFocusIndex('End', -1, 3), null);
    assert.equal(searchFocusIndex('Home', 2, 3), -1);
    assert.equal(searchFocusIndex('End', 0, 3), 2);
  });
  it('does not capture typing, tab, enter or empty-result keys', () => {
    for (const key of ['a','Tab','Enter','Escape','ArrowLeft']) assert.equal(searchFocusIndex(key, 0, 2), null);
    for (const count of [0,-1,NaN,1.5]) assert.equal(searchFocusIndex('ArrowDown', -1, count), null);
    assert.equal(searchFocusIndex('ArrowDown', -1, 1), 0);
  });
});
