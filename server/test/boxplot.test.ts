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
import { boxSummary } from '../src/engine/boxplot.ts';
import { DIALECTS } from '../src/db/dialect.ts';
import { clearQueryCache } from '../src/engine/run.ts';
import type { ModelDoc, Visual, VisualData, FilterDef } from '../../shared/types.ts';
import { buildChart, boxplotSelections } from '../../web/src/visuals/chartOption.ts';
import { defaultFormat } from '../../web/src/visuals/defaults.ts';
import { themeOf } from '../../web/src/visuals/theme.ts';
import * as echarts from 'echarts/core';
import { BoxplotChart } from 'echarts/charts';
import { TooltipComponent, GridComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';

const visual:Visual={id:'boxplot',type:'boxplot',x:0,y:0,w:700,h:440,z:0,filters:[],format:{},wells:{axis:[{id:'category',kind:'column',field:{table:'boxplot_points',column:'category'}}],samples:[{id:'sample',kind:'column',field:{table:'boxplot_points',column:'sample'},agg:'none'}]}};
test('boxplot real SQLite changes, save/reopen/publish and scoped field denial',async()=>{
 const root=mkdtempSync(join(tmpdir(),'cc-boxplot-'));const old=process.env.CC_EXTERNAL_SQLITE_DIR;process.env.CC_EXTERNAL_SQLITE_DIR=root;
 seedManufacturingDb(join(root,'fixture.sqlite'));
 const db=new DatabaseSync(join(root,'fixture.sqlite'));
 db.exec("CREATE TABLE boxplot_points(category TEXT,sample REAL); INSERT INTO boxplot_points VALUES('A',1),('A',1),('A',1),('A',2),('A',2),('A',100),('B',-10),('B',0),('B',10),('C',5),('C',5),('D',NULL);");db.close();
 const driver=await openDriver(parseConnString('sqlite','fixture.sqlite'));
 const store=new SqliteStore(':memory:'),acl=new AccessStore(':memory:'),app=Fastify();
 try{
  const tables=await driver.listTables(),columns=await driver.listColumns(tables),fks=await driver.listForeignKeys();
  const model:ModelDoc={tables:tables.map(t=>({...t,id:t.name,x:0,y:0,columns:columns['main.'+t.name]!})),relationships:fks.map((f,i)=>({id:String(i),fromTable:f.table,fromColumn:f.column,fromCard:'many',toTable:f.refTable,toColumn:f.refColumn,toCard:'one',active:true})),measures:[]};
  const user=store.createUser({username:'synthetic',displayName:'Synthetic',role:'editor',passwordHash:''});store.createSession(sha256('boxplot-token'),user.id,new Date(Date.now()+300000).toISOString());
  store.saveDataSource({id:'ds',name:'Synthetic',kind:'sqlite',database:'fixture.sqlite',secretEnc:null,mode:'fields',createdAt:'',updatedAt:''});
  const doc={theme:{mode:'light' as const,palette:'default'},filters:[],pages:[{id:'p',name:'Waterfall',width:1000,height:700,filters:[],visuals:[visual]}]};
  store.saveReport({id:'r',name:'Waterfall',datasourceId:'ds',model,doc,rev:1,updatedAt:'',createdBy:user.id,published:null,publishedRev:null,publishedAt:null,visibility:'all',viewerIds:[],allowExport:false});
  const policy=(deniedFields:{table:string;column:string}[]=[], filters:FilterDef[]=[])=>acl.savePolicy({reportId:'r',revision:acl.policy('r')?.revision??0,enabled:true,grants:[{id:'g',subject:'user',subjectId:user.id,actions:['view','design','publish'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields,filters}]});policy();
  await app.register(cookie);app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:'error'}));registerRoutes(app,{store,accessStore:acl,driverFor:async()=>driver});
  const request=(method:'GET'|'POST'|'PUT',url:string,payload?:any)=>app.inject({method,url,payload,cookies:{cc_session:'boxplot-token'}});
  assert.equal((await request('PUT','/api/reports/r',{model,doc})).statusCode,200);assert.deepEqual((await request('GET','/api/reports/r')).json().doc.pages[0].visuals[0],visual);assert.equal((await request('POST','/api/reports/r/publish',{})).statusCode,200);
  store.updateUser(user.id,{role:'viewer'});
  const query=(more:object={})=>request('POST','/api/query',{mode:'published',reportId:'r',pageId:'p',visualId:'boxplot',...more});
  const result=await query();assert.equal(result.statusCode,200,result.body);
  assert.deepEqual(result.json().main.rows,[['A',1,1,1.5,2,2,6,1],['B',-10,-5,0,5,10,3,0],['C',5,5,5,5,5,2,0],['D',null,null,null,null,null,0,0]]);
  assert.equal(result.json().sql,undefined); assert.equal(result.json().main.fields.length,8);
  store.updateUser(user.id,{role:'editor'});assert.equal((await query()).json().sql,undefined);store.updateUser(user.id,{role:'viewer'});
  const control=await driver.query("SELECT sample,COUNT(sample) FROM boxplot_points WHERE category='A' GROUP BY sample ORDER BY sample");assert.deepEqual(control.rows,[[1,3],[2,2],[100,1]]);
  const filtered=await query({extra:[{id:'group',field:{table:'boxplot_points',column:'category'},op:'in',values:['B']}]});assert.deepEqual(filtered.json().main.rows,[['B',-10,-5,0,5,10,3,0]]);
  policy([],[{id:'mandatory',field:{table:'boxplot_points',column:'sample'},op:'lte',values:[2]}]);
  assert.deepEqual((await query()).json().main.rows,[['A',1,1,1,2,2,5,0],['B',-10,-7.5,-5,-2.5,0,2,0]]);policy();
  const invalid=await query({mode:'draft',visual:{...visual,wells:{...visual.wells,samples:[{...visual.wells.samples![0],agg:'avg'}]}},model});assert.equal(invalid.statusCode,400);
  const plain=await query({mode:'draft',visual:{...visual,wells:{samples:visual.wells.samples}},model});assert.equal(plain.statusCode,200);assert.equal(plain.json().main.rows[0][6],11);
  for(const item of Object.values(visual.wells).flat()){policy([item.field!]);assert.equal((await query()).statusCode,404);}policy();
  const originalQuery=driver.query.bind(driver); clearQueryCache();
  driver.query=async(sql,params)=>{const result=await originalQuery(sql,params); return {...result,rows:result.rows.map(row=>row.map(v=>typeof v==='number'?String(v):v))};};
  const decimal=await query();assert.equal(decimal.statusCode,200);assert.deepEqual(decimal.json().main.rows[0],['A',1,1,1.5,2,2,6,1]);driver.query=originalQuery;clearQueryCache();
  const limitsDb=new DatabaseSync(join(root,'fixture.sqlite'));
  limitsDb.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<10001) INSERT INTO boxplot_points SELECT 'too_many',1 FROM n;");clearQueryCache();assert.equal((await query()).statusCode,400);
  limitsDb.exec("DELETE FROM boxplot_points WHERE category='too_many'; WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<21) INSERT INTO boxplot_points SELECT 'group'||i,1 FROM n;");clearQueryCache();assert.equal((await query()).statusCode,400);limitsDb.exec("DELETE FROM boxplot_points WHERE category LIKE 'group%'");limitsDb.close();clearQueryCache();
  driver.query=async(sql,params)=>{const result=await originalQuery(sql,params);policy([{table:'boxplot_points',column:'sample'}]);return result;};
  assert.equal((await query()).statusCode,409);driver.query=originalQuery;policy();clearQueryCache();
  const denseDb=new DatabaseSync(join(root,'fixture.sqlite'));denseDb.exec("WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<2100) INSERT INTO boxplot_points SELECT 'dense',i FROM n;");denseDb.close();clearQueryCache();
  await assert.rejects(()=>queryVisual({dsId:root,model,dialect:DIALECTS.sqlite,driver,sql:[],warnings:new Set()},visual,[]),/2000/);
 }finally{await app.close();await driver.close();store.close();acl.close();clearQueryCache();if(old===undefined)delete process.env.CC_EXTERNAL_SQLITE_DIR;else process.env.CC_EXTERNAL_SQLITE_DIR=old;rmSync(root,{recursive:true,force:true});}
});



test('exact weighted R7 preserves duplicate samples, finite bounds and no partial distributions',()=>{
 assert.deepEqual(boxSummary([{value:1,count:3},{value:2,count:2},{value:100,count:1}]),[1,1,1.5,2,2,6,1]);
 assert.deepEqual(boxSummary([{value:5,count:10}]),[5,5,5,5,5,10,0]);
 assert.deepEqual(boxSummary([]),[null,null,null,null,null,0,0]);
 assert.throws(()=>boxSummary([{value:1,count:10001}]),/10000/);
 assert.throws(()=>boxSummary([{value:1,count:1.5}]),/频数/);
 assert.throws(()=>boxSummary([{value:-1e308,count:2},{value:1e308,count:2}]),/溢出/);
 const raw=[-7,0,1,1,1,2,2,4,9,100]; const expected=(p:number)=>{const r=(raw.length-1)*p,l=Math.floor(r);return raw[l]!+(raw[Math.ceil(r)]!-raw[l]!)*(r-l);};
 const summary=boxSummary([...new Set(raw)].map(value=>({value,count:raw.filter(v=>v===value).length})));
 assert.deepEqual(summary.slice(1,4),[expected(.25),expected(.5),expected(.75)]);
});
test('boxplot real ECharts SVG and authorized summary-only tooltip/selection',()=>{
 const fields:VisualData['main']['fields']=[{key:'g',itemId:'g',well:'axis',role:'dim',label:'Category',dataType:'string',field:{table:'boxplot_points',column:'category'}},...['Low','Q1','Median','Q3','High','n','Outliers'].map((label,i)=>({key:String(i),itemId:'s',well:'samples',role:'measure' as const,label,dataType:'number' as const,format:{decimals:2,unit:'none' as const}}))];
 const data:VisualData={main:{fields,rows:[['<A>',1,1,1.5,2,2,6,1],['B',-10,-5,0,5,10,3,0],['D',null,null,null,null,null,0,0]],truncated:false},warnings:[],ms:0};
 const choices=boxplotSelections(data);assert.deepEqual(choices.map(c=>[c.label,c.n]),[['<A>',6],['B',3]]);assert.deepEqual(choices[0]!.sel.filters[0]!.values,['<A>']);assert.deepEqual(boxplotSelections({...data,main:{...data.main,fields:[{...fields[0]!,field:undefined},...fields.slice(1)]}}),[]);
 const option=buildChart(visual,defaultFormat('boxplot'),data,themeOf(undefined),null,{w:700,h:440}).option;
 assert.equal(option.series[0].data.length,2);assert.deepEqual(option.series[0].data[0].value,[1,1,1.5,2,2]);assert.deepEqual(option.series[0].data[0].sel.filters[0].values,['<A>']);
 const tip=option.tooltip.formatter({data:option.series[0].data[0]});assert.match(tip,/&lt;A&gt;/);assert.match(tip,/1.50/);assert.doesNotMatch(tip,/100.00/);
 echarts.use([BoxplotChart,TooltipComponent,GridComponent,SVGRenderer]);const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:700,height:440});try{chart.setOption(option);assert.match(chart.renderToSVGString(),/<path/);}finally{chart.dispose();}
 assert.equal(buildChart(visual,defaultFormat('boxplot'),{...data,main:{...data.main,rows:[['D',null,null,null,null,null,0,0]]}},themeOf(undefined),null,{w:700,h:440}).option,null);
});

test('equal-value box has accessible group selection without synthetic range or null group',()=>{
 const fields:VisualData['main']['fields']=[{key:'g',itemId:'g',well:'axis',role:'dim',label:'Group',dataType:'string',field:{table:'boxplot_points',column:'category'}},...Array.from({length:7},(_,i)=>({key:String(i),itemId:'s',well:'samples',role:'measure' as const,label:String(i),dataType:'number' as const}))];
 const data:VisualData={main:{fields,rows:[['C',5,5,5,5,5,2,0],['D',null,null,null,null,null,0,0]],truncated:false},warnings:[],ms:0};
 const choices=boxplotSelections(data);assert.equal(choices.length,1);assert.equal(choices[0]!.label,'C');assert.deepEqual(choices[0]!.sel.filters[0]!.values,['C']);
 const chart=buildChart(visual,defaultFormat('boxplot'),data,themeOf(undefined),null,{w:700,h:440});assert.deepEqual(chart.option.series[0].data[0].value,[5,5,5,5,5]);
});
