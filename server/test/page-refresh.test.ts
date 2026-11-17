import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync,rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { createPageRefresh } from '../src/page-refresh.ts';
import { SqliteStore } from '../src/store.ts';
import { AccessStore } from '../src/access.ts';
import { registerRoutes,HttpError } from '../src/routes.ts';
import { sha256 } from '../src/crypto.ts';
import { seedManufacturingDb } from '../../scripts/seed-manufacturing-db.ts';
import { openDriver } from '../src/db/drivers.ts';
import { parseConnString } from '../src/db/connstring.ts';
import { clearQueryCache } from '../src/engine/run.ts';
import { isButtonAction, resolveButtonAction } from '../../shared/button-action.ts';
import type { ModelDoc,Visual } from '../../shared/types.ts';

test('refresh leases bound capacity, actor cooldown, replay namespace and expiry without eviction bypass',()=>{
 let now=0;const epochs=createPageRefresh({now:()=>now,maxEntries:2,ttlMs:100,cooldownMs:10});
 const a=epochs.issue('actor','session/report/page/scope')!;assert.match(a.token,/^[a-f0-9]{64}$/);assert.equal(epochs.valid(a.token,'other'),false);assert.equal(epochs.valid(a.token,'session/report/page/scope'),true);
 assert.equal(epochs.issue('actor','otherpage'),null);now=10;const b=epochs.issue('actor','otherpage')!;assert.notEqual(a.token,b.token);assert.equal(epochs.issue('another','scope'),null);assert.equal(epochs.valid(a.token,'session/report/page/scope'),true,'capacity must not evict a live lease');
 now=20;const replacement=epochs.issue('actor','session/report/page/scope')!;assert.ok(replacement);assert.equal(epochs.valid(a.token,'session/report/page/scope'),false);assert.equal(epochs.valid(b.token,'otherpage'),true);
 now=120;assert.equal(epochs.valid(replacement.token,'session/report/page/scope'),false);assert.equal(epochs.valid('arbitrary','otherpage'),false);assert.ok(epochs.issue('another','scope'));assert.ok(epochs.stats().entries<=2);
});

test('real SQLite refresh reads changed authorized rows immediately, isolates page/session/actor caches and rejects stale authority',async(t)=>{
 let clock=Date.now();t.mock.method(Date,'now',()=>clock);
 const root=mkdtempSync(join(tmpdir(),'cc-fresh-')),old=process.env.CC_EXTERNAL_SQLITE_DIR;process.env.CC_EXTERNAL_SQLITE_DIR=root;seedManufacturingDb(join(root,'fixture.sqlite'));
 const driver=await openDriver(parseConnString('sqlite','fixture.sqlite')),store=new SqliteStore(':memory:'),acl=new AccessStore(':memory:'),app=Fastify(),db=new DatabaseSync(join(root,'fixture.sqlite'));
 try {
  const tables=await driver.listTables(),columns=await driver.listColumns(tables);
  const model:ModelDoc={tables:tables.map(t=>({...t,id:t.name,x:0,y:0,columns:columns['main.'+t.name]!})),relationships:[],measures:[]};
  const button:Visual={id:'fresh',type:'actionButton',x:0,y:0,w:300,h:64,z:0,filters:[],format:{},wells:{},buttonAction:{kind:'refreshPageData',label:'回源刷新'}};
  const card:Visual={...button,id:'sum',type:'card',buttonAction:undefined,wells:{values:[{id:'amount',kind:'column',field:{table:'sales_orders',column:'total_cents'},agg:'sum'}]}};
  const fixed={id:'fixed',field:{table:'sales_orders',column:'id'},op:'lte' as const,values:[2000]},mandatory={id:'dept',field:{table:'sales_orders',column:'department_id'},op:'eq' as const,values:[1]};
  const doc={theme:{mode:'light' as const,palette:'default'},filters:[],pages:['p','other'].map(id=>({id,name:id,width:1000,height:700,filters:[fixed],visuals:[button,card]}))};
  const user=store.createUser({username:'reader',displayName:'Synthetic',role:'viewer',passwordHash:''}),other=store.createUser({username:'other',displayName:'Other',role:'viewer',passwordHash:''});
  for(const [token,id] of [['session-one',user.id],['session-two',user.id],['other-session',other.id]])store.createSession(sha256(token!),id!,new Date(Date.now()+7200000).toISOString());
  store.saveDataSource({id:'ds',name:'Synthetic',kind:'sqlite',mode:'fields',database:'fixture.sqlite',secretEnc:null,createdAt:'',updatedAt:''});
  store.saveReport({id:'r',name:'Synthetic',datasourceId:'ds',model,doc,rev:1,updatedAt:'',createdBy:'fixture-owner',published:{name:'Synthetic',model,doc},publishedRev:1,publishedAt:'one',visibility:'all',viewerIds:[],allowExport:false});
  const grants=[user,other].map(u=>({id:u.id,subject:'user' as const,subjectId:u.id,actions:['view' as const],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[mandatory]}));
  const policy=()=>acl.savePolicy({reportId:'r',revision:acl.policy('r')?.revision??0,enabled:true,grants});policy();
  await app.register(cookie);app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:'error'}));registerRoutes(app,{store,accessStore:acl,driverFor:async()=>driver});
  const request=(url:string,payload:any,session='session-one')=>app.inject({method:'POST',url,payload,cookies:{cc_session:session}});
  const query=(pageId='p',refreshContext?:string,session='session-one',extra:object[]=[])=>request('/api/query',{reportId:'r',mode:'published',pageId,visualId:'sum',refreshContext,extra},session);
  const before=(await query()).json().main.rows;assert.deepEqual((await query('other')).json().main.rows,before);assert.deepEqual((await query('p',undefined,'session-two')).json().main.rows,before);assert.deepEqual((await query('p',undefined,'other-session')).json().main.rows,before);
  assert.equal((await request('/api/reports/r/refresh-page',{pageId:'p',visualId:'sum'})).statusCode,403,'actual stored visible refresh button required');
  const lease=await request('/api/reports/r/refresh-page',{pageId:'p',visualId:'fresh'});assert.equal(lease.statusCode,200,lease.body);const token=lease.json().token;
  assert.equal((await request('/api/reports/r/refresh-page',{pageId:'other',visualId:'fresh'},'session-two')).statusCode,429,'cooldown spans same actor sessions/pages');
  db.exec('UPDATE sales_orders SET total_cents=total_cents+12345 WHERE id=(SELECT MIN(id) FROM sales_orders WHERE department_id=1 AND id<=2000)');
  const after=Number(before[0][0])+12345;const fresh=await query('p',token);assert.equal(fresh.statusCode,200,fresh.body);assert.equal(fresh.json().main.rows[0][0],after);
  assert.deepEqual((await query('other')).json().main.rows,before);assert.deepEqual((await query('p',undefined,'session-two')).json().main.rows,before);assert.deepEqual((await query('p',undefined,'other-session')).json().main.rows,before);
  assert.equal((await query('other',token)).statusCode,409);assert.equal((await query('p',token,'session-two')).statusCode,409);assert.equal((await query('p',token,'other-session')).statusCode,409);assert.equal((await query('p','guessed-token')).statusCode,409);
  const filtered=await query('p',token,'session-one',[{id:'zero',field:{table:'sales_orders',column:'id'},op:'eq',values:[-1]}]);assert.equal(filtered.statusCode,200);assert.equal(filtered.json().main.rows[0][0],null);
  db.exec('UPDATE sales_orders SET total_cents=total_cents+1 WHERE department_id=1');assert.equal((await query('p',token)).json().main.rows[0][0],after,'replaying lease uses same bounded cache generation, not another bypass');
  clock+=1_800_001;assert.equal((await query('p',token)).statusCode,409,'expired context never falls back to normal cache');
  const otherLease=await request('/api/reports/r/refresh-page',{pageId:'p',visualId:'fresh'},'other-session');assert.equal(otherLease.statusCode,200);
  const r=store.getReport('r')!;store.saveReport({...r,publishedAt:'two'});assert.equal((await query('p',otherLease.json().token,'other-session')).statusCode,409);
  grants[0]!.actions=[];policy();assert.equal((await query('p',token)).statusCode,403);assert.equal((await request('/api/reports/r/refresh-page',{pageId:'p',visualId:'fresh'})).statusCode,403);
  assert.equal(isButtonAction(button.buttonAction),true);assert.equal(isButtonAction({...button.buttonAction,token:'fake'}),false);
 } finally {await app.close();store.close();acl.close();await driver.close();db.close();clearQueryCache();if(old===undefined)delete process.env.CC_EXTERNAL_SQLITE_DIR;else process.env.CC_EXTERNAL_SQLITE_DIR=old;rmSync(root,{recursive:true,force:true});}
});
test('fresh button only requests current published-page action and respects pending/cooldown', async () => {
 const {readFileSync}=await import('node:fs'),{transformWithOxc}=await import('vite'),vm=await import('node:vm');
 const source=await transformWithOxc(readFileSync(new URL('../../web/src/visuals/ActionButton.tsx',import.meta.url),'utf8'),'ActionButton.tsx',{jsx:{runtime:'automatic'}});
 const code=source.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_a,b,n)=>`const {${b.replace(/\bas\b/g,':')}}=require(${JSON.stringify(n)});`).replace('export function ActionButton','function ActionButton')+'\nexports.ActionButton=ActionButton;';
 let calls=0;const host={mode:'published',editable:false,model:{},reportFilters:[],pageFilters:[],extraFor:()=>[],refreshPageData:async()=>{calls++;},refreshBusy:false,refreshCooldown:0};const exports:any={};
 vm.runInNewContext(code,{exports,require:(n:string)=>n==='react'?{useState:()=>[false,()=>{}],useRef:(current:unknown)=>({current}),useEffect:()=>{}}:n==='react/jsx-runtime'?{jsx:(type:unknown,props:unknown)=>({type,props}),jsxs:(type:unknown,props:unknown)=>({type,props})}:n.includes('button-action')?{isButtonAction,resolveButtonAction}:n==='./host.tsx'?{useHost:()=>host}:{}});
 const render=()=>exports.ActionButton({visual:{id:'fresh',filters:[],buttonAction:{kind:'refreshPageData',label:'回源'}}}).props.children[0];assert.equal(calls,0);assert.equal(render().props['aria-disabled'],false);render().props.onClick({stopPropagation(){}});assert.equal(calls,1);
 host.refreshBusy=true;assert.equal(render().props.disabled,true);render().props.onClick({stopPropagation(){}});assert.equal(calls,1);host.refreshBusy=false;host.refreshCooldown=10;assert.equal(render().props.disabled,true);render().props.onClick({stopPropagation(){}});assert.equal(calls,1);host.refreshCooldown=0;host.mode='draft';assert.equal(render().props['aria-disabled'],true);render().props.onClick({stopPropagation(){}});assert.equal(calls,1);host.mode='published';host.editable=true;render().props.onClick({stopPropagation(){}});assert.equal(calls,1);
});
