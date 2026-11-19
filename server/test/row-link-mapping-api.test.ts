import assert from 'node:assert/strict';
import {test} from 'node:test';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import {SqliteStore} from '../src/store.ts';
import {AccessStore} from '../src/access.ts';
import {registerRoutes,HttpError} from '../src/routes.ts';
import {sha256} from '../src/crypto.ts';
import {openDriver} from '../src/db/drivers.ts';
import {parseConnString} from '../src/db/connstring.ts';
import {clearQueryCache} from '../src/engine/run.ts';
import type {Cell,FilterDef,ModelDoc,ReportDoc,ResultField,Visual} from '../../shared/types.ts';
import {resolveRowDrillthrough} from '../../shared/drillthrough.ts';
import {applyRowLinkEdit,idKey} from '../../web/src/editor/row-link-mapping.ts';
import {useEditor} from '../../web/src/editor/store.ts';

test('explicit row mapping repair saves only the active table; real NULL, empty and normal values narrow SQLite without touching publication or grants',async()=>{
  const root=mkdtempSync(join(tmpdir(),'cc-row-mapping-')),old=process.env.CC_EXTERNAL_SQLITE_DIR;
  process.env.CC_EXTERNAL_SQLITE_DIR=root;const dataPath=join(root,'owned.sqlite'),db=new DatabaseSync(dataPath);
  db.exec("CREATE TABLE events(id INTEGER PRIMARY KEY, source_key TEXT, target_key TEXT); INSERT INTO events VALUES(1,NULL,NULL),(2,NULL,'blue'),(3,'A',NULL),(4,'A','A'),(5,'B','A'),(6,'',''),(7,'C','A')");
  const driver=await openDriver(parseConnString('sqlite','owned.sqlite')),store=new SqliteStore(join(root,'app.db')),acl=new AccessStore(join(root,'acl.db')),app=Fastify();
  const audit=new DatabaseSync(join(root,'app.db'),{readOnly:true}),permissions=new DatabaseSync(join(root,'acl.db'),{readOnly:true});
  try {
    const tables=await driver.listTables(),cols=await driver.listColumns(tables);
    const model:ModelDoc={tables:tables.map(t=>({...t,id:t.name,x:0,y:0,columns:cols['main.'+t.name]!})),relationships:[],measures:[]};
    const field=(column:string)=>({table:'events',column});
    const table:Visual={id:'table',type:'table',x:0,y:0,w:500,h:220,z:1,format:{},filters:[],wells:{columns:[{id:'first',kind:'column',field:field('id'),agg:'none'},{id:'chosen',kind:'column',field:field('source_key'),agg:'none'}]},rowLink:{pageId:'detail',carry:[{itemId:'removed',target:field('target_key')}]}};
    const count:Visual={...table,id:'count',type:'card',rowLink:undefined,wells:{values:[{id:'n',kind:'column',field:field('id'),agg:'count'}]}};
    const page={id:'source',name:'Source',width:900,height:650,filters:[],visuals:[table]};
    const doc:ReportDoc={filters:[],theme:{mode:'light',palette:'default'},pages:[{...page,id:'detail',name:'Same raw table ID',visuals:[{...table,rowLink:undefined},count]},page]};
    const editor=store.createUser({username:'synthetic_editor',displayName:'Fixture editor',role:'editor',passwordHash:''}),viewer=store.createUser({username:'synthetic_reader',displayName:'Fixture reader',role:'viewer',passwordHash:''});
    const sid=randomBytes(32).toString('hex'),reader=randomBytes(32).toString('hex');for(const [token,user] of [[sid,editor],[reader,viewer]] as const)store.createSession(sha256(token),user.id,new Date(Date.now()+600000).toISOString());
    store.saveDataSource({id:'ds',name:'Owned SQLite',kind:'sqlite',database:'owned.sqlite',secretEnc:null,mode:'fields',createdAt:'',updatedAt:''});
    store.saveReport({id:'r',name:'Rows',datasourceId:'ds',model,doc,createdBy:editor.id,rev:1,updatedAt:'',published:{name:'Rows',datasourceId:'ds',model,doc:structuredClone(doc)},publishedAt:'2026-11-18T01:00:00Z',publishedRev:1,visibility:'all',viewerIds:[],allowExport:false});
    acl.savePolicy({reportId:'r',revision:0,enabled:true,grants:[{id:'v',subject:'user',subjectId:viewer.id,actions:['view'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[]}]});
    await app.register(cookie);app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:'error'}));registerRoutes(app,{store,accessStore:acl,driverFor:async()=>driver});
    const request=(method:'GET'|'POST'|'PUT',url:string,payload?:object,token=sid)=>app.inject({method,url,payload,cookies:{cc_session:token}});
    const protectedState=()=>[audit.prepare('SELECT published_json,published_rev,published_at,model_json,allow_export,visibility,viewer_ids_json FROM reports').all(),permissions.prepare('SELECT * FROM board_policies ORDER BY id').all()];
    const disk=():ReportDoc=>JSON.parse(audit.prepare('SELECT doc_json FROM reports WHERE id=?').get('r')!.doc_json as string);
    const url='/api/reports/r',opened=await request('GET',url);assert.equal(opened.statusCode,200,opened.body);useEditor.getState().load(opened.json());useEditor.getState().set({pageId:'source',selectedId:'table'});
    const before=disk(),protectedBefore=protectedState(),s=useEditor.getState(),visual=s.doc.pages[1]!.visuals[0]!,owner={reportId:'r',pageId:'source',model:s.model,visual};let rev=opened.json().revision;
    const save=async()=>{const r=await request('PUT',url,{revision:rev,doc:useEditor.getState().doc});assert.equal(r.statusCode,200,r.body);rev=r.json().revision;};
    const query=async(pageId:string,visualId:string,extra:FilterDef[]=[])=>{const r=await request('POST','/api/query',{mode:'draft',reportId:'r',pageId,visualId,extra});assert.equal(r.statusCode,200,r.body);return r.json().main as {fields:ResultField[];rows:Cell[][]};};
    const results=await query('source','table');assert.equal(results.rows.length,7);assert.ok(results.fields.find(f=>f.itemId==='chosen'));
    assert.equal(resolveRowDrillthrough(visual,s.model,results.fields,results.rows[0]!).ok,false);
    assert.equal(applyRowLinkEdit(owner,{kind:'source',index:0,value:idKey('removed')}),false);assert.equal(s.past.length,0);assert.equal(useEditor.getState().doc,s.doc);
    assert.equal(applyRowLinkEdit(owner,{kind:'source',index:0,value:idKey('chosen')}),true);assert.equal(useEditor.getState().past.length,1);await save();
    const expected=structuredClone(before);expected.pages[1]!.visuals[0]!.rowLink!.carry[0]!.itemId='chosen';assert.deepEqual(disk(),expected);
    const reread=await request('GET',url);assert.equal(reread.statusCode,200);assert.deepEqual(reread.json().doc,expected);const repaired=disk().pages[1]!.visuals[0]!;
    const idx=results.fields.findIndex(f=>f.itemId==='chosen');for(const [value,want] of [[null,2],['',1],['A',3]] as const){
      const row=results.rows.find(r=>r[idx]===value)!;assert.ok(row);const nav=resolveRowDrillthrough(repaired,s.model,results.fields,row);assert.ok(nav.ok);assert.equal(nav.filters[0]!.op,value===null?'isNull':value===''?'in':'eq');
      const oracle=db.prepare('SELECT COUNT(*) AS n FROM events WHERE target_key IS ?').get(value)!.n;assert.equal(oracle,want);assert.deepEqual((await query('detail','count',nav.filters)).rows,[[want]]);
    }
    assert.deepEqual((await query('detail','count')).rows,[[7]]);assert.deepEqual(protectedState(),protectedBefore);
    useEditor.getState().undo();await save();assert.deepEqual(disk(),before);useEditor.getState().redo();await save();assert.deepEqual(disk(),expected);
    assert.equal((await request('PUT',url,{revision:rev,doc:before},reader)).statusCode,403);assert.deepEqual(disk(),expected);assert.deepEqual(protectedState(),protectedBefore);
  }finally{clearQueryCache();await app.close();await driver.close();audit.close();permissions.close();store.close();acl.close();db.close();if(old===undefined)delete process.env.CC_EXTERNAL_SQLITE_DIR;else process.env.CC_EXTERNAL_SQLITE_DIR=old;rmSync(root,{force:true,recursive:true});}
});
