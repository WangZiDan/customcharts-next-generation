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
import { clearQueryCache } from '../src/engine/run.ts';
import type { ModelDoc, Visual, VisualData, Cell } from '../../shared/types.ts';
import { buildChart } from '../../web/src/visuals/chartOption.ts';
import { defaultFormat } from '../../web/src/visuals/defaults.ts';
import { bubbleDiameter } from '../../web/src/visuals/bubble-size.ts';
import { themeOf } from '../../web/src/visuals/theme.ts';
import * as echarts from 'echarts/core';
import { ScatterChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent } from 'echarts/components';
import { SVGRenderer } from 'echarts/renderers';
const visual: Visual={id:'bubble',type:'bubble',x:0,y:0,w:700,h:400,z:0,filters:[],format:{},wells:{
 axis:[{id:'dept',kind:'column',field:{table:'departments',column:'name'}}],
 x:[{id:'orders',kind:'column',field:{table:'sales_orders',column:'id'},agg:'countDistinct'}],
 y:[{id:'amount',kind:'column',field:{table:'sales_order_items',column:'net_cents'},agg:'sum'}],
 size:[{id:'quantity',kind:'column',field:{table:'sales_order_items',column:'quantity'},agg:'sum'}],
}};
const data=(rows:Cell[][]):VisualData=>({main:{fields:[{key:'a',itemId:'dept',well:'axis',role:'dim',label:'Department',dataType:'string',field:{table:'departments',column:'name'}},...['x','y','size'].map((well,i)=>({key:well,itemId:well,well,role:'measure' as const,label:['Orders','Amount','Quantity'][i]!,dataType:'number' as const,format:{decimals:2}}))],rows,truncated:false},warnings:[],ms:0});
const render=(rows:Cell[][],v=visual)=>buildChart(v,defaultFormat(v.type),data(rows),themeOf(undefined),null,{w:700,h:400});
test('bubble has positive area semantics, bounded diameter, correct raw tooltip and real ECharts rendering; scatter unchanged',()=>{
 assert.equal(bubbleDiameter(25,100),40);assert.equal(bubbleDiameter(100,100),80);
 assert.equal(bubbleDiameter(.0001,100),4);assert.equal(bubbleDiameter(999,100,999,999),120);
 for(const n of [null,NaN,Infinity,0,-1,'3'])assert.equal(bubbleDiameter(n,100),0);
 const rows:Cell[][]=[['A',1,2,25],['B',2,4,100],['zero',3,4,0],['negative',1,2,-5],['null',1,2,null],['badx',null,2,5],['inf',1,Infinity,5],['text','3',2,5]];
 const result=render(rows);const series=result.option.series[0];
 assert.deepEqual(series.data.map((p:any)=>p.value),[[1,2,25],[2,4,100]]);
 assert.equal(series.symbolSize([1,2,25]),40);assert.equal(series.symbolSize([2,4,100]),80);
 assert.match(result.option.tooltip.formatter({value:[1,2,25],name:'<A>',seriesName:'Amount',color:'#ff0000'}),/25\.00/);
 assert.equal(result.option.tooltip.formatter({value:[1,2,25],name:'<A>',seriesName:'Amount',color:'#ff0000'}).includes('<A>'),false);
 assert.equal(series.data[0].sel.filters[0].values[0],'A');
 assert.equal(render([[null,1,2,1]]).option.series[0].data[0].sel.filters[0].op,'isNull');
 assert.equal(render([['bad',1,2,0],['neg',1,2,-1]]).option,null);
 assert.match(render([['bad',1,2,0]]).hint!,/面积必须大于零/);
 const old=render([['negative',1,2,-5]],{...visual,type:'scatter'});assert.equal(old.option.series[0].data.length,1,'legacy scatter abs size remains');
 echarts.use([ScatterChart,GridComponent,TooltipComponent,LegendComponent,SVGRenderer]);
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:700,height:400});try{chart.setOption(result.option);assert.match(chart.renderToSVGString(),/<svg/);}finally{chart.dispose();}
});

test('bubble uses real SQLite aggregation, authenticated save/reopen/publish, required size and per-field ACL',async()=>{
 const root=mkdtempSync(join(tmpdir(),'cc-bubble-'));const old=process.env.CC_EXTERNAL_SQLITE_DIR;process.env.CC_EXTERNAL_SQLITE_DIR=root;
 seedManufacturingDb(join(root,'fixture.sqlite'));
 const db=new DatabaseSync(join(root,'fixture.sqlite'));
 db.exec("CREATE TABLE bubble_points(category TEXT,x REAL,y REAL,size REAL); WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i+1 FROM n WHERE i<5101) INSERT INTO bubble_points SELECT printf('%05d',i),i,i*2,CASE i WHEN 1 THEN -1 WHEN 2 THEN 0 WHEN 3 THEN NULL ELSE i END FROM n;");db.close();
 const driver=await openDriver(parseConnString('sqlite','fixture.sqlite'));
 const store=new SqliteStore(':memory:'),acl=new AccessStore(':memory:'),app=Fastify();
 try{
  const tables=await driver.listTables(),columns=await driver.listColumns(tables),fks=await driver.listForeignKeys();
  const model:ModelDoc={tables:tables.map(t=>({...t,id:t.name,x:0,y:0,columns:columns['main.'+t.name]!})),relationships:fks.map((f,i)=>({id:String(i),fromTable:f.table,fromColumn:f.column,fromCard:'many',toTable:f.refTable,toColumn:f.refColumn,toCard:'one',active:true})),measures:[]};
  const user=store.createUser({username:'synthetic',displayName:'Synthetic',role:'editor',passwordHash:''});store.createSession(sha256('bubble-token'),user.id,new Date(Date.now()+300000).toISOString());
  store.saveDataSource({id:'ds',name:'Synthetic',kind:'sqlite',database:'fixture.sqlite',secretEnc:null,mode:'fields',createdAt:'',updatedAt:''});
  const doc={theme:{mode:'light' as const,palette:'default'},filters:[],pages:[{id:'p',name:'Bubble',width:1000,height:700,filters:[],visuals:[visual]}]};
  store.saveReport({id:'r',name:'Bubble',datasourceId:'ds',model,doc,rev:1,updatedAt:'',createdBy:user.id,published:null,publishedRev:null,publishedAt:null,visibility:'all',viewerIds:[],allowExport:false});
  const policy=(deniedFields:{table:string;column:string}[]=[])=>acl.savePolicy({reportId:'r',revision:acl.policy('r')?.revision??0,enabled:true,grants:[{id:'g',subject:'user',subjectId:user.id,actions:['view','design','publish'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields,filters:[]}]});policy();
  await app.register(cookie);app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:'error'}));registerRoutes(app,{store,accessStore:acl,driverFor:async()=>driver});
  const request=(method:'GET'|'POST'|'PUT',url:string,payload?:any)=>app.inject({method,url,payload,cookies:{cc_session:'bubble-token'}});
  assert.equal((await request('PUT','/api/reports/r',{model,doc})).statusCode,200);assert.deepEqual((await request('GET','/api/reports/r')).json().doc.pages[0].visuals[0],visual);assert.equal((await request('POST','/api/reports/r/publish',{})).statusCode,200);
  store.updateUser(user.id,{role:'viewer'});
  const query=(more:object={})=>request('POST','/api/query',{mode:'published',reportId:'r',pageId:'p',visualId:'bubble',...more});
  const result=await query();assert.equal(result.statusCode,200,result.body);
  const control=await driver.query('SELECT d.name,COUNT(DISTINCT s.id),SUM(i.net_cents),SUM(i.quantity) FROM sales_orders s JOIN sales_order_items i ON i.order_id=s.id LEFT JOIN departments d ON d.id=s.department_id GROUP BY d.name ORDER BY d.name IS NULL,d.name');
  assert.deepEqual(result.json().main.rows,control.rows);
  const scoped=await query({extra:[{id:'dept',field:{table:'sales_orders',column:'department_id'},op:'eq',values:[1]}]});assert.equal(scoped.statusCode,200);assert.equal(scoped.json().main.rows[0][1],991);
  const invalid=await query({mode:'draft',visual:{...visual,wells:{...visual.wells,size:[]}},model});assert.equal(invalid.statusCode,400,invalid.body);
  const dense:Visual={...visual,wells:{axis:[{id:'category',kind:'column',field:{table:'bubble_points',column:'category'}}],...Object.fromEntries(['x','y','size'].map(well=>[well,[{id:well,kind:'column',field:{table:'bubble_points',column:well},agg:'sum'}]]))}};
  const bounded=await query({mode:'draft',visual:dense,model});assert.equal(bounded.statusCode,200,bounded.body);assert.equal(bounded.json().main.rows.length,5000);assert.equal(bounded.json().main.truncated,true);assert.ok(bounded.json().warnings.some((w:string)=>w.includes('3 行')));
  for(const item of Object.values(visual.wells).flat()){policy([item.field!]);const denied=await query();assert.equal(denied.statusCode,404,denied.body);assert.equal(denied.json().main,undefined);}
 }finally{await app.close();store.close();acl.close();await driver.close();clearQueryCache();if(old===undefined)delete process.env.CC_EXTERNAL_SQLITE_DIR;else process.env.CC_EXTERNAL_SQLITE_DIR=old;rmSync(root,{recursive:true,force:true});}
});

test('bubble edge padding contains configured diameter and hover at all axis extremes, adapting to small charts',()=>{
 const fmt=defaultFormat('bubble');fmt.bubble.maxDiameter=92;
 fmt.xAxis.min=0;fmt.xAxis.max=1000;fmt.valAxis.min=0;fmt.valAxis.max=1000;
 const points=data([['lo',0,0,100],['hi',1000,1000,100],['right',1000,0,100],['top',0,1000,100]]);
 const result=buildChart(visual,fmt,points,themeOf(undefined),null,{w:700,h:400});
 const radius=result.option.series[0].symbolSize([0,0,100])*1.15/2+1.5;
 assert.ok(result.option.grid.left>=radius);assert.ok(result.option.grid.right>=radius);
 assert.ok(result.option.grid.top>=radius);assert.ok(result.option.grid.bottom>=radius);
 echarts.use([ScatterChart,GridComponent,TooltipComponent,LegendComponent,SVGRenderer]);
 const chart=echarts.init(null,undefined,{renderer:'svg',ssr:true,width:700,height:400});
 try{
   chart.setOption(result.option);
   for(const point of [[0,0],[1000,1000],[1000,0],[0,1000]]){
     const pixel=chart.convertToPixel({seriesIndex:0},point) as number[];
     assert.ok(pixel[0]!-radius>=0 && pixel[0]!+radius<=700,`horizontal bounds ${pixel}`);
     assert.ok(pixel[1]!-radius>=0 && pixel[1]!+radius<=400,`vertical bounds ${pixel}`);
   }
 }finally{chart.dispose();}
 const small=buildChart(visual,fmt,points,themeOf(undefined),null,{w:150,h:150});
 assert.ok(small.option.series[0].symbolSize([0,0,100])<92);
 assert.ok(small.option.grid.left+small.option.grid.right<150);
 assert.ok(small.option.grid.top+small.option.grid.bottom<150);
 assert.equal(buildChart(visual,fmt,points,themeOf(undefined),null,{w:60,h:60}).option,null);
});
