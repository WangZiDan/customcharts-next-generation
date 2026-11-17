import assert from 'node:assert/strict';
import {test} from 'node:test';
import {parseStyleFile,serializeStyleFile,appendImportedStyle,STYLE_FILE_LIMIT} from '../../web/src/editor/style-transfer.ts';
import {applyStyleTemplate,type StyleTemplate} from '../../web/src/editor/style-templates.ts';
const item:StyleTemplate={id:'local-private-id',name:'蓝色指标',type:'card',format:{card:{fontSize:32,color:'#123456'},padding:12}};
const raw=serializeStyleFile(item);
test('single versioned style exports no ID and imports only exact safe typed appearance',()=>{
 assert.ok(!raw.includes(item.id));assert.deepEqual(parseStyleFile(raw),{name:item.name,type:item.type,format:item.format});
 const existing=[item],imported=appendImportedStyle(existing,parseStyleFile(raw),'new-id');assert.equal(imported.length,2);assert.equal(existing.length,1);assert.equal(imported[0],item);assert.equal(imported[1]!.id,'new-id');assert.equal(imported[1]!.name,item.name);
 assert.throws(()=>appendImportedStyle(existing,parseStyleFile(raw),item.id));assert.throws(()=>appendImportedStyle(Array.from({length:20},()=>item),parseStyleFile(raw),'new'));
 const visual:any={id:'v',type:'card',wells:{values:['private']},format:{title:{text:'Business title'}},x:20};const before=JSON.stringify(visual);assert.equal(applyStyleTemplate(visual,imported[1]!)!.card.fontSize,32);assert.equal(JSON.stringify(visual),before);
});
test('rejects data, unknown fields, versions, prototypes, HTML, URLs, invalid leaves and oversized bytes',()=>{
 const base=JSON.parse(raw);const attempt=(v:any)=>assert.throws(()=>parseStyleFile(JSON.stringify(v)));
 for(const key of ['id','wells','filters','events','expression','url','data','title'])attempt({...base,template:{...base.template,[key]:'secret'}});
 for(const format of [{title:{text:'secret'}},{card:{fontSize:999}},{padding:'12'},{card:{color:'url(https://example.com)'}},{constructor:{prototype:{polluted:true}}},{card:{fontSize:32},unknown:1},{card:{fontSize:32},title:{show:true,html:'<img>'}},JSON.parse('{"__proto__":{"polluted":true}}')])attempt({...base,template:{...base.template,format}});
 for(const name of ['','<svg onload=x>','a\nb','x'.repeat(41)])attempt({...base,template:{...base.template,name}});
 for(const value of [{...base,version:2},{...base,other:1},{...base,template:{...base.template,type:'table'}},[base],null])attempt(value);
 assert.throws(()=>parseStyleFile('{'));assert.throws(()=>parseStyleFile(' '.repeat(STYLE_FILE_LIMIT+1)));assert.throws(()=>parseStyleFile('汉'.repeat(STYLE_FILE_LIMIT/2)));
 assert.equal(({} as any).polluted,undefined);
});
test('actual React file flow checks first, cancels without storage, confirms append and exports only chosen style',async()=>{
 const {readFileSync}=await import('node:fs'),{transformWithOxc}=await import('vite'),vm=await import('node:vm');
 const source=readFileSync(new URL('../../web/src/editor/StyleTransfer.tsx',import.meta.url),'utf8');const result=await transformWithOxc(source,'StyleTransfer.tsx',{jsx:{runtime:'automatic'}});
 const code=result.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_a,b,n)=>`const {${b.replace(/\bas\b/g,':')}}=require(${JSON.stringify(n)});`).replace('export function StyleTransfer','function StyleTransfer')+';exports.StyleTransfer=StyleTransfer;';
 const states:any[]=[],refs:any[]=[],exports:any={};let si=0,ri=0,writes=0,downloads=0,imported=0,stored=[item];
 vm.runInNewContext(code,{exports,Blob,crypto:{randomUUID:()=> 'import-id'},require:(n:string)=>n==='react'?{useState:(v:any)=>{const i=si++;if(!(i in states))states[i]=v;return [states[i],(x:any)=>{states[i]=x;}];},useRef:(v:any)=>refs[ri++]??(refs[ri-1]={current:v}),useEffect:()=>{}}:n==='react/jsx-runtime'?{jsx:(type:any,props:any)=>({type,props}),jsxs:(type:any,props:any)=>({type,props})}:n==='../ui.tsx'?{Modal:'modal',Button:'button'}:n==='../export/download.ts'?{download:()=>downloads++}:n==='./style-templates.ts'?{readStyleTemplates:()=>stored,writeStyleTemplates:(_u:any,next:any)=>{writes++;stored=next;return true;}}:n==='./style-transfer.ts'?{appendImportedStyle,parseStyleFile,serializeStyleFile,STYLE_FILE_LIMIT}:{}});
 const nodes=(n:any):any[]=>!n||typeof n!=='object'?[]:[n,...[n.props?.children,n.props?.footer].flat(6).flatMap(nodes)];const render=()=>{si=0;ri=0;return nodes(exports.StyleTransfer({userId:'alice',chosen:item,onImported:()=>imported++}));};
 const load=async()=>{await render().find(n=>n.type==='input').props.onChange({currentTarget:{files:[{size:raw.length,text:async()=>raw}],value:'file'}});};
 await load();assert.equal(writes,0);assert.ok(render().find(n=>n.type==='modal'));render().find(n=>n.props?.children==='取消').props.onClick();assert.equal(writes,0);assert.ok(!render().find(n=>n.type==='modal'));
 await load();render().find(n=>n.props?.children==='确认新增个人样式').props.onClick();assert.equal(writes,1);assert.equal(imported,1);assert.equal(stored.length,2);assert.equal(stored[0],item);
 render().find(n=>n.props?.children==='导出选中样式').props.onClick();assert.equal(downloads,1);
 await render().find(n=>n.type==='input').props.onChange({currentTarget:{files:[{size:9000,text:async()=>{throw Error('must not read');}}],value:'file'}});assert.equal(writes,1);assert.ok(!render().find(n=>n.type==='modal'));
});
