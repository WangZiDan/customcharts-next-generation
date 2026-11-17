import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {transformWithOxc} from 'vite';
import {devicePresets,devicePreviewHref} from '../../web/src/editor/device-preview.ts';
const jsx={jsx:(type:unknown,props:any)=>({type,props}),jsxs:(type:unknown,props:any)=>({type,props})};
async function component(path:string,name:string,modules:Record<string,any>,globals:Record<string,any>={}){
 const source=readFileSync(new URL(path,import.meta.url),'utf8');
 const result=await transformWithOxc(source,name+'.tsx',{jsx:{runtime:'automatic'}});
 const code=result.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_a,b,n)=>`const {${b.replace(/\bas\b/g,':')}}=require(${JSON.stringify(n)});`).replace(/import ["'][^"']+["'];/g,'').replace('export function '+name,'function '+name)+`;exports.${name}=${name};`;
 const exports:any={};vm.runInNewContext(code,{exports,require:(n:string)=>modules[n]??{},...globals});return exports[name];
}
function descendants(node:any):any[]{return !node||typeof node!=='object'?[]:[node,...[node.props?.children].flat(5).flatMap(descendants)];}
test('device preset uses a fixed encoded same-origin route and real iframe dimensions without scale',async()=>{
 assert.throws(()=>devicePreviewHref('..'));assert.throws(()=>devicePreviewHref('.'));
 assert.deepEqual(devicePresets.map(p=>p.width),[1440,1366,768,1920,375]);
 for(const id of ['r','https://evil.invalid','../x?review=0#x']) {const u=new URL(devicePreviewHref(id,'x&review=0'),'https://app.invalid');assert.equal(u.origin,'https://app.invalid');assert.ok(u.pathname.startsWith('/device-preview/'));assert.equal(u.searchParams.get('page'),'x&review=0');}
 let preset='desktop',closed=0;
 const render=await component('../../web/src/editor/DevicePreview.tsx','DevicePreview',{
 react:{useEffect:()=>{},useRef:(current:any)=>({current}),useState:(v:any)=>typeof v==='string'?[preset,(x:string)=>{preset=x;}]:[0,()=>{}]},'react/jsx-runtime':jsx,'./device-preview.ts':{devicePresets,devicePreviewHref}
 },{document:{activeElement:null}});
 for(const p of devicePresets){preset=p.id;const tree=render({reportId:'r',pageId:'p',onClose:()=>closed++});const nodes=descendants(tree),frame=nodes.find(n=>n.type==='iframe');assert.equal(frame.props.width,p.width);assert.equal(frame.props.style.width,p.width);assert.equal(frame.props.style.transform,undefined);assert.equal(frame.props.sandbox,'allow-scripts allow-same-origin');assert.equal(frame.props.src,'/device-preview/r?page=p');nodes.find(n=>n.props?.['aria-label']==='关闭设备预览').props.onClick();}assert.equal(closed,5);
});
test('device mode blocks actual action button callbacks including external link and downloads',async()=>{
 let writes=0;
 const render=await component('../../web/src/visuals/ActionButton.tsx','ActionButton',{
 react:{useEffect:()=>{},useRef:(current:any)=>({current}),useState:()=>[false,()=>writes++]},'react/jsx-runtime':jsx,
 './host.tsx':{useHost:()=>({mode:'draft',readOnlyPreview:true,model:{tables:[],relationships:[],measures:[]},reportFilters:[],pageFilters:[],extraFor:()=>[],theme:{}})},
 '../../../shared/button-action.ts':{isButtonAction:()=>true,resolveButtonAction:()=>({ok:false,error:'disabled'})},'../../../shared/external-link.ts':{externalLink:()=>({href:'https://example.com',hostname:'example.com'})},'../export/button-excel.ts':{buttonExportContext:()=>{throw Error('no');}}
 });
 for(const kind of ['externalLink','dialog','navigate','exportExcel','exportPdf','reportLink','resetPageFilters','refreshPageData']){const tree=render({visual:{id:'v',filters:[],buttonAction:{kind,label:'test',url:'https://example.com'}}});const button=descendants(tree).find(n=>n.type==='button');assert.equal(button.props['aria-disabled'],true);button.props.onClick({stopPropagation(){}});}assert.equal(writes,0);
});
