import assert from 'node:assert/strict';import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';import {randomBytes} from 'node:crypto';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';
import Fastify from 'fastify';import cookie from '@fastify/cookie';
import {SqliteStore} from '../src/store.ts';import {AccessStore} from '../src/access.ts';import {registerRoutes,HttpError} from '../src/routes.ts';import {hashPassword} from '../src/crypto.ts';
import {openDriver} from '../src/db/drivers.ts';import {parseConnString} from '../src/db/connstring.ts';import {clearQueryCache} from '../src/engine/run.ts';
import {readFileSync} from 'node:fs';import vm from 'node:vm';import {transformWithOxc} from 'vite';
import {resolveRowDrillthrough} from '../../shared/drillthrough.ts';import {resolveButtonAction} from '../../shared/button-action.ts';import {resolvePageFilter} from '../../shared/page-button-filter.ts';
import {composeViewerFilters} from '../../shared/navigation-filter-range.ts';
import {cardNavigationRange} from '../../web/src/visuals/query-identity.ts';
import type {Visual,ModelDoc,ReportDoc,FilterDef,WellItem} from '../../shared/types.ts';
async function productionRequest(){const source=readFileSync(new URL('../../web/src/visuals/host.tsx',import.meta.url),'utf8');const slice=source.slice(source.indexOf('export function queryRequest('),source.indexOf('export function interactionFilters('));const code=(await transformWithOxc(slice,'request.ts')).code.replace('export function queryRequest','function queryRequest')+'\nexports.queryRequest=queryRequest;';const output:{queryRequest?: (host:any,visual:Visual,extra:FilterDef[])=>any}={};vm.runInNewContext(code,{exports:output,cardNavigationRange});return output.queryRequest!;}

test('authorized published reader, actual row/navigate/apply resolver outputs and genuine queryRequest: compare related detail rows and independent summary',async()=>{
 const root=mkdtempSync(join(tmpdir(),'cc-owned-mixed-navigation-')),old=process.env.CC_EXTERNAL_SQLITE_DIR;process.env.CC_EXTERNAL_SQLITE_DIR=root;
 const db=new DatabaseSync(join(root,'mixed.sqlite'));
 db.exec("CREATE TABLE customers(code TEXT PRIMARY KEY);CREATE TABLE sales(id INTEGER PRIMARY KEY,customer TEXT NOT NULL,amount INTEGER NOT NULL);CREATE TABLE overhead(id INTEGER PRIMARY KEY,cost INTEGER NOT NULL);INSERT INTO customers VALUES ('A'),('B'),('C');INSERT INTO sales VALUES(1,'A',10),(2,'A',20),(3,'B',35),(4,'C',55);INSERT INTO overhead VALUES(1,110),(2,220),(3,330)");
 const driver=await openDriver(parseConnString('sqlite','mixed.sqlite')),store=new SqliteStore(join(root,'app.db')),acl=new AccessStore(join(root,'acl.db')),app=Fastify();
 const snapshot=new DatabaseSync(join(root,'app.db'),{readOnly:true}),grants=new DatabaseSync(join(root,'acl.db'),{readOnly:true});
 try{
  const tables=await driver.listTables(),cols=await driver.listColumns(tables);
  const model:ModelDoc={tables:tables.map(t=>({...t,id:t.name,x:0,y:0,columns:cols['main.'+t.name]!})),relationships:[{id:'sales-customer',fromTable:'sales',fromColumn:'customer',fromCard:'many',toTable:'customers',toColumn:'code',toCard:'one',active:true}],measures:[]};
  const key={table:'customers',column:'code'},keyFilter:FilterDef={id:'authored-A',field:key,op:'eq',values:['A']},carry=[{source:key,target:key}];
  const item=(id:string,table:string,column:string,agg:WellItem['agg']='none'):WellItem=>({id,kind:'column',field:{table,column},agg});const visual=(id:string,type:Visual['type'],wells:Visual['wells']={}):Visual=>({id,type,wells,filters:[],format:{},x:20,y:20,w:450,h:220,z:1});
  const source:Visual={...visual('source-table','table',{columns:[item('customer-code','customers','code')]}),rowLink:{pageId:'detail',carry:[{itemId:'customer-code',target:key}]}};
  const navigate:Visual={...visual('navigate','actionButton'),buttonAction:{kind:'navigate',label:'前往详情',pageId:'detail',carry}};
  const table=visual('connected-table','table',{columns:[item('order-id','sales','id'),item('amount','sales','amount')]});
  const card=visual('unrelated-card','card',{values:[item('cost','overhead','cost','sum')]});
  const related=visual('related-card','card',{values:[item('total','sales','amount','sum')]});
  const apply:Visual={...visual('apply','actionButton'),filters:[keyFilter],buttonAction:{kind:'applyPageFilter',label:'应用客户条件',carry}};
  const page=(id:string,name:string,filters:FilterDef[],visuals:Visual[])=>({id,name,width:1280,height:720,filters,visuals});
  const doc:ReportDoc={filters:[],theme:{mode:'light',palette:'default'},pages:[page('source','客户', [keyFilter],[source,navigate]),page('detail','详情',[],[table,related,card,apply])]};
  const password=randomBytes(32).toString('hex');const viewer=store.createUser({username:'owned_reader',displayName:'Owned Reader',role:'viewer',passwordHash:hashPassword(password)});
  store.saveDataSource({id:'ds',name:'Synthetic data',kind:'sqlite',database:'mixed.sqlite',secretEnc:null,mode:'fields',createdAt:'',updatedAt:''});
  store.saveReport({id:'mixed',name:'Mixed synthetic',datasourceId:'ds',model,doc,createdBy:'owned-fixture',rev:1,updatedAt:'',published:{name:'Mixed synthetic',datasourceId:'ds',model,doc:structuredClone(doc)},publishedAt:'2026-11-19T00:00:00.000Z',publishedRev:1,visibility:'all',viewerIds:[],allowExport:false});
  acl.savePolicy({reportId:'mixed',revision:0,enabled:true,grants:[{id:'read',subject:'user',subjectId:viewer.id,actions:['view'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[]}]});
  const protectedState=()=>[snapshot.prepare('SELECT doc_json,model_json,published_json,published_rev FROM reports ORDER BY id').all(),grants.prepare('SELECT * FROM board_policies ORDER BY id').all()];const before=protectedState();
  await app.register(cookie);app.setErrorHandler((err,_req,reply)=>err instanceof HttpError?reply.status(err.status).send(err.code?{error:err.message,code:err.code}:{error:err.message}):reply.status(500).send({error:'服务器内部错误'}));registerRoutes(app,{store,accessStore:acl,driverFor:async()=>driver});
  const login=await app.inject({method:'POST',url:'/api/auth/login',payload:{username:'owned_reader',password}});assert.equal(login.statusCode,200);assert.equal(login.json().role,'viewer');
  const cookies=Object.fromEntries(login.cookies.map(c=>[c.name,c.value]));
  const get=await app.inject({method:'GET',url:'/api/reports/mixed/published',cookies});assert.equal(get.statusCode,200,get.body);const report=get.json();assert.deepEqual(report.permissions,['view']);

  const actualRequest=await productionRequest();const common={mode:'published',editable:false,readOnlyPreview:false,reportId:report.id};
  const request=async(visual:Visual,carried:FilterDef[]=[],ordinary:FilterDef[]=[],patch:Record<string,unknown>={},saved:FilterDef[]=[])=>{
   const composed=composeViewerFilters(saved,carried,ordinary);
   const payload=actualRequest({...common,pageId:'detail',reportFilters:composed.filters,navigationFilterRange:composed.range},visual,[]);
   assert.equal(payload.mode,'published');assert.deepEqual(JSON.parse(JSON.stringify(payload.extra)),composed.filters);
   if(visual.type==='card'&&carried.length){assert.deepEqual(JSON.parse(JSON.stringify(payload.navigationFilterRange)),{start:saved.length,count:carried.length});}
   else assert.equal(payload.navigationFilterRange,undefined);
   const res=await app.inject({method:'POST',url:'/api/query',cookies,payload:{...payload,...patch}});return {status:res.statusCode,body:res.json()};
  };
  const row=resolveRowDrillthrough(source,model,[{itemId:'customer-code'}],['A']);assert.ok(row.ok);
  const navigation=resolveButtonAction(navigate.buttonAction,model,['source','detail'],[keyFilter]);assert.ok(navigation.ok);
  const applied=resolvePageFilter(apply.buttonAction,model,[keyFilter],'apply');assert.ok(applied.ok);
  const oracle={all:db.prepare('SELECT id,amount FROM sales ORDER BY id').all().map(x=>[x.id,x.amount]),customerA:db.prepare("SELECT s.id,s.amount FROM sales AS s JOIN customers AS c ON c.code=s.customer WHERE c.code='A' ORDER BY s.id").all().map(x=>[x.id,x.amount]),related:db.prepare("SELECT SUM(amount) AS value FROM sales WHERE customer='A'").get()!.value,unrelated:db.prepare('SELECT SUM(cost) AS value FROM overhead').get()!.value};
  assert.equal(oracle.related,30);assert.equal(oracle.unrelated,660);assert.deepEqual(oracle.customerA,[[1,10],[2,20]]);
  const proofs:Record<string,unknown>={};
  for(const [name,filters] of Object.entries({row:row.filters,navigate:navigation.filters})){
   const connected=await request(table,filters),connectedCard=await request(related,filters),unrelated=await request(card,filters),legacy=await request(card,filters,[],{navigationFilterRange:undefined});
   for(const result of [connected,connectedCard,unrelated,legacy])assert.equal(result.status,200,JSON.stringify(result));
   assert.deepEqual(connected.body.main.rows,oracle.customerA);assert.deepEqual(connectedCard.body.main.rows,[[oracle.related]]);assert.equal(connectedCard.body.navigationFilterSkipped,undefined);
   assert.deepEqual(unrelated.body.main.rows,[[oracle.unrelated]]);assert.equal(unrelated.body.navigationFilterSkipped,true);
   assert.deepEqual({...unrelated.body,ms:0,navigationFilterSkipped:undefined},{...legacy.body,ms:0,navigationFilterSkipped:undefined},'coverage metadata must not change values, SQL or ordinary warnings');assert.equal(legacy.body.navigationFilterSkipped,undefined);
   proofs[name]={connected,connectedCard,unrelated};
  }
  const base=await request(card);assert.equal(base.status,200);assert.deepEqual(base.body.main.rows,[[660]]);assert.equal(base.body.navigationFilterSkipped,undefined);
  // Client IDs/values are intentionally colliding; only the sanitized positional range counts.
  const carriedCost:FilterDef={id:'same',field:{table:'overhead',column:'cost'},op:'gte',values:[110]};
  const prefixed=await request(card,row.filters,[],{},[carriedCost]);assert.equal(prefixed.status,200);assert.deepEqual(prefixed.body.main.rows,[[660]]);assert.equal(prefixed.body.navigationFilterSkipped,true,'carried range starts after the saved filter');
  const ordinarySkipped:FilterDef={id:'same',field:key,op:'eq',values:[110]};
  const mixed=await request(card,[carriedCost],[ordinarySkipped]);assert.equal(mixed.status,200);assert.deepEqual(mixed.body.main.rows,[[660]]);assert.equal(mixed.body.navigationFilterSkipped,undefined);assert.ok(mixed.body.warnings.length);
  for(const ordinary of [row.filters[0]!,{...row.filters[0]!,id:'unrelated-id',values:['B']}]){const result=await request(card,[],[ordinary]);assert.equal(result.status,200);assert.equal(result.body.navigationFilterSkipped,undefined);assert.deepEqual(result.body.main.rows,[[660]]);}
  const sameField=await request(card,[row.filters[0]!],[{...row.filters[0]!,values:['B']}],{navigationFilterRange:{start:1,count:0}});assert.equal(sameField.status,200);assert.equal(sameField.body.navigationFilterSkipped,undefined);
  for(const range of [null,{},[],{start:-1,count:1},{start:0.5,count:1},{start:0,count:1.5},{start:0,count:2},{start:1,count:1},{start:'0',count:1},{start:0,count:-1}]){const result=await request(card,row.filters,[],{navigationFilterRange:range});assert.equal(result.status,200,JSON.stringify(range));assert.equal(result.body.navigationFilterSkipped,undefined,JSON.stringify(range));assert.deepEqual(result.body.main.rows,[[660]]);}
  const tableHint=await request(table,row.filters,[],{navigationFilterRange:{start:0,count:1}});assert.equal(tableHint.status,200);assert.deepEqual(tableHint.body.main.rows,oracle.customerA);assert.equal(tableHint.body.navigationFilterSkipped,undefined,'non-card requests never acquire the card-only hint');
  const strict=await request(card,applied.filters);assert.equal(strict.status,400);assert.equal(strict.body.code,'filter');assert.equal(strict.body.error,'当前图表无法应用按钮筛选，请移除该条件或检查目标字段关系');assert.equal(strict.body.main,undefined);assert.equal(strict.body.navigationFilterSkipped,undefined);
  const publishedAfter=await app.inject({method:'GET',url:'/api/reports/mixed/published',cookies});assert.equal(publishedAfter.statusCode,200);assert.deepEqual(publishedAfter.json(),report);assert.deepEqual(protectedState(),before);
  assert.equal((await app.inject({method:'GET',url:'/api/reports/mixed',cookies})).statusCode,403);
  assert.deepEqual(protectedState(),before);
  console.log('Navigation coverage: real viewer; row+navigate 2 detail rows / related 30 / unrelated 660+flag; ordinary skips, malformed ranges and same-page 400 unchanged; SQLite published/ACL unchanged.');
 }finally{clearQueryCache();await app.close();await driver.close();snapshot.close();grants.close();store.close();acl.close();db.close();if(old===undefined)delete process.env.CC_EXTERNAL_SQLITE_DIR;else process.env.CC_EXTERNAL_SQLITE_DIR=old;rmSync(root,{recursive:true,force:true});}
});
