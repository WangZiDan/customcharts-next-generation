import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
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
import type { ModelDoc, Visual, VisualData, FilterDef } from '../../shared/types.ts';
import { buildChart } from '../../web/src/visuals/chartOption.ts';
import { defaultFormat } from '../../web/src/visuals/defaults.ts';
import { themeOf } from '../../web/src/visuals/theme.ts';
import * as echarts from 'echarts/core';
import { SankeyChart } from 'echarts/charts';
import { TooltipComponent, GridComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';

const visual:Visual={id:'sankey',type:'sankey',x:0,y:0,w:760,h:440,z:0,filters:[],format:{},wells:{x:[{id:'source',kind:'column',field:{table:'sankey_points',column:'source'}}],y:[{id:'target',kind:'column',field:{table:'sankey_points',column:'target'}}],values:[{id:'weight',kind:'column',field:{table:'sankey_points',column:'weight'},agg:'sum'}]}};
test('sankey real SQLite changes, save/reopen/publish and scoped field denial',async()=>{
 const root=mkdtempSync(join(tmpdir(),'cc-sankey-'));const old=process.env.CC_EXTERNAL_SQLITE_DIR;process.env.CC_EXTERNAL_SQLITE_DIR=root;
 seedManufacturingDb(join(root,'fixture.sqlite'));
 const db=new DatabaseSync(join(root,'fixture.sqlite'));
 db.exec("CREATE TABLE sankey_points(source TEXT,target TEXT,weight REAL); INSERT INTO sankey_points VALUES('A','A',10),('A','A',5),('A','B',20),('B','A',30),('B','C',0),('C','C',-4),('D','D',NULL),(NULL,'A',8);");db.close();
 const driver=await openDriver(parseConnString('sqlite','fixture.sqlite'));
 const store=new SqliteStore(':memory:'),acl=new AccessStore(':memory:'),app=Fastify();
 try{
  const tables=await driver.listTables(),columns=await driver.listColumns(tables),fks=await driver.listForeignKeys();
  const model:ModelDoc={tables:tables.map(t=>({...t,id:t.name,x:0,y:0,columns:columns['main.'+t.name]!})),relationships:fks.map((f,i)=>({id:String(i),fromTable:f.table,fromColumn:f.column,fromCard:'many',toTable:f.refTable,toColumn:f.refColumn,toCard:'one',active:true})),measures:[]};
  const user=store.createUser({username:'synthetic',displayName:'Synthetic',role:'editor',passwordHash:''});store.createSession(sha256('sankey-token'),user.id,new Date(Date.now()+300000).toISOString());
  store.saveDataSource({id:'ds',name:'Synthetic',kind:'sqlite',database:'fixture.sqlite',secretEnc:null,mode:'fields',createdAt:'',updatedAt:''});
  const doc={theme:{mode:'light' as const,palette:'default'},filters:[],pages:[{id:'p',name:'Waterfall',width:1000,height:700,filters:[],visuals:[visual]}]};
  store.saveReport({id:'r',name:'Waterfall',datasourceId:'ds',model,doc,rev:1,updatedAt:'',createdBy:user.id,published:null,publishedRev:null,publishedAt:null,visibility:'all',viewerIds:[],allowExport:false});
  const policy=(deniedFields:{table:string;column:string}[]=[], filters:FilterDef[]=[])=>acl.savePolicy({reportId:'r',revision:acl.policy('r')?.revision??0,enabled:true,grants:[{id:'g',subject:'user',subjectId:user.id,actions:['view','design','publish'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields,filters}]});policy();
  await app.register(cookie);app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:'error'}));registerRoutes(app,{store,accessStore:acl,driverFor:async()=>driver});
  const request=(method:'GET'|'POST'|'PUT',url:string,payload?:any)=>app.inject({method,url,payload,cookies:{cc_session:'sankey-token'}});
  assert.equal((await request('PUT','/api/reports/r',{model,doc})).statusCode,200);assert.deepEqual((await request('GET','/api/reports/r')).json().doc.pages[0].visuals[0],visual);assert.equal((await request('POST','/api/reports/r/publish',{})).statusCode,200);
  store.updateUser(user.id,{role:'viewer'});
  const query=(more:object={})=>request('POST','/api/query',{mode:'published',reportId:'r',pageId:'p',visualId:'sankey',...more});
  const result=await query();assert.equal(result.statusCode,200,result.body);
  const control=await driver.query('SELECT source,target,SUM(weight) FROM sankey_points GROUP BY source,target ORDER BY source NULLS LAST,target NULLS LAST');
  assert.deepEqual(result.json().main.rows,control.rows);
  const render=buildChart(visual,defaultFormat('sankey'),result.json(),themeOf(undefined),null,{w:760,h:440});
  assert.equal(render.option.series[0].links.length,3); assert.equal(render.option.series[0].links.reduce((s:number,l:any)=>s+l.value,0),65);
  const filtered=await query({extra:[{id:'s',field:{table:'sankey_points',column:'source'},op:'in',values:['A']},{id:'t',field:{table:'sankey_points',column:'target'},op:'in',values:['B']}]});
  assert.deepEqual(filtered.json().main.rows,[['A','B',20]]);
  policy([],[{id:'mandatory',field:{table:'sankey_points',column:'source'},op:'in',values:['B']}]);
  assert.deepEqual((await query()).json().main.rows,[['B','A',30],['B','C',0]]);policy();
  const invalid=await query({mode:'draft',visual:{...visual,wells:{x:visual.wells.x,values:[]}},model}); assert.equal(invalid.statusCode,400);
  for(const item of Object.values(visual.wells).flat()){policy([item.field!]);assert.equal((await query()).statusCode,404);}policy();
  const denseDb=new DatabaseSync(join(root,'fixture.sqlite'));denseDb.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<110) INSERT INTO sankey_points SELECT printf('dense%03d',i),'X',i FROM n;");denseDb.close();clearQueryCache();
  const dense=await queryVisual({dsId:root,model,dialect:DIALECTS.sqlite,driver,sql:[],warnings:new Set()},visual,[]);assert.equal(dense.main.rows.length,100);assert.equal(dense.main.truncated,true);assert.match(dense.warnings.join(' '),/前100/);
 }finally{await app.close();await driver.close();store.close();acl.close();clearQueryCache();if(old===undefined)delete process.env.CC_EXTERNAL_SQLITE_DIR;else process.env.CC_EXTERNAL_SQLITE_DIR=old;rmSync(root,{recursive:true,force:true});}
});


test('sankey stage/type IDs, two-field edge selection, escaped formatting and actual SVG',()=>{
 const fields:VisualData['main']['fields']=[{key:'s',itemId:'s',well:'x',role:'dim',label:'Source',dataType:'string',field:{table:'sankey_points',column:'source'}},{key:'t',itemId:'t',well:'y',role:'dim',label:'Target',dataType:'string',field:{table:'sankey_points',column:'target'}},{key:'v',itemId:'v',well:'values',role:'measure',label:'<Weight>',dataType:'number',format:{decimals:2,unit:'none'}}];
 const data:VisualData={main:{fields,rows:[['<A>','<A>',15],['1',1,20],[null,'X',2],['X','Y',0],['Z','Z',-1],['N','N',null]],truncated:false},warnings:[],ms:0};
 const make=(d=data)=>buildChart(visual,defaultFormat('sankey'),d,themeOf(undefined),null,{w:760,h:440});
 const option=make().option;const series=option.series[0];assert.equal(series.links.length,2);assert.equal(series.data.length,4);
 assert.notEqual(series.links[0].source,series.links[0].target);assert.equal(series.links[0].sel.filters.length,2);assert.deepEqual(series.links[1].sel.filters.map((f:FilterDef)=>f.values),[['1'],[1]]);
 const tip=option.tooltip.formatter({dataType:'edge',data:series.links[0]});assert.match(tip,/&lt;A&gt;/);assert.match(tip,/15.00/);assert.doesNotMatch(tip,/<A>/);
 echarts.use([SankeyChart,TooltipComponent,GridComponent,SVGRenderer]);const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:760,height:440});try{chart.setOption(option);assert.match(chart.renderToSVGString(),/<path/);}finally{chart.dispose();}
 assert.equal(make({...data,main:{...data.main,rows:[['A','B',null],['A','C',-2]]}}).option,null);
 assert.equal(make({...data,main:{...data.main,rows:[['A','B',1e308],['C','D',1e308]]}}).option,null);
 assert.equal(make({...data,main:{...data.main,rows:Array.from({length:30},(_,i)=>[String(i),String(i),1])}}).option,null);
});
