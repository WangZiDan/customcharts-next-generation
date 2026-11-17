import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {test} from 'node:test';
import vm from 'node:vm';
import {transformWithOxc} from 'vite';
const transformed=await transformWithOxc(readFileSync(new URL('../../web/src/auth.tsx',import.meta.url),'utf8'),'auth.tsx',{jsx:{runtime:'automatic'}});
const compiled=transformed.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_all,bindings,name)=>`const {${bindings.replace(/\bas\b/g,':')}} = require(${JSON.stringify(name)});`).replace(/export /g,'')+'\nexports.LoginPage=LoginPage;';
function nodes(n:any):any[]{return Array.isArray(n)?n.flatMap(nodes):n?.props?[n,...nodes(n.props.children)]:[];}
for(const setup of [false,true]) test(`authentication ${setup?'setup':'login'} visible labels associate each uniquely named control`,()=>{
  const exports:any={};let count=0;
  vm.runInNewContext(compiled,{exports,require:(name:string)=>{
    if(name==='react')return {createContext:()=>({}),useId:()=>`form-${++count}`,useState:(x:any)=>[x,()=>{}]};
    if(name==='react/jsx-runtime')return {jsx:(type:any,props:any)=>({type,props}),jsxs:(type:any,props:any)=>({type,props})};
    if(name==='./ui.tsx')return {Field:'Field',TextInput:'TextInput',Button:'Button'};
    return {};
  }});
  const render=()=>nodes(exports.LoginPage({setup,onDone:async()=>{}}));
  const fields=render().filter(n=>n.type==='Field');
  assert.equal(fields.length,setup?4:2);
  const ids=new Set<string>();
  for(const field of fields){
    const input=nodes(field.props.children).find(n=>n.type==='TextInput');
    assert.equal(field.props.label.type,'label');
    assert.equal(field.props.label.props.htmlFor,input.props.id);
    assert.equal(field.props.label.props.children,input.props['aria-label']);
    assert.ok(input.props.id);assert.ok(!ids.has(input.props.id));ids.add(input.props.id);
    assert.equal(input.props.autoComplete,input.props.name==='username'?'username':input.props.name==='password'?(setup?'new-password':'current-password'):input.props.name==='confirm'?'new-password':undefined);
  }
  const secondIds=render().filter(n=>n.type==='Field').map(n=>nodes(n.props.children).find(n=>n.type==='TextInput').props.id);
  assert.ok(secondIds.every(id=>!ids.has(id)),'separate mounted forms use separate IDs');
});
