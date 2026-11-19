// Production TSX controls and real editor history, following component-library's
// native harness. This is not a browser rendering, layout or keyboard-focus test.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import * as store from '../../web/src/editor/store.ts';
import type { Page, ReportFull, Visual } from '../../shared/types.ts';

const componentUrl=new URL('../../web/src/editor/RowLinkEditor.tsx',import.meta.url);
const transformed=await transformWithOxc(readFileSync(componentUrl,'utf8'),'RowLinkEditor.tsx',{jsx:{runtime:'automatic'}});
const compiled=transformed.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_all,bindings,name)=>`const {${bindings.replace(/\bas\b/g,':')}} = require(${JSON.stringify(name)});`).replace('export function RowLinkEditor','function RowLinkEditor')+'\nexports.RowLinkEditor=RowLinkEditor;';
const nativeRequire=createRequire(componentUrl);
const plain=<T>(v:T):T=>JSON.parse(JSON.stringify(v));
function nodes(n:any):any[]{return Array.isArray(n)?n.flatMap(nodes):n?.props?[n,...nodes(n.props.children)]:[];}
function text(n:any):string{return n==null?'':Array.isArray(n)?n.map(text).join(''):typeof n==='object'?text(n.props?.children):String(n);}
function table(id='table'):Visual{return {id,type:'table',x:20,y:20,w:400,h:220,z:1,wells:{columns:[{id:'customer-source',kind:'column',field:{table:'customers',column:'source_one'},agg:'none'},{id:'second-source',kind:'column',field:{table:'customers',column:'source_two'},agg:'none'}]},filters:[],format:{},rowLink:{pageId:'detail',carry:[{itemId:'customer-source',target:{table:'customers',column:'target_one'}},{itemId:'second-source',target:{table:'customers',column:'target_two'}}]}};}
function setup(change?:(visual:Visual)=>void){
  const visual=table();change?.(visual);
  const page=(id:string,visuals:Visual[]):Page=>({id,name:id==='source'?'当前来源页':'授权详情页',width:1280,height:720,filters:[],visuals});
  const collision=table();collision.rowLink={pageId:'source',carry:[{itemId:'customer-source',target:{table:'customers',column:'source_two'}}]};
  store.useEditor.getState().load({id:'row-map-test',name:'本地行跳转测试',datasourceId:'owned',model:{tables:[{id:'customers',name:'customers',schema:'main',kind:'table',x:0,y:0,columns:['source_one','source_two','target_one','target_two'].map(name=>({name,dataType:'string',dbType:'TEXT',nullable:false}))}],measures:[],relationships:[]},doc:{pages:[page('source',[visual]),page('detail',[collision])],filters:[],theme:{mode:'light',palette:'default'}},publishedAt:'2026-11-18T00:00:00.000Z',allowExport:false,visibility:'private',viewerIds:['original-reader'],dirty:false} as unknown as ReportFull);
  store.useEditor.getState().set({pageId:'source',selectedId:visual.id});
  return plain(store.useEditor.getState().doc);
}
const current=()=>store.useEditor.getState().doc.pages.find(p=>p.id==='source')!.visuals[0]!;
function harness(){
  let index=0,hooks:any[]=[];const exports:any={},instances=new Map<string,any[]>();
  const hook=(initial:any)=>{const i=index++,state=hooks;if(!(i in state))state[i]=typeof initial==='function'?initial():initial;return [state[i],(next:any)=>{state[i]=typeof next==='function'?next(state[i]):next;}];};
  const bound=Object.assign((selector:any)=>selector(store.useEditor.getState()),store.useEditor);
  vm.runInNewContext(compiled,{exports,structuredClone,require:(name:string)=>{
    if(name==='react')return {useState:hook,useMemo:(fn:any)=>fn(),useCallback:(fn:any)=>fn,useRef:(value:any)=>{const [ref]=hook({current:value});return ref;},useEffect:()=>{},useId:()=> 'row-map-test'};
    if(name==='react/jsx-runtime')return {jsx:(type:any,props:any,key:any)=>({type,props,key}),jsxs:(type:any,props:any,key:any)=>({type,props,key})};
    if(name==='./store.ts')return {...store,useEditor:bound};
    if(name==='../ui.tsx')return {Button:'button',IconButton:'button'};
    return nativeRequire(name);
  }});
  const render=()=>{
    const mounted=new Set<string>();
    function expand(node:any,path:string):any {
      if(Array.isArray(node))return node.map((child,i)=>expand(child,`${path}/${i}`));
      if(!node?.props)return node;
      if(typeof node.type==='function'){
        const identity=`${path}/${node.type.name}:${node.key??''}`;mounted.add(identity);
        if(!instances.has(identity))instances.set(identity,[]);
        const prior=hooks,priorIndex=index;hooks=instances.get(identity)!;index=0;
        const result=node.type(node.props);hooks=prior;index=priorIndex;
        return expand(result,identity);
      }
      return {...node,props:{...node.props,children:expand(node.props.children,`${path}/children`)}};
    }
    const tree=expand(exports.RowLinkEditor({visual:current()}),'root');
    for(const key of instances.keys())if(!mounted.has(key))instances.delete(key);
    return nodes(tree);
  };
  const control=(name:string)=>{const found=render().filter(n=>n.props['aria-label']===name);assert.equal(found.length,1,`one named control: ${name}`);return found[0];};
  const button=(label:string)=>{const found=render().filter(n=>n.type==='button'&&text(n)===label);assert.equal(found.length,1,`one button: ${label}`);return found[0];};
  const choose=(name:string,value:string)=>{const c=control(name);assert.notEqual(c.props.disabled,true);c.props.onChange({target:{value}});};
  const click=(label:string)=>{const b=button(label);assert.notEqual(b.props.disabled,true,`${label} enabled`);b.props.onClick();};
  const targetValue=(name:string,column:string)=>{const options=nodes(control(name)).filter(n=>n.type==='option'&&!n.props.disabled&&text(n).includes(column));assert.equal(options.length,1,`one authorized option for ${column}`);return options[0].props.value;};
  return {render,control,button,choose,click,targetValue};
}
function assertSingleUndo(before:ReturnType<typeof setup>){
  const after=plain(store.useEditor.getState().doc);assert.equal(store.useEditor.getState().past.length,1);
  assert.deepEqual(after.pages[1],before.pages[1],'same visual/well IDs on another page are untouched');
  store.useEditor.getState().undo();assert.deepEqual(plain(store.useEditor.getState().doc),before);assert.equal(store.useEditor.getState().past.length,0);
  store.useEditor.getState().redo();assert.deepEqual(plain(store.useEditor.getState().doc),after);
}

test('row mapping: add is local and explicit; cancel and incomplete selections never write or enter history',()=>{
  const before=setup(),h=harness();h.click('添加传参');
  assert.equal(h.control('新传参来源字段').props.value,'');assert.equal(h.control('新传参目标字段').props.value,'');assert.equal(h.button('确认添加').props.disabled,true);
  h.choose('新传参来源字段',h.targetValue('新传参来源字段','source_one'));assert.equal(h.button('确认添加').props.disabled,true);
  assert.deepEqual(plain(store.useEditor.getState().doc),before);assert.equal(store.useEditor.getState().past.length,0);
  h.choose('新传参目标字段',h.targetValue('新传参目标字段','target_two'));
  assert.deepEqual(plain(store.useEditor.getState().doc),before);assert.equal(store.useEditor.getState().past.length,0);
  h.click('取消添加');assert.deepEqual(plain(store.useEditor.getState().doc),before);assert.equal(store.useEditor.getState().past.length,0);
  h.click('添加传参');assert.equal(h.control('新传参来源字段').props.value,'');assert.equal(h.control('新传参目标字段').props.value,'');
});

test('row mapping: explicit add preserves prior mappings and changes only active-page table with one undo',()=>{
  const before=setup(),h=harness();h.click('添加传参');h.choose('新传参来源字段',h.targetValue('新传参来源字段','source_one'));h.choose('新传参目标字段',h.targetValue('新传参目标字段','target_two'));h.click('确认添加');
  assert.deepEqual(plain(current().rowLink),{pageId:'detail',carry:[...before.pages[0]!.visuals[0]!.rowLink!.carry,{itemId:'customer-source',target:{table:'customers',column:'target_two'}}]});
  assertSingleUndo(before);
});

test('row mapping: stale source remains inactive, is not leaked or auto-selected, and can be explicitly repaired',()=>{
  const missing='private-deleted-binding-id';const before=setup(v=>v.rowLink!.carry[0]!.itemId=missing),h=harness();
  const select=h.control('传参 1 来源字段');const option=nodes(select).find(n=>n.type==='option'&&n.props.value===select.props.value);assert.ok(option);assert.equal(option.props.disabled,true);
  assert.ok(!text(h.render()).includes(missing));assert.deepEqual(plain(store.useEditor.getState().doc),before);assert.equal(store.useEditor.getState().past.length,0);
  h.choose('传参 1 来源字段',h.targetValue('传参 1 来源字段','source_one'));assert.equal(current().rowLink!.carry[0]!.itemId,'customer-source');assert.deepEqual(plain(current().rowLink!.carry[1]),before.pages[0]!.visuals[0]!.rowLink!.carry[1]);assertSingleUndo(before);
});

test('row mapping: stale target and missing page retain generic inactive choices until explicit repair',()=>{
  const secret='private-gone-target';const before=setup(v=>v.rowLink!.carry[0]!.target={table:secret,column:'confidential-column'}),h=harness();
  const select=h.control('传参 1 目标字段');const selected=nodes(select).find(n=>n.type==='option'&&n.props.value===select.props.value);assert.ok(selected);assert.equal(selected.props.disabled,true);
  assert.ok(!text(h.render()).includes(secret));assert.ok(!text(h.render()).includes('confidential-column'));assert.deepEqual(plain(store.useEditor.getState().doc),before);
  h.choose('传参 1 目标字段',h.targetValue('传参 1 目标字段','target_one'));assert.deepEqual(plain(current().rowLink!.carry[0]!.target),{table:'customers',column:'target_one'});assertSingleUndo(before);
  const missingPage='private-gone-page';const pageBefore=setup(v=>v.rowLink!.pageId=missingPage),hp=harness();const page=hp.control('行跳转目标页面');const old=nodes(page).find(n=>n.type==='option'&&n.props.value===page.props.value);assert.ok(old);assert.equal(old.props.disabled,true);assert.ok(!text(hp.render()).includes(missingPage));
  assert.deepEqual(plain(store.useEditor.getState().doc),pageBefore);assert.equal(store.useEditor.getState().past.length,0);hp.choose('行跳转目标页面',hp.targetValue('行跳转目标页面','授权详情页'));assert.deepEqual(plain(current().rowLink!.carry),pageBefore.pages[0]!.visuals[0]!.rowLink!.carry);assertSingleUndo(pageBefore);
});

test('row mapping: a retained control cannot edit a same-ID table after active page changes',()=>{
  const before=setup(),h=harness();
  const target=h.control('传参 1 目标字段'),replacement=h.targetValue('传参 1 目标字段','target_two');
  h.click('添加传参');h.choose('新传参来源字段',h.targetValue('新传参来源字段','source_one'));h.choose('新传参目标字段',h.targetValue('新传参目标字段','target_two'));const confirm=h.button('确认添加');assert.notEqual(confirm.props.disabled,true);
  store.useEditor.getState().set({pageId:'detail',selectedId:'table'});
  target.props.onChange({target:{value:replacement}});confirm.props.onClick();
  assert.deepEqual(plain(store.useEditor.getState().doc),before);assert.equal(store.useEditor.getState().past.length,0,'stale source-page handlers never enter history on the other page');
  // Also exercise React's keyed local-draft reset and strict live-object guard:
  // an independent same-page mapping change invalidates both retained handlers.
  setup();const live=harness(),oldTarget=live.control('传参 1 目标字段'),oldValue=live.targetValue('传参 1 目标字段','target_two');
  live.click('添加传参');live.choose('新传参来源字段',live.targetValue('新传参来源字段','source_one'));live.choose('新传参目标字段',live.targetValue('新传参目标字段','target_two'));const oldConfirm=live.button('确认添加');
  store.useEditor.getState().change(d=>{d.doc.pages[0]!.visuals[0]!.rowLink!.carry.pop();});const changed=plain(store.useEditor.getState().doc),history=store.useEditor.getState().past.length;
  oldTarget.props.onChange({target:{value:oldValue}});oldConfirm.props.onClick();
  assert.deepEqual(plain(store.useEditor.getState().doc),changed);assert.equal(store.useEditor.getState().past.length,history);
  assert.equal(live.render().some(n=>n.props['aria-label']==='新传参来源字段'),false,'changed owner key abandons local add draft');
  live.click('添加传参');assert.equal(live.control('新传参来源字段').props.value,'');assert.equal(live.control('新传参目标字段').props.value,'');
});
