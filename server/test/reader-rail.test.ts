import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import * as reader from '../../web/src/pages/reader-state.ts';
const transformed=await transformWithOxc(readFileSync(new URL('../../web/src/pages/ReaderRail.tsx',import.meta.url),'utf8'),'ReaderRail.tsx',{jsx:{runtime:'automatic'}});
const compiled=transformed.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_all,bindings,name)=>`const {${bindings.replace(/\bas\b/g,':')}} = require(${JSON.stringify(name)});`).replace('export function ReaderRail','function ReaderRail')+'\nexports.ReaderRail=ReaderRail;';
function nodes(n:any):any[] { return Array.isArray(n)?n.flatMap(nodes):n?.props?[n,...nodes(n.props.children)]:[]; }
function harness(storageFails=false) {
  let index=0;const hooks:any[]=[]; const effects:(()=>void)[]=[];const stored=new Map<string,string>();
  const selected:string[]=[];const added:any[]=[];const removed:string[]=[];let resets=0;
  const exports:any={};
  const props:any={report:{id:'report',model:{tables:[{id:'t',name:'Sales',columns:[{name:'city',dataType:'string'}]}]},doc:{pages:[{id:'p1',name:'Overview',filters:[]},{id:'p2',name:'Details',filters:[]}],filters:[]}},pageId:'p1',userId:'u',review:false,filters:[],context:[],selectPage:(id:string)=>selected.push(id),addFilter:(f:any)=>added.push(f),removeFilter:(id:string)=>removed.push(id),resetFilters:()=>resets++,clearContext:()=>{}};
  vm.runInNewContext(compiled,{exports,localStorage:{getItem:(key:string)=>stored.get(key)??null,setItem:(key:string,value:string)=>{if(storageFails)throw Error('blocked');stored.set(key,value);},removeItem:(key:string)=>stored.delete(key)},require:(name:string)=>{
    if(name==='react')return{useState:(initial:any)=>{const i=index++;if(!(i in hooks))hooks[i]=initial;return[hooks[i],(v:any)=>hooks[i]=typeof v==='function'?v(hooks[i]):v];},useEffect:(fn:()=>void)=>effects.push(fn)};
    if(name==='react/jsx-runtime')return{jsx:(type:any,props:any)=>({type,props}),jsxs:(type:any,props:any)=>({type,props})};
    if(name==='./reader-state.ts')return reader;
    if(name==='../visuals/describe.ts')return{filterActive:()=>true,filterText:(_:any,f:any)=>`${f.field.column} ${f.values[0]}`};
    return{};
  }});
  const render=()=>{index=0;effects.length=0;return nodes(exports.ReaderRail(props));};
  render();effects.forEach(fn=>fn());
  return{render,props,stored,selected,added,removed,get resets(){return resets;}};
}
test('reading rail navigates real pages and applies/removes/resets actual typed filters',()=>{
  const h=harness();
  h.render().find(n=>n.type==='nav').props.children[1].props.onClick();assert.deepEqual(h.selected,['p2']);
  h.render().find(n=>n.type==='select').props.onChange({target:{value:JSON.stringify(['t','city'])}});
  h.render().find(n=>n.type==='input').props.onChange({target:{value:'London'}});
  h.render().find(n=>n.type==='form').props.onSubmit({preventDefault(){}});
  assert.equal(h.added[0].values[0],'London');assert.deepEqual(h.added[0].field,{table:'t',column:'city'});
  h.props.filters=h.added;
  h.render().find(n=>n.type==='button'&&n.props['aria-label']?.startsWith('移除筛选')).props.onClick();assert.deepEqual(h.removed,[h.added[0].id]);
  h.render().find(n=>n.type==='button'&&n.props.className==='reader-clear').props.onClick();assert.equal(h.resets,1);
});
test('reading bookmark stores only page id and can be removed without storing query data',()=>{
  const h=harness(); const button=()=>h.render().find(n=>n.type==='button'&&'aria-pressed' in n.props);
  button().props.onClick();assert.deepEqual([...h.stored.values()],['p1']);assert.equal(button().props['aria-pressed'],true);
  button().props.onClick();assert.equal(h.stored.size,0);
});
test('blocked browser storage reports failure without claiming bookmark was saved',()=>{
  const h=harness(true);h.render().find(n=>n.type==='button'&&'aria-pressed' in n.props).props.onClick();
  assert.equal(h.stored.size,0);assert.ok(h.render().some(n=>n.type==='small'&&n.props.children==='浏览器无法保存书签。'));
});
