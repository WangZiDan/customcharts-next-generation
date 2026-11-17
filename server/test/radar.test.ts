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
import type { ModelDoc, Visual, VisualData, Cell } from '../../shared/types.ts';
import { buildChart } from '../../web/src/visuals/chartOption.ts';
import { defaultFormat } from '../../web/src/visuals/defaults.ts';
import { themeOf } from '../../web/src/visuals/theme.ts';
import * as echarts from 'echarts/core';
import { RadarChart } from 'echarts/charts';
import { RadarComponent, TooltipComponent, LegendComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
const visual:Visual={id:'radar',type:'radar',x:0,y:0,w:700,h:400,z:0,filters:[],format:{},wells:{
 axis:[{id:'dept',kind:'column',field:{table:'departments',column:'name'}}],
 values:[{id:'orders',kind:'column',field:{table:'sales_orders',column:'id'},agg:'countDistinct'}, {id:'amount',kind:'column',field:{table:'sales_order_items',column:'net_cents'},agg:'sum'}, {id:'quantity',kind:'column',field:{table:'sales_order_items',column:'quantity'},agg:'sum'}],
}};
const data=(rows:Cell[][]):VisualData=>({main:{fields:[{key:'a',itemId:'dept',well:'axis',role:'dim',label:'Department',dataType:'string',field:{table:'departments',column:'name'}},...['orders','amount','quantity'].map((key,i)=>({key,itemId:key,well:'values',role:'measure' as const,label:['Orders','Amount','Quantity'][i]!,dataType:'number' as const,format:{decimals:2}}))],rows,truncated:false},warnings:[],ms:0});
const render=(rows:Cell[][])=>buildChart(visual,defaultFormat('radar'),data(rows),themeOf(undefined),null,{w:700,h:400});
test('radar uses real SQLite aggregation, authenticated save/reopen/publish, required size and per-field ACL',async()=>{
 const root=mkdtempSync(join(tmpdir(),'cc-radar-'));const old=process.env.CC_EXTERNAL_SQLITE_DIR;process.env.CC_EXTERNAL_SQLITE_DIR=root;
 seedManufacturingDb(join(root,'fixture.sqlite'));
 const db=new DatabaseSync(join(root,'fixture.sqlite'));
 db.exec("CREATE TABLE radar_points(category TEXT,x REAL,y REAL,size REAL); WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<5101) INSERT INTO radar_points SELECT printf('%05d',i),i,i*2,CASE i WHEN 1 THEN -1 WHEN 2 THEN 0 WHEN 3 THEN NULL ELSE i END FROM n;");db.close();
 const driver=await openDriver(parseConnString('sqlite','fixture.sqlite'));
 const store=new SqliteStore(':memory:'),acl=new AccessStore(':memory:'),app=Fastify();
 try{
  const tables=await driver.listTables(),columns=await driver.listColumns(tables),fks=await driver.listForeignKeys();
  const model:ModelDoc={tables:tables.map(t=>({...t,id:t.name,x:0,y:0,columns:columns['main.'+t.name]!})),relationships:fks.map((f,i)=>({id:String(i),fromTable:f.table,fromColumn:f.column,fromCard:'many',toTable:f.refTable,toColumn:f.refColumn,toCard:'one',active:true})),measures:[]};
  const user=store.createUser({username:'synthetic',displayName:'Synthetic',role:'editor',passwordHash:''});store.createSession(sha256('radar-token'),user.id,new Date(Date.now()+300000).toISOString());
  store.saveDataSource({id:'ds',name:'Synthetic',kind:'sqlite',database:'fixture.sqlite',secretEnc:null,mode:'fields',createdAt:'',updatedAt:''});
  const doc={theme:{mode:'light' as const,palette:'default'},filters:[],pages:[{id:'p',name:'Radar',width:1000,height:700,filters:[],visuals:[visual]}]};
  store.saveReport({id:'r',name:'Radar',datasourceId:'ds',model,doc,rev:1,updatedAt:'',createdBy:user.id,published:null,publishedRev:null,publishedAt:null,visibility:'all',viewerIds:[],allowExport:false});
  const policy=(deniedFields:{table:string;column:string}[]=[])=>acl.savePolicy({reportId:'r',revision:acl.policy('r')?.revision??0,enabled:true,grants:[{id:'g',subject:'user',subjectId:user.id,actions:['view','design','publish'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields,filters:[]}]});policy();
  await app.register(cookie);app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:'error'}));registerRoutes(app,{store,accessStore:acl,driverFor:async()=>driver});
  const request=(method:'GET'|'POST'|'PUT',url:string,payload?:any)=>app.inject({method,url,payload,cookies:{cc_session:'radar-token'}});
  assert.equal((await request('PUT','/api/reports/r',{model,doc})).statusCode,200);assert.deepEqual((await request('GET','/api/reports/r')).json().doc.pages[0].visuals[0],visual);assert.equal((await request('POST','/api/reports/r/publish',{})).statusCode,200);
  store.updateUser(user.id,{role:'viewer'});
  const query=(more:object={})=>request('POST','/api/query',{mode:'published',reportId:'r',pageId:'p',visualId:'radar',...more});
  const result=await query();assert.equal(result.statusCode,200,result.body);
  const control=await driver.query('SELECT d.name,COUNT(DISTINCT s.id),SUM(i.net_cents),SUM(i.quantity) FROM sales_orders s JOIN sales_order_items i ON i.order_id=s.id LEFT JOIN departments d ON d.id=s.department_id GROUP BY d.name ORDER BY d.name IS NULL,d.name');
  assert.deepEqual(result.json().main.rows,control.rows);
  // Adapter-shape simulation around real SQLite SQL, not a PostgreSQL service test.
  const decimalDriver = new Proxy(driver, { get(object, property) { if(property !== 'query') return Reflect.get(object,property); return async (...args: Parameters<typeof driver.query>) => { const value=await driver.query(...args); return {...value,rows:value.rows.map(row=>row.map(cell=>typeof cell==='number'?String(cell):cell))}; }; } });
  const normalized=await queryVisual({dsId:root+'-decimal',model,dialect:DIALECTS.sqlite,driver:decimalDriver,sql:[],warnings:new Set()},visual,[]);
  assert.deepEqual(normalized.main.rows,control.rows,'numeric string aggregates normalize before Radar finite validation');

  const scoped=await query({extra:[{id:'dept',field:{table:'sales_orders',column:'department_id'},op:'eq',values:[1]}]});assert.equal(scoped.statusCode,200);assert.equal(scoped.json().main.rows[0][1],991);
  const invalid=await query({mode:'draft',visual:{...visual,wells:{...visual.wells,values:visual.wells.values!.slice(0,2)}},model});assert.equal(invalid.statusCode,400,invalid.body);
  const dense:Visual={...visual,wells:{axis:[{id:'category',kind:'column',field:{table:'radar_points',column:'category'}}],values:['x','y','size'].map(column=>({id:column,kind:'column',field:{table:'radar_points',column},agg:'sum'}))}};
  const bounded=await query({mode:'draft',visual:dense,model});assert.equal(bounded.statusCode,200,bounded.body);assert.equal(bounded.json().main.rows.length,12);assert.equal(bounded.json().main.truncated,true);assert.ok(bounded.json().warnings.some((w:string)=>w.includes('1 个类别')));
  for(const item of Object.values(visual.wells).flat()){policy([item.field!]);const denied=await query();assert.equal(denied.statusCode,404,denied.body);assert.equal(denied.json().main,undefined);}
 }finally{await app.close();store.close();acl.close();await driver.close();clearQueryCache();if(old===undefined)delete process.env.CC_EXTERNAL_SQLITE_DIR;else process.env.CC_EXTERNAL_SQLITE_DIR=old;rmSync(root,{recursive:true,force:true});}
});


test('radar real renderer preserves negative/zero values, rejects incomplete polygons, bounds axes and escapes formatted tooltip',()=>{
 const rows:Cell[][]=[['<A>',1,200,3],['B',-1,100,0],['missing',2,null,3],['nonfinite',Infinity,2,3]];
 const result=render(rows),items=result.option.series[0].data;
 assert.deepEqual(items.map((item:any)=>item.value),[[1,200,3],[-1,100,0]]);
 assert.equal(result.option.radar.indicator[0].min,-1);assert.equal(result.option.radar.indicator[0].max,1);assert.equal(result.option.radar.indicator[1].max,200);
 const tip=result.option.tooltip.formatter({name:'<A>',data:items[0]});assert.match(tip,/200\.00/);assert.match(tip,/&lt;A&gt;/);assert.ok(!tip.includes('<A>'));
 assert.equal(items[0].sel.filters[0].values[0],'<A>');assert.equal(render([[null,1,2,3]]).option.series[0].data[0].sel.filters[0].op,'isNull');
 assert.equal(render([['bad',1,null,2]]).option,null);assert.match(render([['bad',1,null,2]]).hint!,/缺失值不补零/);
 assert.equal(render([['min',-1e308,1,2],['max',1e308,2,3]]).option,null);
 assert.equal(render([['zero',0,0,0]]).option.radar.indicator[0].max,1);
 const tiny=buildChart(visual,defaultFormat('radar'),data(rows),themeOf(undefined),null,{w:80,h:60});assert.equal(tiny.option,null);
 echarts.use([RadarChart,RadarComponent,TooltipComponent,LegendComponent,SVGRenderer]);
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:700,height:400});try{chart.setOption(result.option);const svg=chart.renderToSVGString();assert.match(svg,/<svg/);assert.match(svg,/<path/);assert.ok(!/NaN|Infinity/.test(svg));}finally{chart.dispose();}
});

test('radar optional category aggregate and 8-axis options remain actual ECharts data',()=>{
 const d=data([[1,2,3]]);d.main.fields=d.main.fields.slice(1);
 const result=buildChart({...visual,wells:{values:visual.wells.values!}},defaultFormat('radar'),d,themeOf(undefined),null,{w:600,h:400});
 assert.equal(result.option.series[0].data[0].name,'汇总');assert.equal(result.option.series[0].data[0].sel,null);assert.deepEqual(result.option.series[0].data[0].value,[1,2,3]);
 const eight=data([['eight',1,2,3,4,5,6,7,8]]);eight.main.fields=[eight.main.fields[0]!,...Array.from({length:8},(_,i)=>({...eight.main.fields[1]!,key:String(i),label:'Long metric name '+i}))];
 const build=buildChart(visual,defaultFormat('radar'),eight,themeOf(undefined),null,{w:700,h:450});assert.equal(build.option.radar.indicator.length,8);assert.equal(build.option.series[0].data[0].value.length,8);
});
