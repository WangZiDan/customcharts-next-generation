import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { SqliteStore } from '../src/store.ts';
import { AccessStore } from '../src/access.ts';
import { registerRoutes, HttpError } from '../src/routes.ts';
import { sha256 } from '../src/crypto.ts';
import { seedManufacturingDb } from '../../scripts/seed-manufacturing-db.ts';
import { openDriver } from '../src/db/drivers.ts';
import { parseConnString } from '../src/db/connstring.ts';
import { clearQueryCache } from '../src/engine/run.ts';
import { isButtonAction } from '../../shared/button-action.ts';
import { buildPdf } from '../../shared/pdf.ts';
import type { ModelDoc,Visual } from '../../shared/types.ts';
async function moduleFrom(imports:Record<string,unknown>){
 const source=await transformWithOxc(readFileSync(new URL('../../web/src/export/button-pdf.ts',import.meta.url),'utf8'),'button-pdf.ts');
 const code=source.code.replace(/import\((["'])([^"']+)\1\)/g,(_a,_q,name)=>`Promise.resolve(require(${JSON.stringify(name)}))`).replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_a,b,n)=>`const {${b.replace(/\bas\b/g,':')}}=require(${JSON.stringify(n)});`).replace(/export (async )?function/g,'$1function')+'\nObject.assign(exports,{exportPdfButton,exportPublishedPdf,pdfAuthority});';
 const exports:any={};vm.runInNewContext(code,{exports,Date,Set,require:(name:string)=>imports[name]??{}});return exports;
}
const button:Visual={id:'pdf',type:'actionButton',x:0,y:0,w:200,h:64,z:1,wells:{},filters:[],format:{},buttonAction:{kind:'exportPdf',label:'导出授权 PDF'}};
test('PDF action shape and real PDF bytes are bounded to explicit saved-report semantics',()=>{
 assert.equal(isButtonAction(button.buttonAction),true);
 for(const patch of [{url:'https://example.com'},{pageId:'other'},{carry:[]},{targetVisualId:'table'}])assert.equal(isButtonAction({...button.buttonAction,...patch}),false);
 const bytes=buildPdf([{width:1280,height:960,pxWidth:4,pxHeight:4,jpeg:new Uint8Array(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/2wBDAQkJCQwLDBgNDRgyIRwhMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjIyMjL/wAARCAAEAAQDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDiKKKK+1PnT//Z','base64'))}],'Synthetic PDF');
 const pdf=new TextDecoder().decode(bytes);assert.match(pdf,/^%PDF-1\./);assert.match(pdf,/\/Count 1/);assert.match(pdf,/\/MediaBox \[0 0 960 720\]/);assert.match(pdf,/xref/);assert.match(pdf,/%%EOF/);
});
test('PDF orchestration uses fresh scoped authority, blocks repeat requests and never downloads after revocation',async()=>{
 let snapshot:any={id:'r',name:'Synthetic',allowExport:true,exportContext:'a'.repeat(64),publishedAt:'one',model:{},doc:{pages:[{id:'p',visuals:[button]}]}};
 let downloads=0,queries=0,mutate=()=>{},release:()=>void=()=>{};
 let pause=false;
 const mod=await moduleFrom({'../../../shared/button-action.ts':{isButtonAction},'../api.ts':{api:{published:async()=>{queries++;return structuredClone(snapshot);}}},'./capture.tsx':{exportReportPdf:async(src:any,_progress:any,guard:any)=>{
   assert.equal(src.mode,'published');assert.equal(src.exportContext,'a'.repeat(64));assert.equal(typeof guard.refreshToken,'number');
   if(pause)await new Promise<void>(resolve=>{release=resolve;});mutate();await guard.beforeDownload();downloads++;
 }}});
 const host={mode:'published',editable:false,canExport:true,reportId:'r',pageId:'p'};
 await mod.exportPdfButton(host,'pdf',()=>true);assert.equal(downloads,1);assert.equal(queries,2);
 mutate=()=>{snapshot.allowExport=false;};await assert.rejects(()=>mod.exportPdfButton(host,'pdf',()=>true));assert.equal(downloads,1);
 snapshot.allowExport=true;mutate=()=>{snapshot.exportContext='b'.repeat(64);};await assert.rejects(()=>mod.exportPdfButton(host,'pdf',()=>true));assert.equal(downloads,1);
 snapshot.exportContext='a'.repeat(64);mutate=()=>{};pause=true;
 const first=mod.exportPdfButton(host,'pdf',()=>true);await new Promise(r=>setTimeout(r,0));await assert.rejects(()=>mod.exportPublishedPdf('r',()=>true),/已有 PDF/);release();await first;assert.equal(downloads,2);
 const before=queries;await assert.rejects(()=>mod.exportPdfButton({...host,mode:'draft'},'pdf',()=>true));await assert.rejects(()=>mod.exportPdfButton({...host,canExport:false},'pdf',()=>true));assert.equal(queries,before);
});
test('real Fastify/SQLite PDF authority is session/server bound, checks every query and final scoped snapshot',async()=>{
 const root=mkdtempSync(join(tmpdir(),'cc-pdf-')),old=process.env.CC_EXTERNAL_SQLITE_DIR;process.env.CC_EXTERNAL_SQLITE_DIR=root;
 seedManufacturingDb(join(root,'fixture.sqlite'));const driver=await openDriver(parseConnString('sqlite','fixture.sqlite'));
 const store=new SqliteStore(':memory:'),acl=new AccessStore(':memory:'),app=Fastify();
 try{
  const tables=await driver.listTables(),columns=await driver.listColumns(tables),fks=await driver.listForeignKeys();
  const model:ModelDoc={tables:tables.map(t=>({...t,id:t.name,x:0,y:0,columns:columns['main.'+t.name]!})),relationships:fks.map((f,i)=>({id:String(i),fromTable:f.table,fromColumn:f.column,fromCard:'many',toTable:f.refTable,toColumn:f.refColumn,toCard:'one',active:true})),measures:[]};
  const metric:Visual={...button,id:'count',type:'card',buttonAction:undefined,wells:{values:[{id:'n',kind:'column',field:{table:'sales_orders',column:'id'},agg:'countDistinct'}]}};
  const doc={theme:{mode:'light' as const,palette:'default'},filters:[],pages:[{id:'p',name:'Allowed',width:1280,height:960,filters:[],visuals:[button,metric]},{id:'secret',name:'Not allowed',width:1280,height:960,filters:[],visuals:[]}]};
  const user=store.createUser({username:'synthetic',displayName:'Synthetic',role:'editor',passwordHash:''});for(const token of ['pdf-token','second-session'])store.createSession(sha256(token),user.id,new Date(Date.now()+300000).toISOString());
  store.saveDataSource({id:'ds',name:'Synthetic',kind:'sqlite',database:'fixture.sqlite',secretEnc:null,mode:'fields',createdAt:'',updatedAt:''});
  store.saveReport({id:'r',name:'PDF',datasourceId:'ds',model,doc,rev:1,updatedAt:'',createdBy:user.id,published:null,publishedRev:null,publishedAt:null,visibility:'all',viewerIds:[],allowExport:true});
  const policy=(patch:object={})=>acl.savePolicy({reportId:'r',revision:acl.policy('r')?.revision??0,enabled:true,grants:[{id:'g',subject:'user',subjectId:user.id,actions:['view','design','publish','export'],pageIds:['p'],visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[],...patch}]});policy();
  await app.register(cookie);app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:'error'}));registerRoutes(app,{store,accessStore:acl,driverFor:async()=>driver});
  const request=(method:'GET'|'POST'|'PUT',url:string,payload?:any,token='pdf-token')=>app.inject({method,url,payload,cookies:{cc_session:token}});
  assert.equal((await request('PUT','/api/reports/r',{model,doc})).statusCode,200);assert.equal((await request('POST','/api/reports/r/publish',{})).statusCode,200);store.updateUser(user.id,{role:'viewer'});
  const initial=(await request('GET','/api/reports/r/published')).json();assert.equal(initial.doc.pages.length,1);assert.match(initial.exportContext,/^[0-9a-f]{64}$/);assert.equal(initial.doc.pages[0].visuals[0].buttonAction.kind,'exportPdf');
  const other=(await request('GET','/api/reports/r/published',undefined,'second-session')).json();assert.notEqual(other.exportContext,initial.exportContext);
  const query=(context=initial.exportContext)=>request('POST','/api/query',{mode:'published',reportId:'r',pageId:'p',visualId:'count',exportContext:context});
  assert.equal((await query()).json().main.rows[0][0],3000);assert.equal((await query('0'.repeat(64))).statusCode,409);
  policy({filters:[{id:'department',field:{table:'sales_orders',column:'department_id'},op:'eq',values:[1]}]});assert.equal((await query()).statusCode,409);
  const scoped=(await request('GET','/api/reports/r/published')).json();assert.notEqual(scoped.exportContext,initial.exportContext);assert.equal((await query(scoped.exportContext)).json().main.rows[0][0],991);
  policy({actions:['view']});const revoked=(await request('GET','/api/reports/r/published')).json();assert.equal(revoked.allowExport,false);assert.equal(revoked.exportContext,undefined);assert.equal((await query(scoped.exportContext)).statusCode,403);
 }finally{await app.close();store.close();acl.close();await driver.close();clearQueryCache();if(old===undefined)delete process.env.CC_EXTERNAL_SQLITE_DIR;else process.env.CC_EXTERNAL_SQLITE_DIR=old;rmSync(root,{recursive:true,force:true});}
});
