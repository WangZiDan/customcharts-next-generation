import assert from 'node:assert/strict';
import { test } from 'node:test';
import { useEditor, currentPage, groupSelection, ungroupSelection, moveVisuals, updateVisual, setVisualPositionLock, pasteVisuals, duplicatePage, alignVisuals, distributeVisuals, autoLayoutFlow, removeVisuals } from '../../web/src/editor/store.ts';
import { expandGroups, groupOf, toggleGroup, remapGroups } from '../../web/src/editor/visual-groups.ts';
import { mobileLayout } from '../../web/src/canvas/mobile-layout.ts';
import type { ReportFull, Visual } from '../../shared/types.ts';
const v=(id:string,x:number):Visual=>({id,type:'card',x,y:20,w:100,h:80,z:x,wells:{},filters:[],format:{}});
const make=()=>({id:'r',name:'Groups synthetic',datasourceId:'d',model:{tables:[],relationships:[],measures:[]},doc:{filters:[],theme:{mode:'light',palette:'default'},pages:[{id:'p',name:'Page',width:1280,height:720,filters:[],visuals:[v('a',20),v('b',160),v('c',300)]},{id:'q',name:'Other',width:1280,height:720,filters:[],visuals:[v('d',20)]}]}} as unknown as ReportFull);
const page=()=>currentPage(useEditor.getState())!;
const coords=()=>page().visuals.map(({id,x,y,w,h})=>({id,x,y,w,h}));
const selected=()=>useEditor.getState().selectedIds;
test('groups persist optional metadata without geometry/data changes; selection, ungroup and undo/redo are atomic',()=>{
  useEditor.getState().load(make());const before=coords();
  useEditor.getState().set({selectedIds:['a','b']});assert.equal(groupSelection(),true);
  const id=groupOf(page().visuals,'a');assert.ok(id);assert.equal(page().visuals[1]!.groupId,id);assert.equal(page().visuals[2]!.groupId,undefined);assert.deepEqual(coords(),before);
  assert.equal(groupSelection(),false);
  useEditor.getState().set({selectedId:'b'});assert.deepEqual(selected(),['a','b']);assert.equal(useEditor.getState().selectedId,null);
  assert.deepEqual(toggleGroup(page(),['a','b','c'],'b'),['c']);
  assert.deepEqual(toggleGroup(page(),['c'],'a'),['a','b','c']);
  assert.equal(ungroupSelection(),true);assert.equal(groupOf(page().visuals,'a'),null);useEditor.getState().undo();assert.equal(groupOf(page().visuals,'a'),id);useEditor.getState().redo();assert.equal(groupOf(page().visuals,'a'),null);
  useEditor.getState().undo();const doc=structuredClone(useEditor.getState().doc);useEditor.getState().load({...make(),doc});useEditor.getState().set({selectedIds:['a']});assert.deepEqual(selected(),['a','b']);
  assert.deepEqual(coords(),before);assert.ok(mobileLayout(page(),343),'editor grouping does not disable existing published mobile reading');
});
test('partial moves, resizing, locked-member moves and rearrangement cannot distort groups',()=>{
  useEditor.getState().load(make());useEditor.getState().set({selectedIds:['a','b']});groupSelection();const before=coords();
  moveVisuals([{id:'a',x:100,y:100}]);assert.deepEqual(coords(),before);
  moveVisuals([{id:'a',x:24,y:24,w:101},{id:'b',x:164,y:24}]);assert.deepEqual(coords(),before);
  updateVisual('a',a=>{a.x=1000;a.w=300;a.format={title:{text:'New content'}};});assert.deepEqual(coords(),before);assert.equal(page().visuals[0]!.format.title.text,'New content');
  alignVisuals('left');assert.deepEqual(coords(),before);
  useEditor.getState().set({selectedIds:['a','b','c']});distributeVisuals('h');assert.deepEqual(coords(),before);
  useEditor.getState().change(s=>{s.doc.pages[0]!.links=[{id:'l',from:{id:'a',side:'right'},to:{id:'b',side:'left'}}];});assert.equal(autoLayoutFlow('LR'),false);assert.deepEqual(coords(),before);
  setVisualPositionLock(['b'],true);moveVisuals([{id:'a',x:24,y:24},{id:'b',x:164,y:24}]);assert.deepEqual(coords(),before);
  setVisualPositionLock(['b'],false);moveVisuals([{id:'a',x:24,y:24},{id:'b',x:164,y:24}]);assert.equal(page().visuals[0]!.x,24);assert.equal(page().visuals[1]!.x,164);assert.equal(page().visuals[2]!.x,300);
});
test('copy/paste and page duplicate remap group identity, singleton and invalid groups are legacy-safe',()=>{
  useEditor.getState().load(make());useEditor.getState().set({selectedIds:['a','b']});groupSelection();const original=page().visuals.slice(0,2);const id=original[0]!.groupId;
  const ids=pasteVisuals(original);const copies=page().visuals.filter(v=>ids.includes(v.id));assert.equal(copies[0]!.groupId,copies[1]!.groupId);assert.notEqual(copies[0]!.groupId,id);
  const lone=pasteVisuals([original[0]!]);assert.equal(page().visuals.find(v=>v.id===lone[0])!.groupId,undefined);
  duplicatePage('p');assert.notEqual(page().visuals[0]!.groupId,id);assert.equal(page().visuals[0]!.groupId,page().visuals[1]!.groupId);
  const malformed=[{...v('x',0),groupId:'x'.repeat(129)},{...v('y',140),groupId:'x'.repeat(129)}];assert.equal(groupOf(malformed,'x'),null);assert.deepEqual(expandGroups({visuals:malformed},['x']),['x']);
  const copy=structuredClone(malformed);remapGroups(malformed,copy,()=> 'new');assert.equal(copy[0]!.groupId,undefined);
});
test('groups are page-local, deletion is whole selected group and undo restores all members',()=>{
  const r=make();r.doc.pages[0]!.visuals[0]!.groupId='same';r.doc.pages[0]!.visuals[1]!.groupId='same';r.doc.pages[1]!.visuals[0]!.groupId='same';
  useEditor.getState().load(r);useEditor.getState().set({pageId:'q',selectedIds:['d']});assert.deepEqual(selected(),['d']);
  useEditor.getState().set({pageId:'p',selectedIds:['a']});removeVisuals(['a']);assert.deepEqual(page().visuals.map(v=>v.id),['c']);assert.equal(useEditor.getState().doc.pages[1]!.visuals.length,1);useEditor.getState().undo();assert.deepEqual(page().visuals.map(v=>v.id),['a','b','c']);
});

test('actual pointer drag expands a group before selection updates and respects fractional relative positions',async()=>{
  const {readFileSync}=await import('node:fs'),{transformWithOxc}=await import('vite'),vm=await import('node:vm');
  const source=readFileSync(new URL('../../web/src/canvas/ReportCanvas.tsx',import.meta.url),'utf8');
  const slice=source.slice(source.indexOf('  const startDrag = ('),source.indexOf('  const pressVisual ='));
  const compiled=(await transformWithOxc(slice,'pointer.ts')).code+'\nexports.startDrag=startDrag;';
  const r=make();r.doc.pages[0]!.visuals[0]!.x=20.25;r.doc.pages[0]!.visuals[1]!.x=160.75;useEditor.getState().load(r);useEditor.getState().set({selectedIds:['a','b']});groupSelection();
  const snapshot=page(), handlers=new Map<string,(event:any)=>void>();const exports:any={};
  vm.runInNewContext(compiled,{exports,expandGroups,groupOf,edit:{onSelect:(ids:string[])=>useEditor.getState().set({selectedIds:ids}),onMove:moveVisuals},window:{addEventListener:(name:string,fn:(e:any)=>void)=>handlers.set(name,fn),removeEventListener:(name:string)=>handlers.delete(name)},scale:1,page:snapshot,latestVisuals:{current:snapshot.visuals},setDragging:()=>{},setGuides:()=>{},setTimeout:(fn:()=>void)=>fn()});
  exports.startDrag({button:0,target:{closest:()=>null},clientX:100,clientY:100},snapshot.visuals[0],null,[snapshot.visuals[0]],false);
  handlers.get('pointermove')!({clientX:140,clientY:140,altKey:true});handlers.get('pointerup')!({});
  assert.equal(page().visuals[1]!.x-page().visuals[0]!.x,140.5);assert.equal(page().visuals[0]!.x,60.25);assert.equal(page().visuals[2]!.x,300);
});
