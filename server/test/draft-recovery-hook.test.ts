import assert from 'node:assert/strict';
import {test} from 'node:test';
import vm from 'node:vm';
import {readFileSync} from 'node:fs';
import {transformWithOxc} from 'vite';
import * as react from 'react';
import * as sharedVisuals from '../../shared/visuals.ts';
import * as identity from '../../web/src/visuals/query-identity.ts';
const result=await transformWithOxc(readFileSync(new URL('../../web/src/visuals/host.tsx',import.meta.url),'utf8'),'host.tsx',{jsx:{runtime:'automatic'}});
const names=[...result.code.matchAll(/export (?:function|const|class) (\w+)/g)].map(m=>m[1]);
const code=result.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_a,b,n)=>`const {${b.replace(/\bas\b/g,':')}}=require(${JSON.stringify(n)});`).replace(/\bexport (?=(?:function|const|class))/g,'')+`\nObject.assign(exports,{${names.join(',')}});`;
const flush=async()=>{for(let i=0;i<8;i++)await Promise.resolve();};
function harness(patch:Record<string,unknown>={}) {
 const host:any={mode:'draft',editable:true,readOnlyPreview:false,reportId:'r',pageId:'p',model:{tables:[],relationships:[],measures:[]},reportFilters:[],pageFilters:[],extraFor:()=>[],drillOf:()=>null,refreshToken:0,...patch};
 let visual:any={id:'v',type:'card',wells:{values:[{id:'x',kind:'column',field:{table:'t',column:'x'}}]},format:{},filters:[]};
 let state:any,timer:()=>void=()=>{},effect:()=>()=>void=()=>()=>{};const refs:any[]=[];let ri=0;
 const requests:{resolve:(x:any)=>void;reject:(e:any)=>void;body:any}[]=[];
 const modules:any={react:{...react,useContext:()=>host,useState:(initial:any)=>{state??=initial;return [state,(next:any)=>{state=typeof next==='function'?next(state):next;}];},useMemo:(f:()=>unknown)=>f(),useRef:(current:any)=>refs[ri++]??(refs[ri-1]={current}),useEffect:(fn:any)=>{effect=fn;}},'../../../shared/visuals.ts':sharedVisuals,'./query-identity.ts':identity,'../api.ts':{api:{query:(body:any)=>new Promise((resolve,reject)=>requests.push({resolve,reject,body}))}}};
 const exports:any={};vm.runInNewContext(code,{exports,require:(name:string)=>{assert.ok(modules[name],name);return modules[name];},setTimeout:(fn:()=>void)=>{timer=fn;return 1;},clearTimeout:()=>{}});
 const render=()=>{ri=0;return exports.useVisualData(visual);};render();let cleanup=effect();timer();
 return {host,requests,state:()=>state,cleanup:()=>cleanup(),render,restart:()=>{cleanup();cleanup=effect();timer();},changeKey:()=>{visual={...visual,filters:[{id:'f',field:{table:'t',column:'x'},op:'eq',values:[2]}]};render();}};
}
const conflict={status:409,code:'draft_revision_changed',message:'changed'};
test('actual editable draft hook retries revision-only rejection once and displays fresh result',async()=>{
 const h=harness();assert.equal(h.requests.length,1);h.requests[0]!.reject(conflict);await flush();assert.equal(h.requests.length,2);assert.equal(h.state().loading,true);assert.equal(h.state().data,null);
 assert.deepEqual(h.requests[0]!.body,h.requests[1]!.body);h.requests[1]!.resolve({main:{rows:[[7]]}});await flush();assert.equal(h.state().data.main.rows[0][0],7);assert.equal(h.state().loading,false);
});
test('actual hook bounds retry and never retries permission errors, viewer, device or published context',async()=>{
 const twice=harness();twice.requests[0]!.reject(conflict);await flush();twice.requests[1]!.reject(conflict);await flush();assert.equal(twice.requests.length,2);assert.equal(twice.state().errorCode,'draft_revision_changed');
 for(const error of [{...conflict,code:'query_context_changed'},{...conflict,status:401},{...conflict,status:403},{...conflict,status:400},{status:0,message:'network'}]){const h=harness();h.requests[0]!.reject(error);await flush();assert.equal(h.requests.length,1);assert.equal(h.state().loading,false);}
 for(const patch of [{mode:'published'},{editable:false},{readOnlyPreview:true}]){const h=harness(patch);h.requests[0]!.reject(conflict);await flush();assert.equal(h.requests.length,1);}
});
test('actual hook cannot retry after unmount, changed query identity or loss of edit context',async()=>{
 for(const action of ['cleanup','changeKey','noedit'] as const){const h=harness();if(action==='cleanup')h.cleanup();else if(action==='changeKey')h.changeKey();else{h.host.editable=false;h.render();}h.requests[0]!.reject(conflict);await flush();assert.equal(h.requests.length,1);}
});


test('published summary pairs number and skipped-navigation notice with the exact request, even when ordinary filters are byte-identical',async()=>{
 const same={id:'one',field:{table:'customers',column:'code'},op:'eq',values:['A']};
 const h=harness({mode:'published',editable:false,reportFilters:[same],navigationFilterRange:{start:0,count:1}});
 const result={main:{rows:[[660]]},warnings:[]};
 assert.deepEqual(JSON.parse(JSON.stringify(h.requests[0]!.body.navigationFilterRange)),{start:0,count:1});
 h.requests[0]!.resolve({...result,navigationFilterSkipped:true});await flush();
 assert.equal(h.render().data.navigationFilterSkipped,true);
 delete h.host.navigationFilterRange; // Same filter remains, but it is now an ordinary condition.
 assert.equal(h.render().data,null,'do not show a stale numbered card or notice in another context');
 h.restart();assert.equal(h.requests.length,2);assert.equal(h.requests[1]!.body.navigationFilterRange,undefined);
 h.requests[1]!.resolve(result);await flush();assert.equal(h.render().data.main.rows[0][0],660);assert.equal(h.render().data.navigationFilterSkipped,undefined);
 h.host.navigationFilterRange={start:0,count:1};assert.equal(h.render().data,null);h.restart();await flush();
 assert.equal(h.requests.length,2,'same carried query can reuse its own cached response');assert.equal(h.render().data.navigationFilterSkipped,true);
 h.cleanup();
});
