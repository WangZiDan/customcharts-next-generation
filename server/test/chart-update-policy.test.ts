import {test} from 'node:test';
import assert from 'node:assert/strict';
import {requiresSynchronousChartUpdate as sync} from '../../web/src/visuals/chart-update-policy.ts';
test('Sankey option transitions keep edge stores and rendered graph synchronous',()=>{
  const graph={series:[{type:'sankey',links:[{source:'a',target:'b',value:20}]}]};
  const bar={series:[{type:'bar',data:[1]}]};
  assert.equal(sync(null,graph),true);
  assert.equal(sync(graph,graph),true);
  assert.equal(sync(bar,graph),true);
  assert.equal(sync(graph,bar),true);
  assert.equal(sync(graph,null),true);
  assert.equal(sync(null,{series:{type:'sankey'}}),true);
  assert.equal(sync({series:[{type:'line'},{type:'sankey'}]},bar),true);
});
test('ordinary charts retain lazy updates without changing or mutating options',()=>{
  const bar=Object.freeze({series:Object.freeze([Object.freeze({type:'bar'})])});
  assert.equal(sync(bar,{series:[{type:'line'}]}),false);
  assert.equal(sync(null,null),false);
  assert.equal(sync({}, {series:[null,'sankey',5]}),false);
  assert.equal(sync('sankey',{series:{type:'line'}}),false);
});
