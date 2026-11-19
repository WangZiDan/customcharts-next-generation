import {test} from 'node:test';
import assert from 'node:assert/strict';
import type {ReportDoc,ModelDoc,Visual} from '../../shared/types.ts';
import {useEditor,removePage} from '../../web/src/editor/store.ts';
import {pageDeletionReferences,preparePageDeletion,pageDeletionCurrent,finishPageDeletion} from '../../web/src/editor/page-deletion.ts';
const model={tables:[],relationships:[],measures:[]} as unknown as ModelDoc;
const button=(id:string,target='empty',label=id):Visual=>({id,type:'actionButton',x:0,y:0,w:100,h:50,z:0,filters:[],wells:{},format:{},buttonAction:{kind:'navigate',pageId:target,label,carry:[]}} as Visual);
function load(){
 const doc={theme:{mode:'light',palette:'default'},filters:[],pages:[{id:'source',name:'授权来源页',width:100,height:100,visuals:[button('go')],filters:[]},{id:'empty',name:'空目标页',width:100,height:100,visuals:[],filters:[]}]} as ReportDoc;
 useEditor.setState({loaded:true,reportId:'r',doc,model,view:'report',pageId:'source',selectedId:null,selectedIds:[],selectedLinkId:null,dirty:false,past:[],future:[],lastKey:'',lastAt:0});return doc;
}
test('real original removePage silently breaks retained navigation to an empty page',()=>{
 load();removePage('empty');assert.equal(useEditor.getState().doc.pages.length,1);assert.equal(useEditor.getState().doc.pages[0]!.visuals[0]!.buttonAction?.kind,'navigate');
 assert.equal((useEditor.getState().doc.pages[0]!.visuals[0]!.buttonAction as {pageId:string}).pageId,'empty');
});
test('review names only retained valid local visible buttons from scoped document',()=>{
 const doc=load();doc.pages[1]!.visuals.push(button('deleted-self'));const source=doc.pages[0]!;
 source.visuals.push(button('elsewhere','missing'),{...button('remote'),buttonAction:{kind:'reportLink',label:'remote-secret',reportId:'remote'}});
 const invalid=button('unavailable');if(invalid.buttonAction?.kind==='navigate')invalid.buttonAction.carry=[{source:{table:'hidden',column:'x'},target:{table:'hidden',column:'x'}}];source.visuals.push(invalid);
 assert.deepEqual(pageDeletionReferences(doc,model,'empty'),[{page:'授权来源页',label:'go'}]);
});
test('empty referenced page cancel has zero writes; confirm one undo preserves buttons and original snapshot',()=>{
 const doc=load(),original=structuredClone(doc),review=preparePageDeletion('empty')!;
 assert.equal(review.affected.length,1);assert.equal(finishPageDeletion(review,false),false);assert.equal(useEditor.getState().doc,doc);assert.equal(useEditor.getState().dirty,false);assert.equal(useEditor.getState().past.length,0);
 const next=preparePageDeletion('empty')!;assert.equal(finishPageDeletion(next,true),true);assert.equal(useEditor.getState().past.length,1);assert.deepEqual(doc,original);
 useEditor.getState().undo();assert.equal(useEditor.getState().doc,doc);assert.equal(finishPageDeletion(next,true),false);
});
test('loaded, view, last-page and missing-page restrictions are enforced',()=>{
 load();assert.equal(preparePageDeletion('missing'),null);useEditor.setState({loaded:false});assert.equal(preparePageDeletion('empty'),null);
 load();useEditor.setState({view:'model'});assert.equal(preparePageDeletion('empty'),null);
 load();removePage('empty');assert.equal(preparePageDeletion('source'),null);
});
test('stale document, report, page, model or readiness cannot apply reviewed deletion',()=>{
 for(const mutation of [()=>useEditor.setState({reportId:'other'}),()=>useEditor.setState({pageId:'empty'}),()=>useEditor.setState({model:structuredClone(model)}),()=>useEditor.setState({loaded:false}),()=>useEditor.getState().change(d=>{d.doc.pages[0]!.name='Changed';})]){
  load();const review=preparePageDeletion('empty')!;mutation();assert.equal(pageDeletionCurrent(review),false);assert.equal(finishPageDeletion(review,true),false);assert.equal(useEditor.getState().doc.pages.length,2);
 }
});
test('populated target retains the reference warning; unrelated empty target has no dependency warning',()=>{
 const doc=load();doc.pages[1]!.visuals.push(button('self'));assert.equal(preparePageDeletion('empty')!.affected.length,1);
 doc.pages[0]!.visuals=[];assert.deepEqual(preparePageDeletion('empty')!.affected,[]);
});
