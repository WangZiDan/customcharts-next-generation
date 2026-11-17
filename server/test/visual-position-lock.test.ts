import { expandGroups, groupOf } from '../../web/src/editor/visual-groups.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { addVisual, alignVisuals, autoLayoutFlow, currentPage, distributeVisuals, moveVisuals, setVisualPositionLock, updateVisual, useEditor } from '../../web/src/editor/store.ts';
import type { ReportFull } from '../../shared/types.ts';
const load = () => {
  useEditor.getState().load({id:'r',name:'Lock test',datasourceId:'d',model:{tables:[],relationships:[],measures:[]},doc:{pages:[{id:'p',name:'P',width:1280,height:720,filters:[],visuals:[]}],filters:[],theme:{mode:'light',palette:'default'}}} as unknown as ReportFull);
  return [addVisual('card')!,addVisual('table')!,addVisual('card')!];
};
const snapshot = () => structuredClone(currentPage(useEditor.getState())!.visuals);
test('position lock preserves content editing, default unlocked, history, reload and atomic mixed move/resize/align/distribute', () => {
  const ids=load();
  assert.ok(snapshot().every(v=>v.positionLocked===undefined));
  setVisualPositionLock([ids[0]!],true);
  assert.equal(snapshot()[0]!.positionLocked,true);
  useEditor.getState().undo(); assert.equal(snapshot()[0]!.positionLocked,undefined);
  useEditor.getState().redo(); assert.equal(snapshot()[0]!.positionLocked,true);
  const before=snapshot();
  moveVisuals(before.map(v=>({id:v.id,x:v.x+100,y:v.y+100,w:99,h:99})));
  assert.deepEqual(snapshot(),before);
  useEditor.getState().set({selectedIds:ids});
  for(const mode of ['left','right','hcenter','top','bottom','vcenter'] as const) alignVisuals(mode);
  distributeVisuals('h'); distributeVisuals('v');
  assert.deepEqual(snapshot(),before);
  updateVisual(ids[0]!,v=>{v.x=700;v.y=700;v.w=99;v.h=99;v.description='Editable content';v.format.background='#123456';});
  const edited=snapshot()[0]!;
  assert.deepEqual([edited.x,edited.y,edited.w,edited.h],[before[0]!.x,before[0]!.y,before[0]!.w,before[0]!.h]);
  assert.equal(edited.description,'Editable content');
  const doc=JSON.parse(JSON.stringify(useEditor.getState().doc));
  useEditor.getState().load({id:'r',name:'Lock test',datasourceId:'d',model:{tables:[],relationships:[],measures:[]},doc} as unknown as ReportFull);
  assert.equal(snapshot()[0]!.positionLocked,true);
  setVisualPositionLock([ids[0]!],false);
  moveVisuals([{id:ids[0]!,x:200,y:300,w:240,h:180}]);
  assert.deepEqual([snapshot()[0]!.x,snapshot()[0]!.y,snapshot()[0]!.w,snapshot()[0]!.h],[200,300,240,180]);
});
test('automatic flow arrangement refuses locked nodes without resizing page or changing links', () => {
  const ids=load();
  useEditor.getState().change(d=>{d.doc.pages[0]!.links=[{id:'l',from:{id:ids[0]!,side:'right'},to:{id:ids[1]!,side:'left'}}];});
  setVisualPositionLock([ids[0]!],true);
  const before=JSON.stringify(useEditor.getState().doc);
  assert.equal(autoLayoutFlow('LR'),false);
  assert.equal(JSON.stringify(useEditor.getState().doc),before);
});

test('actual canvas pointer handler collapses blocked mixed selection only on a plain click, not attempted drag', async () => {
  const {readFileSync}=await import('node:fs');
  const {transformWithOxc}=await import('vite');
  const vm=await import('node:vm');
  const source=readFileSync(new URL('../../web/src/canvas/ReportCanvas.tsx',import.meta.url),'utf8');
  const slice=source.slice(source.indexOf('  const startDrag = ('),source.indexOf('  const pressVisual ='));
  const compiled=(await transformWithOxc(slice,'pointer.ts')).code+'\nexports.startDrag=startDrag;';
  const handlers=new Map<string,(event:any)=>void>();
  const selected: string[][]=[]; const moves:unknown[]=[];
  const locked={id:'locked',x:0,y:0,w:200,h:100,positionLocked:true};
  const other={id:'other',x:300,y:0,w:200,h:100};
  const exports:any={};
  vm.runInNewContext(compiled,{exports,edit:{onSelect:(ids:string[])=>selected.push([...ids]),onMove:(...args:unknown[])=>moves.push(args)},
    window:{addEventListener:(name:string,fn:(e:any)=>void)=>handlers.set(name,fn),removeEventListener:(name:string)=>handlers.delete(name)},
    expandGroups,groupOf,scale:1,page:{width:1280,height:720,visuals:[locked,other]},latestVisuals:{current:[locked,other]},setDragging:()=>{},setGuides:()=>{},setTimeout:(fn:()=>void)=>fn()});
  const start=()=>exports.startDrag({button:0,target:{closest:()=>null},clientX:100,clientY:100},locked,null,[locked,other],true);
  start(); handlers.get('pointerup')!({});
  assert.equal(selected.length,1); assert.deepEqual(selected[0],['locked']);
  start(); handlers.get('pointermove')!({clientX:160,clientY:160}); handlers.get('pointerup')!({});
  assert.equal(selected.length,1,'attempted drag retains mixed selection'); assert.equal(moves.length,0);
  start(); handlers.get('pointermove')!({clientX:102,clientY:101}); handlers.get('pointerup')!({});
  assert.equal(selected.length,2,'subthreshold pointer jitter still counts as click');
  assert.equal(handlers.size,0);
});
