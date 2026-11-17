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
import type { ModelDoc, Visual, VisualData, Cell, FilterDef } from '../../shared/types.ts';
import { buildChart } from '../../web/src/visuals/chartOption.ts';
import { defaultFormat } from '../../web/src/visuals/defaults.ts';
import { themeOf } from '../../web/src/visuals/theme.ts';
import * as echarts from 'echarts/core';
import { CustomChart } from 'echarts/charts';
import { TooltipComponent, GridComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
import { waterfallSteps } from '../../web/src/visuals/waterfall.ts';
const visual:Visual={id:'waterfall',type:'waterfall',x:0,y:0,w:700,h:400,z:0,filters:[],format:{},wells:{axis:[{id:'category',kind:'column',field:{table:'waterfall_points',column:'category'}}],values:[{id:'delta',kind:'column',field:{table:'waterfall_points',column:'delta'},agg:'sum'}]}};
test('waterfall real SQLite changes, save/reopen/publish and scoped field denial',async()=>{
 const root=mkdtempSync(join(tmpdir(),'cc-waterfall-'));const old=process.env.CC_EXTERNAL_SQLITE_DIR;process.env.CC_EXTERNAL_SQLITE_DIR=root;
 seedManufacturingDb(join(root,'fixture.sqlite'));
 const db=new DatabaseSync(join(root,'fixture.sqlite'));
 db.exec("CREATE TABLE waterfall_points(category TEXT,delta REAL); INSERT INTO waterfall_points VALUES('01',100),('02',-150),('03',20),('04',0),('05',80),('06',NULL),('07',40);");db.close();
 const driver=await openDriver(parseConnString('sqlite','fixture.sqlite'));
 const store=new SqliteStore(':memory:'),acl=new AccessStore(':memory:'),app=Fastify();
 try{
  const tables=await driver.listTables(),columns=await driver.listColumns(tables),fks=await driver.listForeignKeys();
  const model:ModelDoc={tables:tables.map(t=>({...t,id:t.name,x:0,y:0,columns:columns['main.'+t.name]!})),relationships:fks.map((f,i)=>({id:String(i),fromTable:f.table,fromColumn:f.column,fromCard:'many',toTable:f.refTable,toColumn:f.refColumn,toCard:'one',active:true})),measures:[]};
  const user=store.createUser({username:'synthetic',displayName:'Synthetic',role:'editor',passwordHash:''});store.createSession(sha256('waterfall-token'),user.id,new Date(Date.now()+300000).toISOString());
  store.saveDataSource({id:'ds',name:'Synthetic',kind:'sqlite',database:'fixture.sqlite',secretEnc:null,mode:'fields',createdAt:'',updatedAt:''});
  const doc={theme:{mode:'light' as const,palette:'default'},filters:[],pages:[{id:'p',name:'Waterfall',width:1000,height:700,filters:[],visuals:[visual]}]};
  store.saveReport({id:'r',name:'Waterfall',datasourceId:'ds',model,doc,rev:1,updatedAt:'',createdBy:user.id,published:null,publishedRev:null,publishedAt:null,visibility:'all',viewerIds:[],allowExport:false});
  const policy=(deniedFields:{table:string;column:string}[]=[], filters:FilterDef[]=[])=>acl.savePolicy({reportId:'r',revision:acl.policy('r')?.revision??0,enabled:true,grants:[{id:'g',subject:'user',subjectId:user.id,actions:['view','design','publish'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields,filters}]});policy();
  await app.register(cookie);app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:'error'}));registerRoutes(app,{store,accessStore:acl,driverFor:async()=>driver});
  const request=(method:'GET'|'POST'|'PUT',url:string,payload?:any)=>app.inject({method,url,payload,cookies:{cc_session:'waterfall-token'}});
  assert.equal((await request('PUT','/api/reports/r',{model,doc})).statusCode,200);assert.deepEqual((await request('GET','/api/reports/r')).json().doc.pages[0].visuals[0],visual);assert.equal((await request('POST','/api/reports/r/publish',{})).statusCode,200);
  store.updateUser(user.id,{role:'viewer'});
  const query=(more:object={})=>request('POST','/api/query',{mode:'published',reportId:'r',pageId:'p',visualId:'waterfall',...more});
  const result=await query();assert.equal(result.statusCode,200,result.body);
  const control=await driver.query('SELECT category,SUM(delta) FROM waterfall_points GROUP BY category ORDER BY category');
  assert.deepEqual(result.json().main.rows,control.rows);

  assert.deepEqual(result.json().main.rows, [['01',100],['02',-150],['03',20],['04',0],['05',80],['06',null],['07',40]]);
  assert.match(result.json().warnings.join(' '), /缺失/);
  const filtered=await query({extra:[{id:'prefix',field:{table:'waterfall_points',column:'category'},op:'in',values:['01','02','03','04','05']}]});
  assert.equal(filtered.statusCode,200);assert.equal(waterfallSteps(filtered.json().main.rows.map((r:Cell[])=>r[1]),false).total,50);
  policy([],[{id:'mandatory',field:{table:'waterfall_points',column:'category'},op:'in',values:['01','02']}]);
  const restricted=await query();assert.deepEqual(restricted.json().main.rows,[['01',100],['02',-150]]);assert.equal(waterfallSteps(restricted.json().main.rows.map((r:Cell[])=>r[1]),false).total,-50);policy();
  const invalid=await query({mode:'draft',visual:{...visual,wells:{axis:visual.wells.axis,values:[]}},model});assert.equal(invalid.statusCode,400);
  for(const item of Object.values(visual.wells).flat()){policy([item.field!]);assert.equal((await query()).statusCode,404);}
  const denseDb=new DatabaseSync(join(root,'fixture.sqlite'));denseDb.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<110) INSERT INTO waterfall_points SELECT printf('dense%03d',i),i FROM n;");denseDb.close();clearQueryCache();
  const dense=await queryVisual({dsId:root,model,dialect:DIALECTS.sqlite,driver,sql:[],warnings:new Set()},visual,[]);assert.equal(dense.main.rows.length,100);assert.equal(dense.main.truncated,true);assert.match(dense.warnings.join(' '),/前100/);
 }finally{await app.close();await driver.close();store.close();acl.close();clearQueryCache();if(old===undefined)delete process.env.CC_EXTERNAL_SQLITE_DIR;else process.env.CC_EXTERNAL_SQLITE_DIR=old;rmSync(root,{recursive:true,force:true});}
});

test('waterfall cumulative geometry crosses zero, preserves zero, rejects missing and overflow',()=>{
 const c=waterfallSteps([100,-150,20,0,80],false);assert.equal(c.complete,true);assert.equal(c.total,50);assert.deepEqual(c.steps.map(s=>[s?.start,s?.end]),[[0,100],[100,-50],[-50,-30],[-30,-30],[-30,50]]);
 const missing=waterfallSteps([3,null,8],false);assert.deepEqual(missing.steps,[{start:0,end:3,delta:3},null,null]);assert.equal(missing.complete,false);
 assert.equal(waterfallSteps([1],true).complete,false);assert.equal(waterfallSteps([1e308,1e308],false).steps[1],null);assert.equal(waterfallSteps([],false).complete,false);
});
test('waterfall renders custom interval SVG, escaped formatted tooltip and category selection; no fake totals',()=>{
 const fields:VisualData['main']['fields']=[{key:'category',itemId:'category',well:'axis',role:'dim',label:'Stage',dataType:'string',field:{table:'waterfall_points',column:'category'}},{key:'delta',itemId:'delta',well:'values',role:'measure',label:'<Change>',dataType:'number',format:{decimals:2,unit:'none'}}];
 const data:VisualData={main:{fields,rows:[['<A>',100],['B',-150],['C',20],['D',0],['E',80]],truncated:false},warnings:[],ms:0};
 const make=(d=data)=>buildChart(visual,defaultFormat('waterfall'),d,themeOf(undefined),null,{w:700,h:400});
 const result=make();const option=result.option;assert.equal(option.series[0].type,'custom');assert.deepEqual(option.series[0].data[1].value,[1,100,-50,-150]);assert.equal(option.series[0].data.length,6);assert.equal(option.series[0].data[5].sel,undefined);
 const rect=option.series[0].renderItem({}, {value:(i:number)=>[1,100,-50][i],coord:(v:number[])=>[v[0]!*100,200-v[1]!],size:()=>[100,0],visual:(key:string)=>key==='color'?'blue':1});assert.deepEqual(rect.shape,{x:70,y:100,width:60,height:150});
 const tooltip=option.tooltip.formatter({name:'<A>',data:option.series[0].data[0]});assert.ok(tooltip.includes('&lt;A&gt;'));assert.ok(tooltip.includes('100.00'));
 assert.deepEqual(option.series[0].data[0].sel.filters[0].values,['<A>']);
 const truncated=make({...data,main:{...data.main,truncated:true}});assert.equal(truncated.option.series[0].data.length,5);
 const missing=make({...data,main:{...data.main,rows:[['a',1],['b',null],['c',9]]}});assert.equal(missing.option.series[0].data.length,1);
 echarts.use([CustomChart,GridComponent,TooltipComponent,SVGRenderer]);const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:700,height:400});try{chart.setOption({...option,animation:false});const svg=chart.renderToSVGString();assert.ok(svg.includes('<path'));assert.ok(!svg.includes('NaN'));}finally{chart.dispose();}
});
