import assert from 'node:assert/strict';
import {test} from 'node:test';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import {SqliteStore} from '../src/store.ts';
import {AccessStore} from '../src/access.ts';
import {HttpError,registerRoutes} from '../src/routes.ts';
import {sha256} from '../src/crypto.ts';
import type {ReportDoc,ModelDoc} from '../../shared/types.ts';
test('device saved-review API scopes saved draft, preserves publication, and rejects viewer or revoked permission',async()=>{
 const store=new SqliteStore(':memory:'),accessStore=new AccessStore(':memory:'),app=Fastify();
 try{
 const user=store.createUser({username:'synthetic_device',displayName:'Synthetic Device',role:'viewer',passwordHash:''});store.createSession(sha256('synthetic-device-token'),user.id,new Date(Date.now()+60000).toISOString());
 const doc:ReportDoc={filters:[],theme:{mode:'light',palette:'default'},pages:[{id:'p',name:'Saved draft',width:1280,height:720,filters:[],visuals:[]},{id:'hidden',name:'Restricted',width:1280,height:720,filters:[],visuals:[]}]};
 const model:ModelDoc={tables:[],relationships:[],measures:[]};
 store.saveReport({id:'r',name:'Synthetic',datasourceId:'synthetic-ds',model,doc,rev:2,updatedAt:'',createdBy:'another-author',published:{name:'Published',model,doc:{...doc,pages:[{...doc.pages[0]!,name:'Stable published'}]}},publishedRev:1,publishedAt:'2026-01-01',visibility:'all',viewerIds:[],allowExport:false});
 const grant={id:'g',subject:'user' as const,subjectId:user.id,actions:['design'] as ('view'|'design')[],pageIds:['p'],visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[]};
 const policy=(actions:('view'|'design')[])=>accessStore.savePolicy({reportId:'r',revision:accessStore.policy('r')?.revision??0,enabled:true,grants:[{...grant,actions}]});policy(['design']);
 await app.register(cookie);app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:'error'}));registerRoutes(app,{store,accessStore});
 const get=()=>app.inject({method:'GET',url:'/api/reports/r/review',cookies:{cc_session:'synthetic-device-token'}});
 const snapshot=JSON.stringify(store.getReport('r'));let response=await get();assert.equal(response.statusCode,200,response.body);assert.deepEqual(response.json().doc.pages.map((p:any)=>p.name),['Saved draft']);assert.equal(JSON.stringify(store.getReport('r')),snapshot);
 policy(['view']);response=await get();assert.equal(response.statusCode,403);
 assert.equal((await app.inject({method:'GET',url:'/api/reports/r/review'})).statusCode,401);
 }finally{await app.close();store.close();accessStore.close();}
});
