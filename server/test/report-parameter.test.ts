import assert from 'node:assert/strict';
import { test } from 'node:test';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isButtonAction } from '../../shared/button-action.ts';
import type { ModelDoc, Visual } from '../../shared/types.ts';
import { SqliteStore } from '../src/store.ts';
import { AccessStore } from '../src/access.ts';
import { HttpError, registerRoutes } from '../src/routes.ts';
import { sha256 } from '../src/crypto.ts';
import { seedManufacturingDb } from '../../scripts/seed-manufacturing-db.ts';
import { openDriver } from '../src/db/drivers.ts';
import { parseConnString } from '../src/db/connstring.ts';
import { clearQueryCache } from '../src/engine/run.ts';
import { createReportParameters } from '../src/report-parameter.ts';
const field={table:'sales_orders',column:'department_id'};
const button:Visual={id:'go',type:'actionButton',x:0,y:0,w:200,h:64,z:1,filters:[],wells:{},format:{},buttonAction:{kind:'reportParameter',label:'详情',reportId:'target',pageId:'detail',sourceVisualId:'source_key'}};
test('parameter transfer proves authorized source and injects fixed target intersection with session/revision guards',async()=>{
 const root=mkdtempSync(join(tmpdir(),'cc-parameter-')), old=process.env.CC_EXTERNAL_SQLITE_DIR, oldNow=Date.now;let clock=oldNow();Date.now=()=>clock;process.env.CC_EXTERNAL_SQLITE_DIR=root;seedManufacturingDb(join(root,'fixture.sqlite'));
 let afterQuery:(()=>void)|undefined;
 const driver=await openDriver(parseConnString('sqlite','fixture.sqlite')),store=new SqliteStore(':memory:'),acl=new AccessStore(':memory:'),app=Fastify();
 try{
  const tables=await driver.listTables(),columns=await driver.listColumns(tables),fks=await driver.listForeignKeys();
  const model:ModelDoc={tables:tables.map(t=>({...t,id:t.name,x:0,y:0,columns:columns['main.'+t.name]!})),relationships:fks.map((f,i)=>({id:String(i),fromTable:f.table,fromColumn:f.column,fromCard:'many',toTable:f.refTable,toColumn:f.refColumn,toCard:'one',active:true})),measures:[]};
  const sourceKey:Visual={...button,id:'source_key',type:'slicer',buttonAction:undefined,wells:{axis:[{id:'key',kind:'column',field}]}};
  const metric:Visual={...button,id:'count',type:'card',buttonAction:undefined,wells:{values:[{id:'count',kind:'column',field:{table:'sales_orders',column:'id'},agg:'countDistinct'}]}};
  const sourceDoc={theme:{mode:'light' as const,palette:'default'},filters:[{id:'saved_range',field:{table:'sales_orders',column:'id'},op:'lte' as const,values:[2000]}],pages:[{id:'source',name:'Source',width:1280,height:800,filters:[],visuals:[sourceKey,button]}]};
  const targetDoc={...sourceDoc,pages:[{id:'detail',name:'Details',width:1280,height:800,acceptParameter:field,filters:[{id:'fixed',field:{table:'sales_orders',column:'id'},op:'lte' as const,values:[2000]}],visuals:[metric]}]};
  const user=store.createUser({username:'synthetic',displayName:'Synthetic',role:'editor',passwordHash:''});
  for(const session of ['one','two'])store.createSession(sha256(session),user.id,new Date(clock+3600000).toISOString());
  store.saveDataSource({id:'ds',name:'Synthetic',kind:'sqlite',database:'fixture.sqlite',secretEnc:null,mode:'fields',createdAt:'',updatedAt:''});
  const common={datasourceId:'ds',model,rev:1,updatedAt:'',createdBy:user.id,publishedRev:1,publishedAt:new Date(clock).toISOString(),visibility:'all' as const,viewerIds:[],allowExport:true};
  store.saveReport({...common,id:'source',name:'Source',doc:sourceDoc,published:{name:'Source',model,doc:sourceDoc}});
  store.saveReport({...common,id:'target',name:'Target',doc:targetDoc,published:{name:'Target',model,doc:targetDoc}});
  const policy=(id:string,patch:object={})=>acl.savePolicy({reportId:id,revision:acl.policy(id)?.revision??0,enabled:true,grants:[{id:'g',subject:'user',subjectId:user.id,actions:['view','design','publish','export'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[{id:'acl',field,op:'eq',values:[1]}],...patch}]});policy('source');policy('target');store.updateUser(user.id,{role:'viewer'});
  await app.register(cookie);app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:'error'}));const guardedDriver=new Proxy(driver,{get(object,key){if(key!=='query')return Reflect.get(object,key);return async(...args:Parameters<typeof driver.query>)=>{const result=await driver.query(...args);const callback=afterQuery;afterQuery=undefined;callback?.();return result;};}});
  registerRoutes(app,{store,accessStore:acl,driverFor:async()=>guardedDriver});
  const request=(url:string,payload:any,session='one')=>app.inject({method:'POST',url,payload,cookies:{cc_session:session}});
  const prepare=async(value:unknown,extra:unknown=[{id:'picked',field,op:'eq',values:[value]}])=>{clock+=2100;return request('/api/reports/source/prepare-parameter',{pageId:'source',visualId:'go',value,extra});};
  assert.ok(isButtonAction(button.buttonAction));
  assert.equal((await prepare(null)).statusCode,400);assert.equal((await prepare(1,[{field,op:'in',values:[1,2]}])).statusCode,400);assert.equal((await prepare(9999)).statusCode,403);assert.equal((await prepare(2)).statusCode,403);
  const prepared=await prepare(1);assert.equal(prepared.statusCode,200,prepared.body);const token=prepared.json().token;assert.match(token,/^[0-9a-f]{64}$/);assert.ok(!prepared.body.includes('department_id'));
  const resolve=await request('/api/reports/target/parameter-context',{token});assert.equal(resolve.statusCode,200,resolve.body);assert.equal(resolve.json().pageId,'detail');
  const query=(patch:object={},session='one')=>request('/api/query',{mode:'published',reportId:'target',pageId:'detail',visualId:'count',navigationContext:token,...patch},session);
  const result=await query();assert.equal(result.statusCode,200,result.body);assert.equal(result.json().main.rows[0][0],670);
  const publication=await app.inject({method:'GET',url:'/api/reports/target/published',cookies:{cc_session:'one'}});assert.equal(publication.json().allowExport,true);const exportContext=publication.json().exportContext;
  assert.equal((await query({exportRows:true})).statusCode,403);assert.equal((await query({exportContext})).statusCode,403);assert.equal((await query({refreshContext:'arbitrary'})).statusCode,403);
  assert.equal((await query({navigationContext:undefined,exportRows:true})).statusCode,200);assert.equal((await query({navigationContext:undefined,exportContext})).statusCode,200);

  assert.equal((await query({},'two')).statusCode,409);assert.notEqual((await query({pageId:'source'})).statusCode,200);assert.equal((await query({navigationContext:'0'.repeat(64)})).statusCode,409);
  const conflicting=await query({extra:[{id:'x',field,op:'eq',values:[2]}]});assert.equal(conflicting.statusCode,200);assert.equal(conflicting.json().main.rows[0][0],0);
  policy('source',{deniedFields:[field]});assert.notEqual((await query()).statusCode,200);policy('source');
  const fresh=await prepare(1);const t2=fresh.json().token;policy('target',{filters:[{id:'acl',field,op:'eq',values:[2]}]});assert.notEqual((await query({navigationContext:t2})).statusCode,200);policy('target');
  const lease=await prepare(1);clock+=300001;assert.equal((await query({navigationContext:lease.json().token})).statusCode,409);
  const latest=await prepare(1);const report=store.getReport('target')!;store.saveReport({...report,publishedRev:2});assert.notEqual((await query({navigationContext:latest.json().token})).statusCode,200);
  const originalSource=store.getReport('source')!, blockedSource=structuredClone(originalSource.published!);blockedSource.doc.filters.push({id:'closed_range',field:{table:'sales_orders',column:'id'},op:'lt',values:[0]});store.saveReport({...originalSource,published:blockedSource,publishedRev:2});
  assert.equal((await prepare(1,[])).statusCode,403,'omitting authored range from client must not remove server mandatory restriction');store.saveReport({...originalSource,publishedRev:3});
 // An unchanged slicer id is not a stable parameter contract: missing/raw/type checks
 // still reject the button. The designer must warn before causing this state.
 for (const axis of [[], [{...sourceDoc.pages[0]!.visuals[0]!.wells.axis![0]!,grain:'year' as const}]]) {
  const saved=store.getReport('source')!, invalid=structuredClone(saved.published!);
  invalid.doc.pages[0]!.visuals[0]!.wells.axis=axis;
  store.saveReport({...saved,published:invalid});
  assert.equal((await prepare(1)).statusCode,403);
  store.saveReport(saved);
 }
  const stringField={table:'departments',column:'name'}, stringValue=(await driver.query('SELECT name FROM departments WHERE id=1')).rows[0]![0] as string;
  const sourceStored=store.getReport('source')!, sourceString=structuredClone(sourceStored.published!);sourceString.doc.pages[0]!.visuals[0]!.wells.axis![0]!.field=stringField;
  store.saveReport({...sourceStored,published:sourceString,publishedRev:sourceStored.publishedRev!+1});
 assert.equal((await prepare(stringValue,[{id:'s',field:stringField,op:'eq',values:[stringValue]}])).statusCode,403,'source numeric-to-text binding breaks unchanged numeric target');
  const targetString=structuredClone(report.published!);targetString.doc.pages[0]!.acceptParameter=stringField;store.saveReport({...report,published:targetString,publishedRev:3});
  const stringLease=await prepare(stringValue,[{id:'s',field:stringField,op:'eq',values:[stringValue]}]);assert.equal(stringLease.statusCode,200,stringLease.body);assert.equal((await query({navigationContext:stringLease.json().token})).json().main.rows[0][0],670);
  assert.equal((await prepare(1,[{id:'s',field:stringField,op:'eq',values:[1]}])).statusCode,400);
  afterQuery=()=>policy('target',{deniedFields:[stringField]});const raced=await prepare(stringValue,[{id:'s',field:stringField,op:'eq',values:[stringValue]}]);assert.notEqual(raced.statusCode,200);assert.equal(raced.json().token,undefined);policy('target');
  store.saveReport({...report,datasourceId:'other',published:{...report.published!,datasourceId:'other'}});assert.equal((await prepare(1)).statusCode,403);
 }finally{await app.close();store.close();acl.close();await driver.close();clearQueryCache();Date.now=oldNow;if(old===undefined)delete process.env.CC_EXTERNAL_SQLITE_DIR;else process.env.CC_EXTERNAL_SQLITE_DIR=old;rmSync(root,{recursive:true,force:true});}
});
test('parameter token store is bounded by per-actor admission and expires independently of refresh tokens',()=>{
 let now=0;const manager=createReportParameters(()=>now);assert.equal(manager.admit('a'),true);assert.equal(manager.admit('a'),false);now=2001;assert.equal(manager.admit('a'),true);
 const token=manager.issue({sourceId:'s',sourcePage:'p',buttonId:'b',targetId:'t',targetPage:'p',filter:{id:'f',field,op:'eq',values:[1]},binding:'opaque-server-only'})!;assert.ok(manager.get(token));assert.equal(manager.get('invalid'),undefined);now+=300001;assert.equal(manager.get(token),undefined);
});

test('client transfer uses only memory, refuses ambiguous source and blocks stale/denied navigation',async()=>{
 const {readFileSync}=await import('node:fs'),{transformWithOxc}=await import('vite'),vm=await import('node:vm');
 const shared=await import('../../shared/button-action.ts');
 const source=await transformWithOxc(readFileSync(new URL('../../web/src/visuals/parameter-transfer.ts',import.meta.url),'utf8'),'parameter-transfer.ts');
 const names=[...source.code.matchAll(/export (?:async )?(?:function|const) (\w+)/g)].map(m=>m[1]);
 const code=source.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_all,bindings,name)=>`const {${bindings.replace(/\bas\b/g,':')}}=require(${JSON.stringify(name)});`).replace(/\bexport (?=(?:async )?(?:function|const))/g,'')+`\nObject.assign(exports,{${names.join(',')}});`;
 let deny=false,calls=0;const api={prepareParameter:async()=>{calls++;if(deny)throw new Error('denied');return{token:'x'.repeat(64),reportId:'target',pageId:'detail'};},resolveParameter:async()=>({pageId:'detail',expiresAt:1})};
 const load=()=>{const exports:any={};vm.runInNewContext(code,{exports,require:(name:string)=>name.includes('button-action')?shared:{api}});return exports;};
 const module=load(),navigations:any[]=[];
 const host:any={parameterFilters:[{id:'reader',field,op:'eq',values:[1]}],mode:'published',editable:false,reportId:'source',pageId:'source',reportFilters:[{id:'fixed_range',field:{table:'sales_orders',column:'id'},op:'lte',values:[2000]}],pageFilters:[],model:{tables:[{id:'sales_orders',columns:[{name:'department_id',dataType:'number'}]}],relationships:[],measures:[]},sourceSlicer:()=>({wells:{axis:[{field}]}}),extraFor:()=>[{id:'pick',field,op:'eq',values:[1]}],gotoReport:(...args:any[])=>navigations.push(args)};
 assert.equal(module.parameterInput(host,button).value,1);assert.ok(module.parameterInput(host,button).extra.every((f:any)=>f.id!=='fixed_range'));assert.equal(module.parameterInput(host,button).extra[0].id,'reader');
 assert.throws(()=>module.parameterInput({...host,extraFor:()=>[{field,op:'in',values:[1,2]}]},button),/唯一值/);
 assert.throws(()=>module.parameterInput({...host,navigationContext:'prior'},button),/连续转发/);assert.throws(()=>module.parameterInput({...host,readOnlyPreview:true},button),/仅发布/);
 await assert.rejects(module.followReportParameter(host,button,()=>false),/已经变化/);assert.equal(navigations.length,0);
 deny=true;await assert.rejects(module.followReportParameter(host,button,()=>true),/denied/);assert.equal(navigations.length,0);
 deny=false;await module.followReportParameter(host,button,()=>true);assert.deepEqual(navigations,[['target',true]]);assert.equal(module.readParameterTransfer('source'),undefined);assert.equal(module.readParameterTransfer('target').resolved,false);await module.validateParameterTransfer('target');assert.equal(module.readParameterTransfer('target').resolved,true);
 await assert.rejects(load().validateParameterTransfer('target'),/已丢失/);assert.equal(calls,3);
});
