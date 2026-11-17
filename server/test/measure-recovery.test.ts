import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {ModelDoc,Visual} from '../../shared/types.ts';
import {replaceMissingMeasure} from '../../web/src/editor/measure-recovery.ts';
const model={tables:[],relationships:[],measures:[{id:'new',name:'New',table:'t',expr:{t:'num',v:1}}]} as ModelDoc;
const make=()=>({id:'v',type:'columnClustered',x:0,y:0,w:400,h:200,z:1,filters:[],format:{},wells:{values:[{id:'item',kind:'measure',measureId:'removed',label:'Alias',format:{decimals:2}}]},sort:{itemId:'item',dir:'desc'},topN:{itemId:'item',n:5,dir:'top'}} as Visual);
test('explicit missing-measure replacement preserves all configuration except measure ID',()=>{
 const v=make(), expected=structuredClone(v); expected.wells.values![0]!.measureId='new';
 assert.equal(replaceMissingMeasure(v,model,'values','item','new'),true);assert.deepEqual(v,expected);
});
test('recovery rejects absent replacement, valid bindings, unknown wells, dimension wells and empty models without mutation',()=>{
 for(const [m,well,item,replacement] of [[model,'values','item','absent'],[model,'unknown','item','new'],[model,'values','absent','new'],[{...model,measures:[]},'values','item','new']] as [ModelDoc,string,string,string][]){
  const v=make(),before=structuredClone(v);assert.equal(replaceMissingMeasure(v,m,well,item,replacement),false);assert.deepEqual(v,before);
 }
 const v=make();v.wells.axis=v.wells.values;const before=structuredClone(v);assert.equal(replaceMissingMeasure(v,model,'axis','item','new'),false);assert.deepEqual(v,before);
 v.wells.values![0]!.measureId='new';const valid=structuredClone(v);assert.equal(replaceMissingMeasure(v,model,'values','item','new'),false);assert.deepEqual(v,valid);
});
