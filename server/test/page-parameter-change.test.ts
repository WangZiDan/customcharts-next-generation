import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { FieldRef, ModelDoc } from '../../shared/types.ts';
import { useEditor } from '../../web/src/editor/store.ts';
import { finishPageParameterChange, pageParameterLabel, pageParameterReviewCurrent, preparePageParameterChange } from '../../web/src/editor/page-parameter-change.ts';
const before:FieldRef={table:'t',column:'department_id'}, after:FieldRef={table:'t',column:'customer_id'};
const model={tables:[{id:'t',name:'Orders',label:'订单',columns:[{name:'department_id',label:'部门编号',dataType:'number'},{name:'customer_id',label:'客户编号',dataType:'number'},{name:'name',dataType:'string'},{name:'secret',dataType:'number',hidden:true}]}],relationships:[],measures:[]} as unknown as ModelDoc;
function load(acceptParameter:FieldRef|undefined=before) {
 const doc={theme:{mode:'light' as const,palette:'default'},filters:[],pages:[{id:'p',name:'Page',width:1280,height:720,filters:[],visuals:[],acceptParameter},{id:'other',name:'Other',width:1280,height:720,filters:[],visuals:[]}]};
 useEditor.setState({loaded:true,reportId:'r',view:'report',pageId:'p',model,doc,past:[],future:[],lastKey:'',lastAt:0,selectedId:null,selectedIds:[],selectedLinkId:null,dirty:false});
 return doc;
}
test('first receiver binding stays direct; identical binding and unauthorized candidates are no-ops',()=>{
 load();useEditor.getState().change(d=>{d.doc.pages[0]!.acceptParameter=undefined;});
 const initial=preparePageParameterChange(before)!;assert.equal(initial.requiresReview,false);assert.equal(finishPageParameterChange(initial,true),true);
 assert.equal(preparePageParameterChange(before),null);
 assert.equal(preparePageParameterChange({table:'t',column:'secret'}),null);
 assert.equal(preparePageParameterChange({table:'absent',column:'hidden'}),null);
});
test('same-type replacement, cross-type replacement and removal stage without any write; cancellation stays final',()=>{
 for(const next of [after,{table:'t',column:'name'},undefined]){
  const original=load();const review=preparePageParameterChange(next)!;
  assert.ok(review.requiresReview);assert.equal(useEditor.getState().doc,original);assert.equal(useEditor.getState().past.length,0);assert.equal(useEditor.getState().dirty,false);
  assert.equal(finishPageParameterChange(review,false),false);assert.equal(useEditor.getState().doc,original);
  assert.equal(finishPageParameterChange(review,true),false);
 }
});
test('confirmation is one distinct undo step, does not coalesce with previous receiver edit or touch other pages',()=>{
 const original=load();const other=original.pages[1];const review=preparePageParameterChange(after)!;
 assert.equal(finishPageParameterChange(review,true),true);assert.equal(useEditor.getState().past.length,1);
 assert.deepEqual(useEditor.getState().doc.pages[0]!.acceptParameter,after);assert.equal(useEditor.getState().doc.pages[1],other);
 assert.equal(finishPageParameterChange(review,true),false);
 const removal=preparePageParameterChange(undefined)!;assert.equal(finishPageParameterChange(removal,true),true);assert.equal(useEditor.getState().past.length,2);
 useEditor.getState().undo();assert.deepEqual(useEditor.getState().doc.pages[0]!.acceptParameter,after);
 useEditor.getState().undo();assert.equal(useEditor.getState().doc,original);
 useEditor.getState().redo();assert.deepEqual(useEditor.getState().doc.pages[0]!.acceptParameter,after);
 assert.equal(finishPageParameterChange(review,true),false,'old confirmed proposal cannot replay after undo');
});
test('changed report/page/model/selection/link or page content invalidates the pending proposal',()=>{
 for(const mutate of [()=>useEditor.getState().set({reportId:'different'}),()=>useEditor.getState().set({pageId:'other'}),()=>useEditor.getState().set({view:'model'}),()=>useEditor.getState().set({model:structuredClone(model)}),()=>useEditor.setState({selectedIds:['x'],selectedId:'x'}),()=>useEditor.setState({selectedLinkId:'link'}),()=>useEditor.getState().change(d=>{d.doc.pages[0]!.name='Renamed';})]){
  load();const proposal=preparePageParameterChange(after)!;mutate();assert.equal(pageParameterReviewCurrent(proposal),false);assert.equal(finishPageParameterChange(proposal,true),false);assert.deepEqual(useEditor.getState().doc.pages[0]!.acceptParameter,before);
 }
});
test('warning labels use only authorized local model labels, never unresolved stored identifiers',()=>{
 assert.equal(pageParameterLabel(model,before),'订单 / 部门编号');assert.equal(pageParameterLabel(model,after),'订单 / 客户编号');
 assert.equal(pageParameterLabel(model,undefined),'不受理参数');
 assert.equal(pageParameterLabel(model,{table:'private-report-name',column:'secret-column'}),'原受理字段（当前不可用）');
 assert.equal(pageParameterLabel(model,{table:'t',column:'secret'}),'原受理字段（当前不可用）');
 load();useEditor.getState().set({view:'data'});assert.equal(preparePageParameterChange(after),null);
});
