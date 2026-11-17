import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import * as react from 'react';
import * as sharedVisuals from '../../shared/visuals.ts';
import * as identity from '../../web/src/visuals/query-identity.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { seedManufacturingDb } from '../../scripts/seed-manufacturing-db.ts';
import { openDriver } from '../src/db/drivers.ts';
import { parseConnString } from '../src/db/connstring.ts';
import { SqliteStore } from '../src/store.ts';
import { AccessStore } from '../src/access.ts';
import { HttpError, registerRoutes } from '../src/routes.ts';
import { sha256 } from '../src/crypto.ts';
import { queryVisual } from '../src/engine/visual.ts';
import { DIALECTS } from '../src/db/dialect.ts';
import { clearQueryCache } from '../src/engine/run.ts';
import type { ModelDoc, Visual, FilterDef } from '../../shared/types.ts';
import { rankedRows } from '../../web/src/visuals/ranking.ts';
async function moduleFrom(path: string, imports: Record<string, unknown>) {
  const source = await transformWithOxc(readFileSync(new URL(path, import.meta.url), 'utf8'), path, { jsx: { runtime: 'automatic' } });
  const names = [...source.code.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(m => m[1]);
  const compiled = source.code.replace(/import\((["'])([^"']+)\1\)/g, (_all, _quote, name) => 'Promise.resolve(require(' + JSON.stringify(name) + '))').replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g, (_all, bindings, name) => `const {${bindings.replace(/\bas\b/g, ':')}} = require(${JSON.stringify(name)});`).replace(/\bexport (?=(?:async )?(?:function|const|class))/g, '') + `\nObject.assign(exports, {${names.join(',')}});`;
  const exports: any = {};
  vm.runInNewContext(compiled, { exports, require: (name: string) => { assert.ok(imports[name], 'unexpected test import ' + name); return imports[name]; } });
  return exports;
}
const visual:Visual={id:'ranking',type:'rankingCard',x:0,y:0,w:700,h:400,z:0,filters:[],format:{ranking:{count:20,direction:'desc'}},wells:{axis:[{id:'category',kind:'column',field:{table:'ranking_points',column:'category'}}],values:[{id:'delta',kind:'column',field:{table:'ranking_points',column:'delta'},agg:'sum'}]}};
test('ranking real SQLite changes, save/reopen/publish and scoped field denial',async()=>{
 const root=mkdtempSync(join(tmpdir(),'cc-ranking-'));const old=process.env.CC_EXTERNAL_SQLITE_DIR;process.env.CC_EXTERNAL_SQLITE_DIR=root;
 seedManufacturingDb(join(root,'fixture.sqlite'));
 const db=new DatabaseSync(join(root,'fixture.sqlite'));
 db.exec("CREATE TABLE ranking_points(category TEXT,delta REAL); INSERT INTO ranking_points VALUES('01',100),('02',100),('03',0),('04',-5),('05',-10),('06',NULL);");db.close();
 const driver=await openDriver(parseConnString('sqlite','fixture.sqlite'));
 const store=new SqliteStore(':memory:'),acl=new AccessStore(':memory:'),app=Fastify();
 try{
  const tables=await driver.listTables(),columns=await driver.listColumns(tables),fks=await driver.listForeignKeys();
  const model:ModelDoc={tables:tables.map(t=>({...t,id:t.name,x:0,y:0,columns:columns['main.'+t.name]!})),relationships:fks.map((f,i)=>({id:String(i),fromTable:f.table,fromColumn:f.column,fromCard:'many',toTable:f.refTable,toColumn:f.refColumn,toCard:'one',active:true})),measures:[]};
  const user=store.createUser({username:'synthetic',displayName:'Synthetic',role:'editor',passwordHash:''});store.createSession(sha256('ranking-token'),user.id,new Date(Date.now()+300000).toISOString());
  store.saveDataSource({id:'ds',name:'Synthetic',kind:'sqlite',database:'fixture.sqlite',secretEnc:null,mode:'fields',createdAt:'',updatedAt:''});
  const doc={theme:{mode:'light' as const,palette:'default'},filters:[],pages:[{id:'p',name:'Ranking',width:1000,height:700,filters:[],visuals:[visual]}]};
  store.saveReport({id:'r',name:'Ranking',datasourceId:'ds',model,doc,rev:1,updatedAt:'',createdBy:user.id,published:null,publishedRev:null,publishedAt:null,visibility:'all',viewerIds:[],allowExport:false});
  const policy=(deniedFields:{table:string;column:string}[]=[], filters:FilterDef[]=[])=>acl.savePolicy({reportId:'r',revision:acl.policy('r')?.revision??0,enabled:true,grants:[{id:'g',subject:'user',subjectId:user.id,actions:['view','design','publish'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields,filters}]});policy();
  await app.register(cookie);app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:'error'}));registerRoutes(app,{store,accessStore:acl,driverFor:async()=>driver});
  const request=(method:'GET'|'POST'|'PUT',url:string,payload?:any)=>app.inject({method,url,payload,cookies:{cc_session:'ranking-token'}});
  assert.equal((await request('PUT','/api/reports/r',{model,doc})).statusCode,200);assert.deepEqual((await request('GET','/api/reports/r')).json().doc.pages[0].visuals[0],visual);assert.equal((await request('POST','/api/reports/r/publish',{})).statusCode,200);
  const hostFns=await moduleFrom('../../web/src/visuals/host.tsx',{react,'../../../shared/visuals.ts':sharedVisuals,'./query-identity.ts':identity,'../api.ts':{api:{}}});
  const host={mode:'draft',reportId:'r',pageId:'p',model,reportFilters:[],pageFilters:[]};
  const draftQuery=async(direction:string,count:number)=>{
    const v={...visual,format:{ranking:{direction,count,fontSize:30,accent:'#ff0000'}}};
    const payload=hostFns.queryRequest(host,v,[]);
    assert.deepEqual(JSON.parse(JSON.stringify(payload.visual.format.ranking)),{direction,count});
    const response=await request('POST','/api/query',payload);assert.equal(response.statusCode,200,response.body);return response.json().main.rows;
  };
  assert.deepEqual(await draftQuery('desc',3),[['01',100],['02',100],['03',0]]);
  assert.deepEqual(await draftQuery('asc',2),[['05',-10],['04',-5]]);
  assert.deepEqual(await draftQuery('desc',3),[['01',100],['02',100],['03',0]]);
  store.updateUser(user.id,{role:'viewer'});
  const query=(more:object={})=>request('POST','/api/query',{mode:'published',reportId:'r',pageId:'p',visualId:'ranking',...more});
  const result=await query();assert.equal(result.statusCode,200,result.body);
  const control=await driver.query('SELECT category,SUM(delta) FROM ranking_points GROUP BY category ORDER BY SUM(delta) IS NULL,SUM(delta) DESC,category');
  assert.deepEqual(result.json().main.rows,control.rows);

  assert.deepEqual(result.json().main.rows, [['01',100],['02',100],['03',0],['04',-5],['05',-10],['06',null]]);
  assert.match(result.json().warnings.join(' '), /缺失/);
  const ctx={dsId:root+'-bottom',model,dialect:DIALECTS.sqlite,driver,sql:[] as string[],warnings:new Set<string>()};
  const bottom=await queryVisual(ctx,{...visual,format:{ranking:{direction:'asc',count:2}}},[]);assert.deepEqual(bottom.main.rows,[['05',-10],['04',-5]]);assert.equal(bottom.main.truncated,true);assert.equal(ctx.sql.length,1);assert.match(ctx.sql[0]!,/ORDER BY/);assert.match(ctx.sql[0]!,/LIMIT 3/);
  for(const dialect of Object.values(DIALECTS)){const order=dialect.orderBy('SUM(delta)','ASC');assert.match(order,/NULLS LAST|IS NULL|CASE WHEN/i);}
  const tied=await queryVisual({...ctx,dsId:root+'-top'}, {...visual,format:{ranking:{direction:'desc',count:1}}},[]);assert.deepEqual(tied.main.rows,[['01',100]]);assert.equal(tied.main.truncated,true);
  const filtered=await query({extra:[{id:'prefix',field:{table:'ranking_points',column:'category'},op:'in',values:['01','02','03','04','05']}]});
  assert.equal(filtered.statusCode,200);assert.deepEqual(rankedRows(filtered.json().main.rows,1).map(r=>r.rank),[1,1,3,4,5]);
  policy([],[{id:'mandatory',field:{table:'ranking_points',column:'category'},op:'in',values:['01','02']}]);
  const restricted=await query();assert.deepEqual(restricted.json().main.rows,[['01',100],['02',100]]);assert.deepEqual(rankedRows(restricted.json().main.rows,1).map(r=>r.rank),[1,1]);policy();
  const calculatedModel:ModelDoc={...model,measures:[{id:'computed',name:'Computed',table:'ranking_points',expr:{t:'op',op:'+',a:{t:'agg',agg:'sum',field:{table:'ranking_points',column:'delta'}},b:{t:'num',v:1}}}]};
  await assert.rejects(queryVisual({...ctx,model:calculatedModel},{...visual,wells:{axis:visual.wells.axis,values:[{id:'computed',kind:'measure',measureId:'computed'}]}},[]),/暂不支持计算/);
  const invalid=await query({mode:'draft',visual:{...visual,wells:{axis:visual.wells.axis,values:[]}},model});assert.equal(invalid.statusCode,400);
  for(const item of Object.values(visual.wells).flat()){policy([item.field!]);assert.equal((await query()).statusCode,404);}
  const denseDb=new DatabaseSync(join(root,'fixture.sqlite'));denseDb.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<110) INSERT INTO ranking_points SELECT printf('dense%03d',i),i FROM n;");denseDb.close();clearQueryCache();
  const dense=await queryVisual({dsId:root,model,dialect:DIALECTS.sqlite,driver,sql:[],warnings:new Set()},visual,[]);assert.equal(dense.main.rows.length,20);assert.equal(dense.main.truncated,true);assert.match(dense.warnings.join(' '),/并列/);
 }finally{await app.close();await driver.close();store.close();acl.close();clearQueryCache();if(old===undefined)delete process.env.CC_EXTERNAL_SQLITE_DIR;else process.env.CC_EXTERNAL_SQLITE_DIR=old;rmSync(root,{recursive:true,force:true});}
});


test('ranking competition positions preserve zero/negatives and omit null/nonfinite without reordering',()=>{
 assert.deepEqual(rankedRows([['a',100],['b',100],['c',0],['d',-1],['e',null]],1).map(x=>[x.rank,x.value]),[[1,100],[1,100],[3,0],[4,-1]]);
 assert.deepEqual(rankedRows([['a',null],['b',Infinity],['c',NaN]],1),[]);
 assert.deepEqual(rankedRows([['a',-5],['b',0],['c',2],['d',2]],1).map(x=>x.rank),[1,2,3,3]);
});

test('ranking real React output escapes labels and offers native pressed-state keyboard buttons',async()=>{
 const {readFileSync}=await import('node:fs'),{transformWithOxc}=await import('vite'),vm=await import('node:vm');
 const runtime=await import('react/jsx-runtime'),{renderToStaticMarkup}=await import('react-dom/server');
 const format=await import('../../web/src/visuals/format.ts'),chart=await import('../../web/src/visuals/chartOption.ts'),ranking=await import('../../web/src/visuals/ranking.ts');
 const {defaultFormat}=await import('../../web/src/visuals/defaults.ts'),{themeOf}=await import('../../web/src/visuals/theme.ts');
 const result=await transformWithOxc(readFileSync(new URL('../../web/src/visuals/RankingCard.tsx',import.meta.url),'utf8'),'RankingCard.tsx',{jsx:{runtime:'automatic'}});
 const code=result.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_all,bindings,name)=>`const {${bindings.replace(/\bas\b/g,':')}} = require(${JSON.stringify(name)});`).replace('export function RankingCard','function RankingCard')+'\nexports.RankingCard=RankingCard;';
 const exports:any={};vm.runInNewContext(code,{exports,require:(name:string)=>name.includes('jsx-runtime')?runtime:name.includes('format')?format:name.includes('chartOption')?chart:ranking});
 const data={main:{fields:[{role:'dim',key:'a',well:'axis',label:'分类',field:{table:'ranking_points',column:'category'}},{role:'measure',label:'变化',format:{decimals:2,unit:'none'}}],rows:[['<bad>',100],['B',100],['Z',null]],truncated:true}};
 let selected:any;const node=exports.RankingCard({data,fmt:defaultFormat('rankingCard'),theme:themeOf(undefined),selected:new Set(['["<bad>"]']),onPoint:(sel:any)=>{selected=sel;}});
 const html=renderToStaticMarkup(node);assert.match(html,/&lt;bad&gt;/);assert.ok(!html.includes('<bad>'));assert.match(html,/100\.00/);assert.match(html,/aria-pressed="true"/);assert.match(html,/边界并列可能截断/);assert.match(html,/缺失值未排位/);
 const buttons=node.props.children[1].props.children[1];assert.equal(buttons[0].type,'button');assert.equal(buttons[0].props.type,'button');buttons[0].props.onClick({ctrlKey:false,metaKey:false});assert.deepEqual(selected.filters[0].values,['<bad>']);
 const author=exports.RankingCard({data,fmt:defaultFormat('rankingCard'),theme:themeOf(undefined),selected:null});assert.equal(author.props.children[1].props.children[1][0].props.disabled,true);
});

test('ranking fits opted-in mobile reading without changing desktop coordinates or data bindings',async()=>{
 const {mobileLayout}=await import('../../web/src/canvas/mobile-layout.ts');
 const page={id:'p',name:'Rank',width:1280,height:800,filters:[],visuals:[visual]};const saved=JSON.stringify(page);
 const layout=mobileLayout(page,343)!;assert.equal(layout.frames.get(visual.id)?.h,360);assert.equal(layout.frames.get(visual.id)?.w,319);assert.equal(layout.ordered[0],visual);assert.equal(JSON.stringify(page),saved);
});

test('ranking SQL identity changes with direction/count but not appearance',async()=>{
 const a={...visual,format:{ranking:{direction:'desc',count:3,fontSize:18,accent:'#123456'}}};
 const key=(v:Visual)=>JSON.stringify(identity.rankingQueryConfig(v));
 assert.notEqual(key(a),key({...a,format:{ranking:{direction:'asc',count:3}}}));
 assert.notEqual(key(a),key({...a,format:{ranking:{direction:'desc',count:2}}}));
 assert.equal(key(a),key({...a,format:{ranking:{direction:'desc',count:3,fontSize:32,accent:'#abcdef'}}}));
 assert.equal(identity.rankingQueryConfig({...a,type:'card'}),undefined);
 const host={mode:'draft',reportId:'r',pageId:'p',model:{tables:[],relationships:[],measures:[]},reportFilters:[],pageFilters:[],extraFor:()=>[],drillOf:()=>null,refreshToken:0};
 let effectKey:unknown;
 const hooks={...react,useContext:()=>host,useState:(value:unknown)=>[value,()=>{}],useMemo:(fn:()=>unknown)=>fn(),useRef:(current:unknown)=>({current}),useEffect:(_effect:unknown,deps:unknown[])=>{effectKey=deps[0];}};
 const fns=await moduleFrom('../../web/src/visuals/host.tsx',{react:hooks,'../../../shared/visuals.ts':sharedVisuals,'./query-identity.ts':identity,'../api.ts':{api:{}}});
 const hookKey=(v:Visual)=>{fns.useVisualData(v);return effectKey;};
 const original=hookKey(a);
 assert.notEqual(original,hookKey({...a,format:{ranking:{direction:'asc',count:2}}}),'actual query hook must schedule when rank options change');
 assert.equal(original,hookKey({...a,format:{ranking:{direction:'desc',count:3,fontSize:32,accent:'#fff'}}}),'appearance alone must not schedule');
});
