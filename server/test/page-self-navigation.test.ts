import assert from 'node:assert/strict';
import { test } from 'node:test';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import type { ModelDoc, Page, ReportDoc, ReportFull, Visual } from '../../shared/types.ts';
import { currentPage, duplicatePage, pasteVisuals, useEditor } from '../../web/src/editor/store.ts';
import { SqliteStore } from '../src/store.ts';
import { AccessStore } from '../src/access.ts';
import { HttpError, registerRoutes } from '../src/routes.ts';
import { sha256 } from '../src/crypto.ts';

const model: ModelDoc = { tables: [{id:'orders',name:'orders',kind:'table',schema:'main',x:0,y:0,columns:[{name:'customer_id',dataType:'number',dbType:'INTEGER',nullable:false}]}], relationships: [], measures: [] };
const v=(id:string,type:Visual['type'],z:number):Visual=>({id,type,z,x:24+z*40,y:24,w:160,h:100,wells:{},filters:[],format:{title:{text:id}}});
const field={id:'key',kind:'column' as const,field:{table:'orders',column:'customer_id'},grain:'raw' as const};
function make(): ReportFull {
 const source={...v('source','slicer',1),wells:{axis:[structuredClone(field)]}};
 const table={...v('table','table',2),wells:{columns:[structuredClone(field)]}};
 const parameter={...v('parameter','actionButton',3),buttonAction:{kind:'reportParameter' as const,label:'Open detail',sourceVisualId:'source',reportId:'published_destination',pageId:'published_detail',icon:'arrow' as const,background:'#123456'}};
 const excel={...v('excel','actionButton',4),buttonAction:{kind:'exportExcel' as const,label:'Export detail',targetVisualId:'table',fontSize:15}};
 const page:Page={id:'p',name:'Original',width:1280,height:900,filters:[],visuals:[source,table,parameter,excel],links:[{id:'connection',from:{id:'table',side:'right'},to:{id:'excel',side:'left'}}]};
 page.visuals.push({...v('self','actionButton',5),buttonAction:{kind:'navigate',label:'This page',pageId:'p',carry:[{source:{table:'orders',column:'customer_id'},target:{table:'orders',column:'customer_id'}}],icon:'arrow',fontSize:16}});
 page.visuals.push({...v('cross','actionButton',6),buttonAction:{kind:'navigate',label:'Other page',pageId:'other',carry:[]}});
 return {id:'local',name:'Synthetic copy',datasourceId:'ds',model:structuredClone(model),doc:{filters:[],theme:{mode:'light',palette:'default'},pages:[page,{...structuredClone(page),id:'other',name:'Collision page'}]}} as unknown as ReportFull;
}
const page=()=>currentPage(useEditor.getState())!;
const titled=(p:Page,title:string)=>p.visuals.find(v=>v.format.title.text===title)!;
function assertMapped(original:Page,copy:Page) {
 assert.deepEqual(titled(copy,'self').buttonAction,{...titled(original,'self').buttonAction,pageId:copy.id});
 assert.deepEqual(titled(copy,'cross').buttonAction,titled(original,'cross').buttonAction);
 for(const [buttonId,targetId,key] of [['parameter','source','sourceVisualId'],['excel','table','targetVisualId']] as const){
  const originalButton=titled(original,buttonId),cloned=titled(copy,buttonId),target=titled(copy,targetId);
  assert.notEqual(cloned.id,originalButton.id);assert.notEqual(target.id,titled(original,targetId).id);
  assert.deepEqual(cloned.buttonAction,{...originalButton.buttonAction,[key]:target.id});
 }
}

test('whole-page self navigation targets only its own clone, preserving parameters, source and one-step undo',()=>{
 const fixture=make();useEditor.getState().load(fixture);const original=structuredClone(fixture.doc);duplicatePage('p');
 const result=useEditor.getState().doc;assertMapped(original.pages[0]!,page());assert.notEqual(page().id,'p');assert.deepEqual(result.pages[0],original.pages[0]);assert.deepEqual(fixture.doc,original);assert.equal(useEditor.getState().past.length,1);
 useEditor.getState().undo();assert.deepEqual(useEditor.getState().doc,original);useEditor.getState().redo();assert.deepEqual(useEditor.getState().doc,result);
});
test('ordinary component paste, malformed saved actions and non-button configs are not rewritten',()=>{
 const fixture=make();const original=fixture.doc.pages[0]!;
 const malformed={...v('malformed','actionButton',7),buttonAction:{kind:'navigate',label:'Broken saved configuration',pageId:'p',carry:null}} as unknown as Visual;
 const nonButton={...structuredClone(titled(original,'self')),id:'non-button',type:'text' as const,format:{title:{text:'non-button'}}};original.visuals.push(malformed,nonButton);
 useEditor.getState().load(fixture);const input=titled(page(),'self');const ids=pasteVisuals([input]);assert.deepEqual(page().visuals.find(x=>x.id===ids[0])!.buttonAction,input.buttonAction);useEditor.getState().undo();
 duplicatePage('p');assert.deepEqual(titled(page(),'malformed').buttonAction,malformed.buttonAction);assert.deepEqual(titled(page(),'non-button').buttonAction,nonButton.buttonAction);
});

test('whole-page self navigation saves/reopens through Fastify and disk SQLite without changing source/published/policies or allowing viewer writes',async()=>{
 const root=mkdtempSync(join(tmpdir(),'cc-copy-buttons-')),dbPath=join(root,'app.db'),aclPath=join(root,'access.db');
 const store=new SqliteStore(dbPath),acl=new AccessStore(aclPath),app=Fastify();
 const editorToken=randomBytes(32).toString('hex'),viewerToken=randomBytes(32).toString('hex');
 const sql=(path:string,query:string)=>{const db=new DatabaseSync(path,{readOnly:true});try{return db.prepare(query).all();}finally{db.close();}};
 try {
  const editor=store.createUser({username:'copy_editor',displayName:'Synthetic editor',role:'editor',passwordHash:''});
  const viewer=store.createUser({username:'copy_viewer',displayName:'Synthetic viewer',role:'viewer',passwordHash:''});
  for(const [token,user] of [[editorToken,editor],[viewerToken,viewer]] as const)store.createSession(sha256(token),user.id,new Date(Date.now()+300000).toISOString());
  const fixture=make(),published={name:fixture.name,datasourceId:'ds',model:fixture.model,doc:structuredClone(fixture.doc)};
  store.saveDataSource({id:'ds',name:'Synthetic',kind:'sqlite',database:'unused.sqlite',secretEnc:null,mode:'fields',createdAt:'',updatedAt:''});
  store.saveReport({id:'local',name:fixture.name,datasourceId:'ds',model:fixture.model,doc:fixture.doc,rev:1,updatedAt:'',createdBy:editor.id,published,publishedRev:1,publishedAt:'2026-11-18T00:00:00.000Z',visibility:'all',viewerIds:[],allowExport:false});
  acl.savePolicy({reportId:'local',revision:0,enabled:true,grants:[{id:'design',subject:'user',subjectId:editor.id,actions:['view','design'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[]},{id:'view',subject:'user',subjectId:viewer.id,actions:['view'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[]}]});
  const protectedBefore={published:sql(dbPath,'SELECT published_json,published_rev,published_at,model_json,allow_export,visibility,viewer_ids_json FROM reports'),acl:sql(aclPath,'SELECT * FROM board_policies ORDER BY id')};
  const document=()=>JSON.parse(sql(dbPath,'SELECT doc_json FROM reports WHERE id=\'local\'')[0]!.doc_json as string) as ReportDoc;
  let dispatched=0;
  await app.register(cookie);app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:'error'}));
  registerRoutes(app,{store,accessStore:acl,driverFor:async()=>{dispatched++;throw new Error('No data/action execution is permitted in copy regression');}});
  const request=(method:'GET'|'PUT',url:string,payload?:object,token=editorToken)=>app.inject({method,url,payload,cookies:{cc_session:token}});
  // The unrelated destination is not authorized: the published reader response must keep filtering it.
  const readerBefore=await request('GET','/api/reports/local/published',undefined,viewerToken);assert.equal(readerBefore.statusCode,200,readerBefore.body);
  assert.equal(titled(readerBefore.json().doc.pages[0],'parameter').buttonAction,undefined);
  const open=await request('GET','/api/reports/local');assert.equal(open.statusCode,200,open.body);useEditor.getState().load(open.json());
  const before=structuredClone(document());duplicatePage('p');assert.equal(useEditor.getState().past.length,1);assertMapped(before.pages[0]!,page());const copied=JSON.parse(JSON.stringify(useEditor.getState().doc)) as ReportDoc;
  let revision=open.json().revision;
  // JSON transport omits cloneVisual's explicit undefined sort/topN properties; compare every serialized field.
  const save=async(doc:ReportDoc)=>{const wire=JSON.parse(JSON.stringify(doc)) as ReportDoc;const r=await request('PUT','/api/reports/local',{revision,model:fixture.model,doc});assert.equal(r.statusCode,200,r.body);const loaded=await request('GET','/api/reports/local');assert.equal(loaded.statusCode,200);revision=loaded.json().revision;assert.deepEqual(document(),wire);assert.deepEqual(loaded.json().doc,wire);};
  await save(copied);assert.deepEqual(document().pages[0],before.pages[0]);assertMapped(before.pages[0]!,document().pages[1]!);
  useEditor.getState().undo();await save(useEditor.getState().doc);assert.deepEqual(document(),before);
  useEditor.getState().redo();await save(useEditor.getState().doc);assert.deepEqual(document(),copied);
  const rowsBefore=sql(dbPath,'SELECT * FROM reports');
  assert.equal((await request('GET','/api/reports/local',undefined,viewerToken)).statusCode,403);
  assert.equal((await request('PUT','/api/reports/local',{revision,model:fixture.model,doc:before},viewerToken)).statusCode,403);
  assert.deepEqual(sql(dbPath,'SELECT * FROM reports'),rowsBefore);
  const pub=await request('GET','/api/reports/local/published',undefined,viewerToken);assert.equal(pub.statusCode,200,pub.body);assert.deepEqual(pub.json().doc,readerBefore.json().doc);
  assert.deepEqual({published:sql(dbPath,'SELECT published_json,published_rev,published_at,model_json,allow_export,visibility,viewer_ids_json FROM reports'),acl:sql(aclPath,'SELECT * FROM board_policies ORDER BY id')},protectedBefore);
  assert.equal(dispatched,0,'copying or saving must not execute a target button or data query');
 } finally {await app.close();store.close();acl.close();rmSync(root,{recursive:true,force:true});}
});
