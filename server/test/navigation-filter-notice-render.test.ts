// Real production React static markup, not a browser/layout/focus certification.
// Only query/context hooks receive owned synthetic responses; renderers and UI
// components below execute their actual production TSX and shared formatters.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { themeOf } from '../../web/src/visuals/theme.ts';
import type { ModelDoc, Visual, VisualData } from '../../shared/types.ts';

async function compile(path:string,names:string[],adapters:Record<string,unknown>={}){
  const url=new URL('../../'+path,import.meta.url);
  const {code}=await transformWithOxc(readFileSync(url,'utf8'),path,{jsx:{runtime:'automatic'}});
  const executable=code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_all,bindings,name)=>`const {${bindings.replace(/\bas\b/g,':')}} = require(${JSON.stringify(name)});`).replace(/\bexport (?=(?:const|let|var|function|class)\b)/g,'')+'\n'+names.map(name=>`exports.${name}=${name};`).join('\n');
  const exports:any={},require=createRequire(url);
  vm.runInNewContext(executable,{exports,console,URL,Map,Set,WeakMap,require:(name:string)=>Object.hasOwn(adapters,name)?adapters[name]:require(name)});
  return exports;
}
const ui=await compile('web/src/ui.tsx',['Button','Checkbox','Dropdown','cx','toast']);
const host=await compile('web/src/visuals/host.tsx',['hasFields','autoTitle','findColumn']);
let context:any,result:any;
const hostAdapter={...host,useHost:()=>context,useVisualData:()=>result};
const help=await compile('web/src/visuals/VisualHelp.tsx',['QueryGuide','VisualExplanation','ActiveFilters'],{'../ui.tsx':ui,'./host.tsx':hostAdapter});
const unavailable=(name:string)=>new Proxy({}, {get:(_obj,field)=>{if(field==='then')return undefined;return ()=>{throw new Error('Unexpected non-card renderer: '+name+'.'+String(field));};}});
const adapters:Record<string,unknown>={'../ui.tsx':ui,'./host.tsx':hostAdapter,'./VisualHelp.tsx':help};
for(const name of ['EChart','CategoryFilter','ActionButton','PlainText','RankingCard','StatusCard','ProgressCard','TrendKpi','FlowCard','ColorCards','ParentChildTable','Grid','icons'])adapters['./'+name+'.tsx']=unavailable(name);
const {VisualView}=await compile('web/src/visuals/VisualView.tsx',['VisualView'],adapters);

const notice='部分跳转筛选未应用于此指标；此数值未完全按所选记录筛选。';
const skipped='有筛选条件所在的表和这张图用到的表没有关联，已忽略';
const filterError='当前图表无法应用按钮筛选，请移除该条件或检查目标字段关系';
const model:ModelDoc={tables:[{id:'overhead',name:'overhead',schema:'main',kind:'table',x:0,y:0,columns:[{name:'cost',dbType:'INTEGER',dataType:'number',nullable:false}]}],relationships:[],measures:[]};
const card:Visual={id:'independent-card',type:'card',wells:{values:[{id:'cost',kind:'column',field:{table:'overhead',column:'cost'},agg:'sum'}]},filters:[],format:{},x:20,y:20,w:450,h:220,z:1};
const data=(flag=false,warnings:string[]=[skipped]):VisualData & {navigationFilterSkipped?:true}=>({main:{fields:[{key:'c0',itemId:'cost',well:'values',label:'cost',role:'measure',dataType:'number'}],rows:[[660]],truncated:false},warnings,ms:0,...(flag?{navigationFilterSkipped:true as const}:{})});
const plain=(html:string)=>html.replace(/<[^>]*>/g,'').replaceAll('&quot;','"').replaceAll('&#x27;',"'").replaceAll('&lt;','<').replaceAll('&gt;','>').replaceAll('&amp;','&');
function render(options:{data?:VisualData;mode?:'published'|'draft';editable?:boolean;readOnlyPreview?:boolean;error?:string;errorCode?:string;visual?:Visual}={}){
  context={model,theme:themeOf(undefined),mode:options.mode??'published',editable:options.editable??false,readOnlyPreview:options.readOnlyPreview??false,canExport:false,selectedKeys:()=>new Set(),drillOf:()=>null,filtersFor:()=>[]};
  result={data:options.data??data(),loading:false,error:options.error??null,errorCode:options.errorCode};
  return renderToStaticMarkup(React.createElement(VisualView,{visual:options.visual??card}));
}
function number(html:string){return html.match(/<div class="card-value"[^>]*>([\s\S]*?)<\/div>/)?.[1];}
function statusTexts(html:string){return [...html.matchAll(/<([a-z][a-z0-9]*)\b[^>]*\brole="status"[^>]*>([\s\S]*?)<\/\1>/g)].map(match=>plain(match[2]!));}

test('published reader receives a fixed accessible navigation-coverage notice without changing the independent 660',()=>{
  const response=data(true,[skipped,'private excluded-field-label must not be disclosed']);const before=structuredClone(response),html=render({data:response});
  assert.equal(number(html),'660');assert.deepEqual(statusTexts(html),[notice]);assert.ok(plain(html).includes(notice));assert.ok(html.includes('data-export-state="ready"'));
  assert.ok(!html.includes(skipped));assert.ok(!html.includes('private excluded-field-label'));assert.ok(!html.includes('class="vz-warn"'));
  assert.deepEqual(response,before,'presentation does not mutate query results or substitute zero');
  assert.ok(!statusTexts(html)[0]!.includes('cost'),'notice reveals neither result-field nor unavailable-filter names');
  const flaggedWithoutRawWarning=render({data:data(true,[])});assert.equal(number(flaggedWithoutRawWarning),'660');assert.deepEqual(statusTexts(flaggedWithoutRawWarning),[notice],'rendering follows the safe flag, not warning-string matching');
});

test('default and related results and raw-warning-only responses never imply a skipped navigation filter',()=>{
  for(const response of [data(false,[]),data(false,[skipped]),data(false,['无关的普通查询警告'])]){
    const html=render({data:response});assert.equal(number(html),'660');assert.ok(!html.includes(notice));assert.deepEqual(statusTexts(html),[]);assert.ok(!html.includes('class="vz-warn"'));
  }
});

test('author, draft and read-only device preview exclude the published-reader notice',()=>{
  for(const options of [{editable:true,mode:'draft' as const},{editable:true,mode:'published' as const},{editable:false,mode:'draft' as const},{editable:false,mode:'draft' as const,readOnlyPreview:true},{editable:false,mode:'published' as const,readOnlyPreview:true}]){
    const html=render({...options,data:data(true)});assert.equal(number(html),'660');assert.ok(!html.includes(notice));assert.deepEqual(statusTexts(html),[]);
    assert.equal(html.includes('class="vz-warn"'),options.editable,'existing author-only raw-warning tooltip is preserved');
  }
});

test('an actual filter guide supersedes retained numeric data and renders retry, not a coverage notice or card value',()=>{
  const html=render({data:data(true),error:filterError,errorCode:'filter'});
  assert.ok(html.includes('class="query-guide"'));assert.ok(plain(html).includes(filterError));assert.match(html,/<button\b[^>]*>[\s\S]*?重试[\s\S]*?<\/button>/);
  assert.equal(number(html),undefined);assert.ok(!plain(html).includes('660'));assert.ok(!html.includes(notice));assert.deepEqual(statusTexts(html),[]);assert.ok(html.includes('data-export-state="error"'));
});

test('non-summary multicard preserves its existing rendering instead of receiving a card-specific notice',()=>{
  const html=render({data:data(true),visual:{...card,type:'multiCard'}});
  assert.ok(html.includes('class="multi-card"'));assert.equal(number(html),'660');assert.ok(!html.includes(notice));assert.deepEqual(statusTexts(html),[]);
});
