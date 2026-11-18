import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModelDoc, Page, Visual } from '../../shared/types.ts';
import { affectedSlicerBindings } from '../../web/src/editor/slicer-binding.ts';
import { addField, removeItem, updateVisual, useEditor, finishSlicerBinding, slicerBindingIsCurrent } from '../../web/src/editor/store.ts';
const model = {tables:[{id:'t',name:'Orders',columns:[{name:'id',dataType:'number'},{name:'other_id',dataType:'number'},{name:'name',dataType:'string'}]}],relationships:[],measures:[]} as unknown as ModelDoc;
const source: Visual = {id:'s',type:'slicer',w:200,h:100,x:0,y:0,z:1,wells:{axis:[{id:'field',kind:'column',field:{table:'t',column:'id'},grain:'raw'}]},filters:[],format:{}};
const button: Visual = {...source,id:'b',type:'actionButton',wells:{},buttonAction:{kind:'reportParameter',label:'Customer details',reportId:'remote',pageId:'detail',sourceVisualId:'s'}};
const page: Page = {id:'p',name:'Page',width:1000,height:600,filters:[],visuals:[source,button]};
function load(p=page) {
 useEditor.setState({loaded:true,view:'report',reportId:'local',pageId:'p',model,doc:{pages:[p],filters:[],theme:{mode:'light',palette:'default'}},selectedId:'s',selectedIds:['s'],pendingSlicerBinding:null,past:[],future:[],dirty:false,lastKey:'',lastAt:0});
}
test('binding removal is staged; cancel leaves draft/history untouched; confirm is a single reversible edit',()=>{
 load(); const before=useEditor.getState().doc;
 removeItem('s','axis','field');let s=useEditor.getState();const review=s.pendingSlicerBinding!;
 assert.ok(review);assert.equal(s.doc,before);assert.equal(s.past.length,0);assert.equal(s.dirty,false);
 assert.deepEqual(review.affected,[{id:'b',label:'Customer details'}]);
 finishSlicerBinding(review,false);assert.equal(useEditor.getState().doc,before);
 removeItem('s','axis','field');assert.equal(finishSlicerBinding(useEditor.getState().pendingSlicerBinding!,true),true);
 s=useEditor.getState();assert.equal(s.doc.pages[0]!.visuals[0]!.wells.axis!.length,0);assert.equal(s.past.length,1);
 assert.deepEqual(s.doc.pages[0]!.visuals[1],button);
 s.undo();assert.equal(useEditor.getState().doc,before);useEditor.getState().redo();assert.equal(useEditor.getState().doc.pages[0]!.visuals[0]!.wells.axis!.length,0);
});
test('selector/drop replacement reviews same-type identity changes as well as numeric/text change',()=>{
 for(const column of ['other_id','name']){load();addField('s',{kind:'column',table:'t',column},'axis');const s=useEditor.getState();assert.ok(s.pendingSlicerBinding);assert.equal(s.doc.pages[0]!.visuals[0]!.wells.axis![0]!.field!.column,'id');assert.equal(s.pendingSlicerBinding.proposed.wells.axis![0]!.field!.column,column);}
 load();addField('s',{kind:'column',table:'t',column:'id'},'axis');assert.equal(useEditor.getState().pendingSlicerBinding,null);
});
test('cosmetic changes and already invalid or unreferenced bindings remain direct',()=>{
 load();updateVisual('s',v=>{v.format.title={text:'New title'};});assert.equal(useEditor.getState().pendingSlicerBinding,null);assert.equal(useEditor.getState().past.length,1);
 for(const p of [{...page,visuals:[source]}, {...page,visuals:[{...source,wells:{axis:[]}},button]}]){load(p);addField('s',{kind:'column',table:'t',column:'name'},'axis');assert.equal(useEditor.getState().pendingSlicerBinding,null);}
 const proposed={...source,wells:{axis:[]}};
 assert.deepEqual(affectedSlicerBindings(source,proposed,model,{...page,visuals:[{...button,buttonAction:{...button.buttonAction!,kind:'reportParameter',reportId:'',pageId:'',sourceVisualId:'s'}}]},'local'),[]);
});
test('scope never reads other pages; stale report/page/model/selection/sibling changes cannot apply',()=>{
 for(const mutate of [()=>useEditor.getState().set({reportId:'other'}),()=>useEditor.getState().set({pageId:'elsewhere'}),()=>useEditor.getState().set({model:structuredClone(model)}),()=>useEditor.getState().set({selectedId:'b',selectedIds:['b']}),()=>updateVisual('b',v=>{v.buttonAction!.label='Renamed';})]){
  load();removeItem('s','axis','field');const review=useEditor.getState().pendingSlicerBinding!;mutate();assert.equal(slicerBindingIsCurrent(review),false);assert.equal(finishSlicerBinding(review,true),false);assert.equal(useEditor.getState().doc.pages[0]!.visuals[0]!.wells.axis!.length,1);
 }
 load({...page,visuals:[source]});useEditor.getState().set({doc:{...useEditor.getState().doc,pages:[{...page,visuals:[source]},{...page,id:'other'}]}});removeItem('s','axis','field');assert.equal(useEditor.getState().pendingSlicerBinding,null);
});
test('duplicate visual ids on another page cannot redirect a current-page slicer field edit',()=>{
 load();const other={...page,id:'first',visuals:[source,{...button,id:'secret',buttonAction:{...button.buttonAction!,kind:'reportParameter' as const,label:'Other page secret',reportId:'remote',pageId:'detail',sourceVisualId:'s'}}]};
 useEditor.getState().set({doc:{...useEditor.getState().doc,pages:[other,page]}});
 removeItem('s','axis','field');const review=useEditor.getState().pendingSlicerBinding!;
 assert.equal(review.page.id,'p');assert.deepEqual(review.affected,[{id:'b',label:'Customer details'}]);
 assert.equal(finishSlicerBinding(review,true),true);
 assert.equal(useEditor.getState().doc.pages[0]!.visuals[0]!.wells.axis!.length,1);
 assert.equal(useEditor.getState().doc.pages[1]!.visuals[0]!.wells.axis!.length,0);
});
