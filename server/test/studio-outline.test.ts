import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import { groupOf } from '../../web/src/editor/visual-groups.ts';
import { VISUAL_LABELS } from '../../shared/visuals.ts';

const transformed = await transformWithOxc(readFileSync(new URL('../../web/src/editor/StudioOutline.tsx', import.meta.url),'utf8'),'StudioOutline.tsx',{jsx:{runtime:'automatic'}});
const compiled = transformed.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_all,bindings,name)=>`const {${bindings.replace(/\bas\b/g,':')}} = require(${JSON.stringify(name)});`).replace('export function StudioOutline','function StudioOutline')+'\nexports.StudioOutline=StudioOutline;';
function nodes(n:any):any[] { return Array.isArray(n)?n.flatMap(nodes):n?.props?[n,...nodes(n.props.children)]:[]; }
function harness() {
 const changes:any[]=[];let added=0,index=0;const hooks:any[]=[];
 const model={tables:[{id:'t'}],measures:[]};
 const pages=[{id:'p1',name:'Overview',visuals:[{id:'v1',type:'line',format:{title:{text:'Revenue'}}}]},{id:'p2',name:'Details',visuals:[]}];
 const state={doc:{pages},model,pageId:'p1',selectedIds:[],set:(p:any)=>changes.push(p)};
 const exports:any={};
 vm.runInNewContext(compiled,{exports,require:(name:string)=>{
  if(name==='react')return{useState:(value:any)=>{const n=index++;if(!(n in hooks))hooks[n]=value;return[hooks[n],(next:any)=>hooks[n]=typeof next==='function'?next(hooks[n]):next];}};
  if(name==='react/jsx-runtime')return{jsx:(type:any,props:any)=>({type,props}),jsxs:(type:any,props:any)=>({type,props})};
  if(name==='./visual-groups.ts')return{groupOf};
  if(name==='../../../shared/visuals.ts')return{VISUAL_LABELS};
  if(name==='../visuals/host.tsx')return{autoTitle:()=> 'Chart'};
  if(name==='./store.ts')return{useEditor:(fn:any)=>fn(state),addPage:()=>added++};
  return{};
 }});
 const reveals:{pageId:string;visualId:string}[]=[];
 const onReveal=(pageId:string,visualId:string)=>reveals.push({pageId,visualId});
 const render=()=>{index=0;return nodes(exports.StudioOutline({onReveal}));};
 return{render,changes,reveals,get added(){return added;}};
}
test('outline selects real page and chart identifiers and preserves multi-page navigation',()=>{
 const h=harness();const buttons=h.render().filter(n=>n.type==='button');
 buttons.find(b=>b.props.title==='Revenue')!.props.onClick();
 assert.deepEqual(h.reveals,[{pageId:'p1',visualId:'v1'}]);
 assert.equal(h.changes.length,0);
 buttons.find(b=>b.props.title==='Details')!.props.onClick();
 assert.equal(h.changes[0].pageId,'p2');
 assert.equal(h.changes[0].selectedIds.length,0);
 assert.equal(h.reveals.length,1);
 buttons.find(b=>b.props['aria-label']==='新增看板页面')!.props.onClick();
 assert.equal(h.added,1);
});
test('outline search locates existing object labels instead of creating synthetic rows',()=>{
 const h=harness();h.render().find(n=>n.type==='input')!.props.onChange({target:{value:'Revenue'}});
 const names=h.render().filter(n=>n.type==='button').map(n=>n.props.title).filter(Boolean);
 assert.equal(names.includes('Revenue'),true);assert.equal(names.includes('Details'),false);
});
