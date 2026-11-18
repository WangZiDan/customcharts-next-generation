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
import { currentPage, duplicatePage, groupSelection, pasteVisuals, useEditor } from '../../web/src/editor/store.ts';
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
 return {id:'local',name:'Synthetic copy',datasourceId:'ds',model:structuredClone(model),doc:{filters:[],theme:{mode:'light',palette:'default'},pages:[page,{...structuredClone(page),id:'other',name:'Collision page'}]}} as unknown as ReportFull;
}
const page=()=>currentPage(useEditor.getState())!;
const titled=(p:Page,title:string)=>p.visuals.find(v=>v.format.title.text===title)!;
function assertMapped(original:Page,copy:Page) {
 for(const [buttonId,targetId,key] of [['parameter','source','sourceVisualId'],['excel','table','targetVisualId']] as const){
  const originalButton=titled(original,buttonId),cloned=titled(copy,buttonId),target=titled(copy,targetId);
  assert.notEqual(cloned.id,originalButton.id);assert.notEqual(target.id,titled(original,targetId).id);
  assert.deepEqual(cloned.buttonAction,{...originalButton.buttonAction,[key]:target.id});
 }
}

test('duplicate page remaps local button sources/targets without touching published destinations and is one reversible edit',()=>{
 const fixture=make(),before=structuredClone(fixture.doc);useEditor.getState().load(fixture);
 duplicatePage('p');const after=useEditor.getState().doc,copy=page();
 assertMapped(before.pages[0]!,copy);assert.deepEqual(after.pages[0],before.pages[0]);assert.deepEqual(after.pages[2],before.pages[1]);assert.deepEqual(fixture.doc,before);
 assert.equal(copy.links![0]!.from.id,titled(copy,'table').id);assert.equal(copy.links![0]!.to.id,titled(copy,'excel').id);
 assert.equal(useEditor.getState().past.length,1);useEditor.getState().undo();assert.deepEqual(useEditor.getState().doc,before);assert.equal(useEditor.getState().past.length,0);
 useEditor.getState().redo();assert.deepEqual(useEditor.getState().doc,after);assert.equal(useEditor.getState().past.length,1);
});

test('pasting both pairs remaps to new ids, retains original objects and has atomic undo/redo',()=>{
 useEditor.getState().load(make());const before=useEditor.getState().doc,original=page();
 const ids=pasteVisuals(original.visuals,original.links);const copies=page().visuals.filter(v=>ids.includes(v.id));
 assertMapped(original,{...page(),visuals:copies});assert.deepEqual(page().visuals.slice(0,4),original.visuals);assert.deepEqual(useEditor.getState().doc.pages[1],before.pages[1]);
 assert.equal(new Set(ids).size,4);assert.equal(useEditor.getState().past.length,1);
 const after=useEditor.getState().doc;useEditor.getState().undo();assert.deepEqual(useEditor.getState().doc,before);useEditor.getState().redo();assert.deepEqual(useEditor.getState().doc,after);
});

test('group copy preserves new group/connector identity and Excel target while button-only same-page copy keeps original reference',()=>{
 useEditor.getState().load(make());useEditor.getState().set({selectedIds:['table','excel']});assert.equal(groupSelection(),true);
 const original=page(),selected=original.visuals.filter(v=>useEditor.getState().selectedIds.includes(v.id));
 const ids=pasteVisuals(selected,original.links),copies=page().visuals.filter(v=>ids.includes(v.id));
 const table=copies.find(v=>v.type==='table')!,button=copies.find(v=>v.type==='actionButton')!;
 assert.ok(table.groupId);assert.equal(button.groupId,table.groupId);assert.notEqual(table.groupId,titled(original,'table').groupId);
 assert.deepEqual(button.buttonAction,{...titled(original,'excel').buttonAction,targetVisualId:table.id});
 assert.equal(page().links!.at(-1)!.from.id,table.id);assert.equal(page().links!.at(-1)!.to.id,button.id);
 useEditor.getState().undo();assert.deepEqual(page(),original);
 for(const name of ['parameter','excel']){
  useEditor.getState().load(make());const original=titled(page(),name),ids=pasteVisuals([original]);
  assert.deepEqual(page().visuals.find(v=>v.id===ids[0])!.buttonAction,original.buttonAction);
 }
});

test('duplicating malformed or stale local references never makes an unrelated copied object their target',()=>{
 for(const kind of ['missing','wrong-kind','malformed'] as const){
  const fixture=make(),original=fixture.doc.pages[0]!;
  if(kind==='missing')original.visuals=original.visuals.filter(v=>v.type==='actionButton');
  if(kind==='wrong-kind')for(const v of original.visuals)if(v.type!=='actionButton')v.type='text';
  if(kind==='malformed')for(const v of original.visuals)if(v.buttonAction)v.buttonAction.label=undefined as unknown as string;
  useEditor.getState().load(fixture);duplicatePage('p');
  for(const name of ['parameter','excel'])assert.deepEqual(titled(page(),name).buttonAction,titled(original,name).buttonAction);
 }
});

test('clipboard provenance rejects button-only cross-page ID collisions atomically and keeps the same-page retry intact',()=>{
 for(const name of ['parameter','excel']){
  useEditor.getState().load(make());const original=structuredClone(page()),button=structuredClone(titled(original,name));
  const origin={reportId:'local',pageId:'p'};useEditor.getState().set({pageId:'other'});
  const before=useEditor.getState().doc,history=useEditor.getState().past,future=useEditor.getState().future,selected=useEditor.getState().selectedIds;
  assert.deepEqual(pasteVisuals([button],[],24,origin),[]);
  assert.equal(useEditor.getState().doc,before);assert.equal(useEditor.getState().past,history);assert.equal(useEditor.getState().future,future);assert.equal(useEditor.getState().selectedIds,selected);assert.deepEqual(button,titled(original,name));
  useEditor.getState().set({pageId:'p'});const ids=pasteVisuals([button],[],24,origin);assert.equal(ids.length,1);
  assert.deepEqual(page().visuals.find(v=>v.id===ids[0])!.buttonAction,button.buttonAction);
 }
});

test('cross-page whole-pair paste binds only included copies, and cross-report clipboard cannot import previous scoped data',()=>{
 useEditor.getState().load(make());const original=structuredClone(page());useEditor.getState().set({pageId:'other'});
 const before=useEditor.getState().doc,origin={reportId:'local',pageId:'p'};
 const ids=pasteVisuals(original.visuals,original.links,24,origin);assert.equal(ids.length,4);
 assertMapped(original,{...page(),visuals:page().visuals.filter(v=>ids.includes(v.id))});assert.deepEqual(useEditor.getState().doc.pages[0],before.pages[0]);
 useEditor.getState().undo();assert.deepEqual(useEditor.getState().doc,before);
 useEditor.getState().set({reportId:'unrelated_report'});
 assert.deepEqual(pasteVisuals(original.visuals,original.links,24,origin),[]);assert.deepEqual(useEditor.getState().doc,before);assert.equal(useEditor.getState().past.length,0);
});

test('a partial mixed clipboard refuses the complete paste instead of adding only the resolvable pair',()=>{
 useEditor.getState().load(make());const originPage=structuredClone(page()),origin={reportId:'local',pageId:'p'};
 const partial=originPage.visuals.filter(v=>v.id!=='table');useEditor.getState().set({pageId:'other'});
 const before=useEditor.getState().doc,past=useEditor.getState().past,future=useEditor.getState().future;
 assert.deepEqual(pasteVisuals(partial,originPage.links,24,origin),[]);
 assert.equal(useEditor.getState().doc,before);assert.equal(useEditor.getState().past,past);assert.equal(useEditor.getState().future,future);
 assert.deepEqual(partial,originPage.visuals.filter(v=>v.id!=='table'));
 const complete=pasteVisuals(originPage.visuals,originPage.links,24,origin);assert.equal(complete.length,4);assert.equal(useEditor.getState().past.length,1);
 assertMapped(originPage,{...page(),visuals:page().visuals.filter(v=>complete.includes(v.id))});
});

test('context paste places both bindings and connectors in one history step without distorting relative geometry',()=>{
 for(const locked of [false,true]){
  const fixture=make();if(locked)fixture.doc.pages[0]!.visuals[0]!.positionLocked=true;
  useEditor.getState().load(fixture);const original=page(),before=useEditor.getState().doc;
  const ids=pasteVisuals(original.visuals,original.links,24,{reportId:'local',pageId:'p'},{x:400,y:300});
  const copies=page().visuals.filter(v=>ids.includes(v.id));assertMapped(original,{...page(),visuals:copies});
  assert.equal(Math.min(...copies.map(v=>v.x)),locked?88:400);assert.equal(Math.min(...copies.map(v=>v.y)),locked?48:300);
  const dx=copies[0]!.x-original.visuals[0]!.x,dy=copies[0]!.y-original.visuals[0]!.y;
  copies.forEach((v,i)=>assert.deepEqual([v.x-original.visuals[i]!.x,v.y-original.visuals[i]!.y,v.w,v.h],[dx,dy,original.visuals[i]!.w,original.visuals[i]!.h]));
  assert.equal(useEditor.getState().past.length,1);const after=useEditor.getState().doc;
  useEditor.getState().undo();assert.deepEqual(useEditor.getState().doc,before);useEditor.getState().redo();assert.deepEqual(useEditor.getState().doc,after);
 }
});

test('ambiguous or wrong-type local IDs cannot be guessed from source order or a colliding destination',()=>{
 for(const broken of ['duplicate-source','duplicate-button','wrong-type'] as const){
  const fixture=make(),original=fixture.doc.pages[0]!;
  if(broken==='duplicate-source')original.visuals.push({...structuredClone(titled(original,'source')),x:800});
  if(broken==='duplicate-button')original.visuals.push({...structuredClone(titled(original,'parameter')),x:800});
  if(broken==='wrong-type')titled(original,'source').type='text';
  useEditor.getState().load(fixture);const snapshot=structuredClone(original.visuals);useEditor.getState().set({pageId:'other'});
  const before=useEditor.getState().doc;
  assert.deepEqual(pasteVisuals(snapshot,[],24,{reportId:'local',pageId:'p'}),[]);
  assert.equal(useEditor.getState().doc,before);assert.equal(useEditor.getState().past.length,0);
  assert.deepEqual(snapshot,original.visuals);
  // Whole-page duplication preserves authored recovery data rather than inventing a binding.
  duplicatePage('p');assert.deepEqual(titled(page(),'parameter').buttonAction,titled(original,'parameter').buttonAction);
 }
});

test('copied button bindings save/reopen through Fastify and disk SQLite without changing source/published/policies or allowing viewer writes',async()=>{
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
