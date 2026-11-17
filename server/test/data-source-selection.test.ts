import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { DataSource } from '../../shared/types.ts';
import { selectedDataSource, sourceFiltersAfterSave } from '../../web/src/pages/data-source-selection.ts';
const external = (id: string): DataSource => ({id,name:id,kind:'sqlite',mode:'fields',category:'database',createdAt:'',updatedAt:''});
const a=external('a'), b=external('b'), system={...external('system'),category:'system'} as DataSource;
test('connection actions follow a currently visible external row',()=>{
  assert.equal(selectedDataSource([a,b,system],[a,b],'b'),b);
  assert.equal(selectedDataSource([a,b,system],[a],'b'),a);
  assert.equal(selectedDataSource([a,b,system],[],'b'),undefined);
  assert.equal(selectedDataSource([a,b,system],[a],'missing'),a);
});
test('explicit built-in selection remains separate from external connection filters',()=>{
  assert.equal(selectedDataSource([a,b,system],[],'system'),system);
  assert.equal(selectedDataSource([system],[],''),system);
  assert.equal(selectedDataSource([],[],''),undefined);
});

test('saving preserves matching query and engine, including filename search and whitespace', () => {
  const source = { ...a, name: 'Synthetic Sales' };
  assert.deepEqual(sourceFiltersAfterSave(source, '只读文件：sales.sqlite', '  SALES  ', 'sqlite'), { query: '  SALES  ', kind: 'sqlite' });
  assert.deepEqual(sourceFiltersAfterSave(source, '只读文件：sales.sqlite', '.sqlite', 'all'), { query: '.sqlite', kind: 'all' });
});
test('saving clears only the independent filter that would hide the saved source', () => {
  assert.deepEqual(sourceFiltersAfterSave(a, 'data.sqlite', 'old-name', 'sqlite'), { query: '', kind: 'sqlite' });
  assert.deepEqual(sourceFiltersAfterSave(a, 'data.sqlite', 'data', 'mysql'), { query: 'data', kind: 'all' });
  assert.deepEqual(sourceFiltersAfterSave(a, 'data.sqlite', 'old-name', 'mysql'), { query: '', kind: 'all' });
});
