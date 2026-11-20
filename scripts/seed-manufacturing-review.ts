import { randomBytes } from 'node:crypto';
import { unlinkSync } from 'node:fs';
/** Synthetic acceptance fixture only. Never reads or writes an inherited production data directory. */
import assert from 'node:assert/strict';
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Page, ModelDoc, ReportDoc, Visual, VisualType, WellItem } from '../shared/types.ts';
import { resolveButtonAction } from '../shared/button-action.ts';
import { resolveRowDrillthrough } from '../shared/drillthrough.ts';
import { seedManufacturingDb } from './seed-manufacturing-db.ts';
import { productionDashboard, productionDashboardDoc, productionGapMeasure } from './production-dashboard.ts';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const [fixtureArg, ...extraArgs] = process.argv.slice(2);
assert.ok(extraArgs.length === 0 || (extraArgs.length === 1 && fixtureArg?.startsWith('--')), 'Use --drillthrough, --heatmap, --trend, --buttons, --dialogs, --excel, --library-drag, --mobile-reader, --library-prefs, --visual-lock, --style-templates, --production-design, --bubble, --pdf, --progress, --links, --report-links, --report-parameter, --groups, --page-filter, --waterfall, --ranking, --sankey, --boxplot, --reset-filters, --radar, --fresh-data, or one empty fixture directory; a flag may be followed by one empty output directory');
const drillthrough = fixtureArg === '--drillthrough';
const trend = fixtureArg === '--trend';
const pageFilter = fixtureArg === '--page-filter';
const groups = fixtureArg === '--groups';
const boxplot = fixtureArg === '--boxplot';
const sankey = fixtureArg === '--sankey';
const ranking = fixtureArg === '--ranking';
const waterfall = fixtureArg === '--waterfall';
const radar = fixtureArg === '--radar';
const progress = fixtureArg === '--progress';
const bubble = fixtureArg === '--bubble';
const freshData = fixtureArg === '--fresh-data';
const resetFilters = fixtureArg === '--reset-filters' || freshData;
const reportParameter = fixtureArg === '--report-parameter';
const reportLinks = fixtureArg === '--report-links';
const links = fixtureArg === '--links';
const pdf = fixtureArg === '--pdf';
const styleTemplates = fixtureArg === '--style-templates';
const visualLock = fixtureArg === '--visual-lock';
const libraryPrefs = fixtureArg === '--library-prefs' || styleTemplates;
const mobileReader = fixtureArg === '--mobile-reader';
const libraryDrag = fixtureArg === '--library-drag';
const excel = fixtureArg === '--excel' || libraryDrag || mobileReader || libraryPrefs || visualLock || pdf || links || reportLinks || resetFilters;
const dialogs = fixtureArg === '--dialogs';
const buttons = reportParameter || pageFilter || groups || fixtureArg === '--buttons' || dialogs || excel;
const heatmap = fixtureArg === '--heatmap';
const productionDesign = fixtureArg === '--production-design';
const reviewMode = drillthrough || heatmap || trend || bubble || radar || waterfall || ranking || sankey || boxplot || progress || buttons || productionDesign;
assert.ok(!fixtureArg?.startsWith('--') || reviewMode, 'Unknown synthetic review option');
const outputArg = extraArgs[0];
const explicit = outputArg ? resolve(outputArg) : !reviewMode && fixtureArg ? resolve(fixtureArg) : null;
const fixture = explicit ?? join(root, '.tmp', productionDesign ? 'production-design-review' : boxplot ? 'boxplot-review' : sankey ? 'sankey-review' : reportParameter ? 'report-parameter-review' : pageFilter ? 'page-filter-review' : groups ? 'groups-review' : ranking ? 'ranking-review' : waterfall ? 'waterfall-review' : freshData ? 'fresh-data-review' : radar ? 'radar-review' : resetFilters ? 'reset-filters-review' : reportLinks ? 'report-link-review' : links ? 'link-review' : progress ? 'progress-review' : pdf ? 'pdf-review' : bubble ? 'bubble-review' : styleTemplates ? 'style-templates-review' : visualLock ? 'visual-lock-review' : libraryPrefs ? 'library-prefs-review' : mobileReader ? 'mobile-reader-review' : libraryDrag ? 'library-drag-review' : excel ? 'excel-review' : dialogs ? 'dialog-review' : buttons ? 'button-review' : trend ? 'trend-review' : heatmap ? 'heatmap-review' : drillthrough ? 'drillthrough-review' : 'manufacturing-review');
if (explicit) {
  assert.ok(existsSync(explicit) && lstatSync(explicit).isDirectory() && !lstatSync(explicit).isSymbolicLink(), 'Explicit fixture must be an existing real directory');
  assert.equal(readdirSync(explicit).length, 0, 'Explicit fixture must be empty');
}
// This opt-in run never replaces an earlier fixture or the user's original files.
if (!explicit && reviewMode) assert.ok(!existsSync(fixture), 'Opt-in fixture already exists; preserve it and use the printed start command.');
const data = join(fixture, 'data'), external = join(fixture, 'external');
const signature = 'CustomCharts synthetic manufacturing acceptance fixture v1\n';
for (const path of [join(root,'.tmp'),fixture,data,external]) {
  if (existsSync(path)) assert.ok(lstatSync(path).isDirectory() && !lstatSync(path).isSymbolicLink(), `Unsafe fixture path ${path}`);
}
const marker = join(fixture,'.fixture-owner');
if (existsSync(marker)) {
  assert.ok(!lstatSync(marker).isSymbolicLink());
  assert.equal(readFileSync(marker,'utf8'),signature);
} else {
  assert.ok(!existsSync(fixture) || readdirSync(fixture).length === 0, 'Refusing nonempty unowned fixture');
  mkdirSync(fixture,{recursive:true}); writeFileSync(marker,signature,{flag:'wx'});
}
for (const dir of [data,external]) {
  mkdirSync(dir,{recursive:true});
  for(const name of readdirSync(dir)) assert.ok(!lstatSync(join(dir,name)).isSymbolicLink(), 'Linked fixture file');
}
const database = join(external,'manufacturing-v2.sqlite');
if (!existsSync(database)) seedManufacturingDb(database);
if (boxplot) {
 const { DatabaseSync } = await import('node:sqlite'); const db=new DatabaseSync(database);
 try { db.exec("CREATE TABLE boxplot_cases(category TEXT,sample REAL); INSERT INTO boxplot_cases VALUES('A · 重复值与异常',1),('A · 重复值与异常',1),('A · 重复值与异常',1),('A · 重复值与异常',2),('A · 重复值与异常',2),('A · 重复值与异常',100),('B · 跨零',-10),('B · 跨零',0),('B · 跨零',10),('C · 全等',5),('C · 全等',5),('D · 全空',NULL);"); } finally {db.close();}
}
if (sankey) {
 const { DatabaseSync } = await import('node:sqlite'); const db=new DatabaseSync(database);
 try { db.exec("CREATE TABLE sankey_cases(source TEXT,target TEXT,weight REAL); INSERT INTO sankey_cases VALUES('A','A',10),('A','A',5),('A','B',20),('B','A',30),('B','C',0),('C','C',-4),('D','D',NULL),(NULL,'A',8);"); } finally {db.close();}
}
if (ranking) {
 const { DatabaseSync } = await import('node:sqlite'); const rankDb = new DatabaseSync(database);
 try { rankDb.exec("CREATE TABLE ranking_cases(category TEXT,delta REAL); INSERT INTO ranking_cases VALUES('A · 并列增长',100),('B · 并列增长',100),('C · 持平',0),('D · 下降',-5),('E · 下降',-10),('F · 未知',NULL);"); } finally { rankDb.close(); }
}
if (waterfall) {
 const { DatabaseSync } = await import('node:sqlite'); const edgeDb = new DatabaseSync(database);
 try { edgeDb.exec("CREATE TABLE waterfall_cases(category TEXT,delta REAL); INSERT INTO waterfall_cases VALUES('01 · 期初增长',100),('02 · 大额回落',-150),('03 · 回升',20),('04 · 持平',0),('05 · 转正',80),('06 · 缺失',NULL),('07 · 未知累计',40);"); } finally { edgeDb.close(); }
}
if (radar) {
  const { DatabaseSync } = await import('node:sqlite'); const edgeDb = new DatabaseSync(database);
  try { edgeDb.exec("CREATE TABLE radar_cases(category TEXT,a REAL,b REAL,c REAL); INSERT INTO radar_cases VALUES('正常',10,30,20),('负值',-4,-8,-2),('零值',0,0,0),('缺失',NULL,2,3);"); } finally { edgeDb.close(); }
}

const edition = root.endsWith('customcharts-next-generation') ? 'b' : 'a';
const port = productionDesign ? 8857 : boxplot ? 8855 : sankey ? 8853 : reportParameter ? 8849 : pageFilter ? 8847 : groups ? 8841 : ranking ? 8844 : waterfall ? 8842 : freshData ? 8839 : radar ? 8837 : resetFilters ? 8835 : reportLinks ? 8832 : links ? 8821 : progress ? 8820 : pdf ? 8818 : bubble ? 8817 : styleTemplates ? 8815 : visualLock ? 8813 : libraryPrefs ? 8811 : mobileReader ? 8809 : libraryDrag ? 8807 : excel ? 8806 : dialogs ? 8805 : buttons ? 8804 : trend ? 8803 : heatmap ? 8802 : drillthrough ? 8801 : edition === 'b' ? 8800 : 8799;
process.env.CC_DATA_DIR=data; process.env.CC_EXTERNAL_SQLITE_DIR=external; process.env.CC_PORT=String(port); process.env.CC_HOST='127.0.0.1';
const env = join(fixture,'.env');
assert.ok(!existsSync(env)||!lstatSync(env).isSymbolicLink());
writeFileSync(env,`CC_DATA_DIR="${data}"\nCC_EXTERNAL_SQLITE_DIR="${external}"\nCC_PORT=${port}\nCC_HOST=127.0.0.1\nCC_SESSION_COOKIE_NAME=cc_session_${edition}\n`);
const {SqliteStore}=await import('../server/src/store.ts');
const {AccessStore}=await import('../server/src/access.ts');
const {TextileStore}=await import('../server/src/textile/store.ts');
const {hashPassword}=await import('../server/src/crypto.ts');
const {driverFor,closeAllDrivers,tableKey}=await import('../server/src/db/drivers.ts');
const store=new SqliteStore(join(data,'app.db')), access=new AccessStore(join(data,'access.db')), textile=new TextileStore(join(data,'textile.db'));
const at=new Date().toISOString();
const ds={id:'ds_manufacturing_review',name:'制造企业 · 合成验收数据库',kind:'sqlite' as const,mode:'fields' as const,database:'manufacturing-v2.sqlite',secretEnc:null,createdAt:at,updatedAt:at};
const reportId='r_manufacturing_review';
try {
store.saveDataSource(ds);
const driver=await driverFor(ds), tables=await driver.listTables(), cols=await driver.listColumns(tables), fks=await driver.listForeignKeys();
const labels:Record<string,string>={departments:'事业部',calendar:'日期维度',customers:'客户',products:'产品',sales_orders:'销售订单',sales_order_items:'销售明细',production_orders:'生产订单',production_lots:'生产批次',inventory:'库存快照',procurement_orders:'采购订单',procurement_items:'采购明细',finance_entries:'财务流水',sales_daily:'销售日汇总',production_daily:'生产日汇总'};
const model:ModelDoc={tables:tables.map((t,i)=>({...t,id:t.name,label:labels[t.name]??t.name,x:(i%4)*310,y:Math.floor(i/4)*280,columns:cols[tableKey(t)]??[]})),relationships:fks.map((fk,i)=>({id:`rel_${i}`,fromTable:fk.table,fromColumn:fk.column,fromCard:'many',toTable:fk.refTable,toColumn:fk.refColumn,toCard:'one',active:true})),measures:[]};
const agg=(table:string,column:string,fn:'sum'|'countDistinct'|'count'='sum')=>({t:'agg' as const,agg:fn,field:{table,column}});
model.measures=[
{id:'sales_yuan',name:'销售净额（元）',table:'sales_order_items',expr:{t:'op',op:'/',a:agg('sales_order_items','net_cents'),b:{t:'num',v:100}},format:{prefix:'¥',decimals:0}},
{id:'completion',name:'生产完成率',table:'production_orders',expr:{t:'op',op:'/',a:agg('production_orders','completed_quantity'),b:agg('production_orders','planned_quantity')},format:{percent:true,decimals:1}},
{id:'defect_rate',name:'不良率',table:'production_orders',expr:{t:'op',op:'/',a:agg('production_orders','defect_quantity'),b:agg('production_orders','completed_quantity')},format:{percent:true,decimals:2}},
{id:'finance_yuan',name:'财务流水（元）',table:'finance_entries',expr:{t:'op',op:'/',a:agg('finance_entries','amount_cents'),b:{t:'num',v:100}},format:{prefix:'¥',decimals:0}},
];
let seq=0;
const dim=(table:string,column:string,label?:string):WellItem=>({id:`w${++seq}`,kind:'column',field:{table,column},agg:'none',label});
const val=(table:string,column:string,fn:'sum'|'countDistinct'|'count'='sum',label?:string):WellItem=>({...dim(table,column,label),agg:fn});
const measure=(id:string):WellItem=>({id:`w${++seq}`,kind:'measure',measureId:id});
const visual=(id:string,type:VisualType,title:string,x:number,y:number,w:number,h:number,wells:Record<string,WellItem[]>,extra:Partial<Visual>={}):Visual=>({id,type,x,y,w,h,z:++seq,wells,filters:[],format:{title:{show:true,text:title,fontSize:14},background:'#ffffff',border:{show:true,color:'#e2e8f0'},padding:16},...extra});
const heading=(id:string,title:string)=>visual(`${id}_title`,'text',title,24,16,1232,56,{}, {format:{text:{content:`${title}  |  合成数据 · 非真实经营数据`,fontSize:24,color:'#0f172a'}}});
const slicer=(id:string,table:string)=>visual(`${id}_filter`,'slicer','事业部筛选 · 联动本页图表',24,80,1232,70,{axis:[dim(table,'department_id','事业部编号')]},{format:{title:{show:true,text:'事业部筛选 · 联动本页图表'},slicer:{orientation:'horizontal',style:'list',search:false,selectAll:true}}});
const page=(id:string,name:string,visuals:Visual[])=>({id,name,width:1280,height:960,background:'#f1f5f9',filters:[],visuals:[heading(id,name),...visuals]});
const doc:ReportDoc={theme:{mode:'light',palette:'office'},filters:[],pages:[
page('sales','销售经营总览',[
slicer('sales','sales_orders'),
visual('sales_amount','card','销售净额（元）',24,166,400,112,{values:[measure('sales_yuan')]}),
visual('sales_orders','card','销售订单数',440,166,400,112,{values:[val('sales_orders','id','countDistinct','订单数')]}),
visual('sales_units','card','销售数量',856,166,400,112,{values:[val('sales_order_items','quantity','sum','销售数量')]}),
visual('sales_trend','line','销售趋势 · 月份',24,294,760,280,{axis:[{...dim('sales_orders','order_date','月份'),grain:'month'}],values:[measure('sales_yuan')]}),
visual('sales_region','donut','客户地区销售构成',800,294,456,280,{axis:[dim('customers','region','地区')],values:[measure('sales_yuan')]}),
visual('sales_products','barClustered','产品层级 · 品类 → 产品（可钻取）',24,590,600,340,{axis:[dim('products','category','品类'),dim('products','name','产品')],values:[measure('sales_yuan')]}),
visual('sales_detail','table','销售明细 · 实时查询',640,590,616,340,{columns:[dim('sales_orders','id','订单'),dim('customers','name','客户'),val('sales_order_items','quantity','sum','数量'),measure('sales_yuan')]}),
]),
page('production','生产与质量',[
slicer('production','production_orders'),
visual('planned','card','计划产量',24,166,400,112,{values:[val('production_orders','planned_quantity','sum','计划产量')]}),
visual('completed_rate','card','生产完成率',440,166,400,112,{values:[measure('completion')]}),
visual('defect_rate','card','生产不良率',856,166,400,112,{values:[measure('defect_rate')]}),
visual('production_trend','columnClustered','每月计划与完成量',24,294,760,280,{axis:[{...dim('production_orders','order_date','月份'),grain:'month'}],values:[val('production_orders','planned_quantity','sum','计划'),val('production_orders','completed_quantity','sum','完成')]}),
visual('production_status','donut','生产订单状态',800,294,456,280,{axis:[dim('production_orders','status','状态')],values:[val('production_orders','id','countDistinct','订单数')]}),
visual('production_detail','table','产品生产与品质',24,590,1232,340,{columns:[dim('products','name','产品'),val('production_orders','completed_quantity','sum','完成量'),val('production_orders','defect_quantity','sum','不良量'),measure('completion'),measure('defect_rate')]}),
]),
page('inventory','库存与采购',[
slicer('inventory','inventory'),
visual('stock','card','当前库存数量',24,166,600,112,{values:[val('inventory','on_hand','sum','库存数量')]}),
visual('reorder','card','补货阈值合计',640,166,616,112,{values:[val('inventory','reorder_point','sum','补货阈值')]}),
visual('stock_category','barClustered','品类库存',24,294,600,280,{axis:[dim('products','category','品类')],values:[val('inventory','on_hand','sum','库存')]}),
visual('procurement','columnClustered','采购月度金额（分）',640,294,616,280,{axis:[{...dim('procurement_orders','order_date','月份'),grain:'month'}],values:[val('procurement_orders','total_cents','sum','采购金额（分）')]}),
visual('stock_detail','table','库存清单',24,590,1232,340,{columns:[dim('products','sku','SKU'),dim('products','name','产品'),dim('inventory','department_id','事业部'),val('inventory','on_hand','sum','库存'),val('inventory','reorder_point','sum','补货阈值')]}),
]),
page('finance','财务收支',[
slicer('finance','finance_entries'),
visual('finance_total','card','财务流水合计（元）',24,166,600,112,{values:[measure('finance_yuan')]}),
visual('finance_count','card','流水记录数',640,166,616,112,{values:[val('finance_entries','id','countDistinct','记录数')]}),
visual('finance_trend','line','每月财务流水（元）',24,294,760,280,{axis:[{...dim('finance_entries','entry_date','月份'),grain:'month'}],values:[measure('finance_yuan')]}),
visual('finance_types','donut','流水类型构成',800,294,456,280,{axis:[dim('finance_entries','entry_type','类型')],values:[val('finance_entries','id','countDistinct','记录数')]}),
visual('finance_detail','table','财务明细',24,590,1232,340,{columns:[dim('finance_entries','entry_date','日期'),dim('finance_entries','entry_type','类型'),dim('finance_entries','settled','结算状态'),measure('finance_yuan')]}),
]) ]};
if (heatmap) {
  const sales = doc.pages.find(p => p.id === 'sales')!;
  sales.height = 1350;
  sales.visuals.push(visual('sales_heatmap', 'heatmap', '月份 × 事业部 · 订单数（合成）', 24, 960, 1232, 360,
    { x: [dim('calendar', 'month_label', '月份')], y: [dim('departments', 'name', '事业部')], values: [val('sales_orders', 'id', 'countDistinct', '订单数')] },
    { format: { labels: { show: true, decimals: 0 }, heatmap: { scale: 'blue' } } }));
}
if (trend) {
  const sales = doc.pages.find(p => p.id === 'sales')!;
  sales.height = 1230;
  sales.visuals.push(visual('sales_trend_kpi', 'trendKpi', '月度订单趋势（合成）', 24, 960, 400, 240,
    { axis: [{ ...dim('calendar', 'day_id', '月份'), grain: 'month' }], values: [val('sales_orders', 'id', 'countDistinct', '订单数')] }));
}
// Both tables render real query results. The second retains a stale mapping after
// removal of its source well, exercising the same guard as an edited report.
if (drillthrough) {
  const key = dim('departments', 'id', '事业部编号');
  const source = visual('jump_ok', 'table', '正常跳转 · 点击事业部 1', 24, 90, 600, 300,
    { columns: [key, dim('departments', 'name', '事业部')] },
    { rowLink: { pageId: 'jump_target', carry: [{ itemId: key.id, target: { table: 'sales_orders', column: 'department_id' } }] } });
  const broken = structuredClone(source);
  broken.id = 'jump_missing'; broken.x = 656;
  broken.format.title = { show: true, text: '字段已移除 · 点击任意行应报错' };
  broken.wells.columns = broken.wells.columns!.filter(item => item.id !== key.id);
  doc.pages.push(page('jump_source', '行跳转合成验收', [source, broken]),
    page('jump_target', '行跳转目标', [
      visual('jump_count', 'card', '目标订单数 · 事业部 1 应为 991', 24, 90, 600, 120,
        { values: [val('sales_orders', 'id', 'countDistinct', '订单数')] }),
      visual('jump_departments', 'table', '目标事业部 · 只能出现 1', 24, 230, 600, 300,
        { columns: [dim('sales_orders', 'department_id', '事业部编号'), val('sales_orders', 'id', 'countDistinct', '订单数')] }),
    ]));
}
if (progress) {
  const wells = { values: [val('production_orders', 'completed_quantity', 'sum', '完成数量')], target: [val('production_orders', 'planned_quantity', 'sum', '计划数量')] };
  const zero = visual('progress_zero', 'progressCard', '零目标订单 101', 24, 420, 580, 260, wells);
  zero.filters = [{ id: 'zero', field: { table: 'production_orders', column: 'id' }, op: 'in', values: [101] }];
  doc.pages.push(page('progress_review', '生产目标进度 · 合成验收', [
    visual('progress_department', 'slicer', '事业部编号（4 或 5）', 24, 90, 260, 290, { axis: [dim('production_orders', 'department_id', '事业部编号')] }),
    visual('production_progress', 'progressCard', '完成数量 / 计划数量', 320, 90, 580, 280, wells), zero,
  ]));
}
if (pageFilter) {
  const source=visual('filter_source','slicer','默认部门1 · 合成ID映射来源',24,100,330,240,{axis:[dim('sales_orders','department_id','事业部编号')]}); source.slicer={values:[1]};
  const target:ReportDoc['pages'][number]=page('page_filter_review','按钮同页筛选 · 合成验收',[
    source,
    visual('filter_count','card','订单数 · 固定id≤2000与当前条件',400,100,400,160,{values:[val('sales_orders','id','countDistinct','订单数')]}),
    visual('filter_apply','actionButton','',830,100,400,64,{}, {buttonAction:{kind:'applyPageFilter',label:'按同号客户收窄（合成映射）',carry:[{source:{table:'sales_orders',column:'department_id'},target:{table:'sales_orders',column:'customer_id'}}]}}),
    visual('filter_reset','actionButton','',830,190,400,64,{}, {buttonAction:{kind:'resetPageFilters',label:'恢复本页默认筛选'}}),
    visual('filter_detail','table','订单明细 · 按钮条件与部门共同生效',24,370,1208,400,{columns:[dim('sales_orders','id','订单编号'),dim('sales_orders','department_id','部门编号'),dim('sales_orders','customer_id','客户编号')]}),
  ]);
  target.filters=[{id:'fixed_cap',field:{table:'sales_orders',column:'id'},op:'lte',values:[2000]}];doc.pages.push(target);
}
if (groups) {
  doc.pages.push(page('groups_review', '组件组合 · 合成验收', [
    visual('group_a','card','组合候选 A · 订单数',24,100,360,180,{values:[val('sales_orders','id','countDistinct','订单数')]}),
    visual('group_b','card','组合候选 B · 订单数',440,100,360,180,{values:[val('sales_orders','id','countDistinct','订单数')]}),
    visual('group_control','card','独立对照 · 订单数',856,100,360,180,{values:[val('sales_orders','id','countDistinct','订单数')]}),
  ]));
}
if (boxplot) {
 const box=(id:string,title:string,group:boolean)=>visual(id,'boxplot',title,24,100,900,500,{axis:group?[dim('boxplot_cases','category','组别')]:[],samples:[{...dim('boxplot_cases','sample','原始测量值'),agg:'none',format:{decimals:2,unit:'none'}}]});
 doc.pages.push(page('boxplot_review','箱线图 · 明确合成分布',[box('boxplot_distribution','精确R7 · 重复样本保留 · 仅统计',true),visual('boxplot_selected','card','当前组有效样本数',960,100,280,170,{values:[val('boxplot_cases','sample','count','有效样本数')]})]));
 doc.pages.push(page('boxplot_ungrouped','无分组原始样本',[box('boxplot_all','全部11个有效样本',false)]));
}
if (sankey) {
 doc.pages.push(page('sankey_review','两阶段桑基图 · 明确合成数据',[
 visual('sankey_flow','sankey','正数流量65 · 同名不同阶段',24,100,900,500,{x:[dim('sankey_cases','source','来源')],y:[dim('sankey_cases','target','目标')],values:[val('sankey_cases','weight','sum','流量')]}),
 visual('sankey_selected','card','点选边的实际流量',960,100,280,170,{values:[val('sankey_cases','weight','sum','流量')]})]));
}
if (ranking) {
 const ranked = (id:string,title:string,direction:string,count:number,x:number) => { const v=visual(id,'rankingCard',title,x,100,440,440,{axis:[dim('ranking_cases','category','类别')],values:[val('ranking_cases','delta','sum','变化金额')]}); return {...v,format:{...v.format,ranking:{direction,count}}}; };
 doc.pages.push(page('ranking_review','排名卡 · 明确合成数据',[ranked('ranking_top','TOP 3 · 并列名次1,1,3','desc',3,24),ranked('ranking_bottom','BOTTOM 3 · 负值优先','asc',3,488),visual('ranking_selected','card','点选类别变化值',960,100,280,170,{values:[val('ranking_cases','delta','sum','变化金额')]})]));
 doc.pages.push(page('ranking_edges','排名缺失与并列边界',[ranked('ranking_all','全部有效项 · NULL不排位','asc',20,24),ranked('ranking_tie','TOP 1 · 可能截断同分','desc',1,488)]));
}
if (waterfall) {
 const wf = (id:string,title:string,complete:boolean) => ({...visual(id,'waterfall',title,24,100,900,550,{axis:[dim('waterfall_cases','category','步骤')],values:[val('waterfall_cases','delta','sum','变化金额')]}),filters:complete?[{id:'complete',field:{table:'waterfall_cases',column:'category'},op:'in' as const,values:['01 · 期初增长','02 · 大额回落','03 · 回升','04 · 持平','05 · 转正']}]:[]});
 doc.pages.push(page('waterfall_review','瀑布图 · 明确合成经营变动',[wf('waterfall_complete','正负变化 · 跨零 · 完整总计50',true),visual('waterfall_selected','card','点选变化值',960,100,280,170,{values:[val('waterfall_cases','delta','sum','变化值')]})]));
 doc.pages.push(page('waterfall_missing','瀑布缺失 · 不补零',[wf('waterfall_incomplete','缺失后停止 · 不显示完整总计',false)]));
}
if (radar) {
  doc.pages.push(page('radar_edges','雷达边界 · 明确合成数据', [visual('radar_edge_chart','radar','正常/负值/零值/缺失（不补零）',24,100,1100,600,{axis:[dim('radar_cases','category','类别')],values:['a','b','c'].map(column=>val('radar_cases',column,'sum',column))})]));
  doc.pages.push(page('radar_review', '事业部经营雷达 · 合成数据', [
    visual('sales_radar','radar','事业部多指标 · 每轴独立范围',24,100,900,600,{axis:[dim('departments','name','事业部')],values:[val('sales_orders','id','countDistinct','订单数'),val('sales_order_items','net_cents','sum','金额（分）'),val('sales_order_items','quantity','sum','销量')]}),
    visual('radar_count','card','点选类别后的订单数',960,100,280,170,{values:[val('sales_orders','id','countDistinct','订单数')]}),
  ]));
}
if (bubble) {
  doc.pages.push(page('bubble_review', '经营规模气泡图 · 合成验收', [
    visual('sales_bubble', 'bubble', '订单数 × 金额（分） · 气泡面积为销量', 24, 100, 1232, 600, {
      axis: [dim('departments', 'name', '事业部')],
      x: [val('sales_orders', 'id', 'countDistinct', '订单数')],
      y: [val('sales_order_items', 'net_cents', 'sum', '金额（分）')],
      size: [val('sales_order_items', 'quantity', 'sum', '销量')],
    }),
  ]));
}
if (buttons) {
  const navigation = { kind: 'navigate' as const, pageId: 'button_target', label: '查看部门订单', icon: 'arrow' as const, carry: [{ source: { table: 'departments', column: 'id' }, target: { table: 'sales_orders', column: 'department_id' } }] };
  doc.pages.push(page('button_source', '按钮交互合成验收', [
    visual('button_department', 'slicer', '选择一个事业部编号', 24, 90, 260, 290, { axis: [dim('departments', 'id', '事业部编号')] }),
    visual('button_go', 'actionButton', '', 320, 110, 260, 64, {}, { buttonAction: navigation }),
    visual('button_home', 'actionButton', '', 320, 210, 260, 64, {}, { buttonAction: { ...navigation, pageId: 'sales', label: '返回销售总览', carry: [] } }),
  ]), page('button_target', '部门订单目标页', [
    visual('button_count', 'card', '订单数 · 事业部 1 为 991', 24, 100, 440, 140, { values: [val('sales_orders', 'id', 'countDistinct', '订单数')] }),
    visual('button_back', 'actionButton', '', 24, 280, 260, 64, {}, { buttonAction: { ...navigation, pageId: 'button_source', label: '返回参数选择', carry: [] } }),
  ]));
}
if (resetFilters) {
  for (const pageId of ['button_source','button_target']) doc.pages.find(p=>p.id===pageId)!.visuals.push(visual('reset_'+pageId,'actionButton','',640,205,540,72,{}, {buttonAction:{kind:'resetPageFilters',label:'重置本页临时筛选'}}));
  const target=doc.pages.find(p=>p.id==='button_target')!;
  target.visuals.find(v=>v.id==='button_count')!.format.title.text='订单数 · 按当前条件';
  target.filters=[{id:'fixed_order_limit',field:{table:'sales_orders',column:'id'},op:'lte',values:[2000]}];
  const defaults=visual('reset_default_department','slicer','默认部门1（作者保存）',320,280,280,120,{axis:[dim('sales_orders','department_id','事业部编号')]});defaults.slicer={values:[1]};target.visuals.push(defaults);
}
if (freshData) {
  for(const pageId of ['button_source','button_target']) {
    const p=doc.pages.find(p=>p.id===pageId)!;
    p.visuals.push(visual('fresh_'+pageId,'actionButton','',640,300,540,72,{}, {buttonAction:{kind:'refreshPageData',label:'本页数据回源刷新'}}));
    p.visuals.push(visual('fresh_amount_'+pageId,'card','订单金额（分）· 合成回源验收',960,90,280,110,{values:[{...val('sales_orders','total_cents','sum','金额（分）'),format:{unit:'none',decimals:0}}]}));
  }
}
if (reportParameter) {
 doc.pages.push(page('parameter_source','跨看板客户详情 · 合成验收',[
 visual('customer_key','slicer','选择唯一客户编号',24,100,300,360,{axis:[dim('sales_orders','customer_id','CustomerId')]}),
 visual('parameter_go','actionButton','',360,100,550,72,{}, {buttonAction:{kind:'reportParameter',label:'打开客户详情（授权参数）',reportId:'r_parameter_destination',pageId:'customer_detail',sourceVisualId:'customer_key'}}),
 visual('parameter_source_count','card','当前客户订单',360,205,550,180,{values:[val('sales_orders','id','countDistinct','订单数')]}),
 ]));
 doc.pages.find(p=>p.id==='parameter_source')!.filters=[{id:'source_fixed',field:{table:'sales_orders',column:'id'},op:'lte',values:[2000]}];
}
if (reportLinks) {
  for (const pageId of ['button_source', 'button_target']) doc.pages.find(p => p.id === pageId)!.visuals.push(visual('report_' + pageId, 'actionButton', '', 640, 205, 540, 72, {}, { buttonAction: { kind: 'reportLink', label: '打开其他授权看板', reportId: 'r_synthetic_destination' } }));
}
if (links) {
  for (const pageId of ['button_source', 'button_target']) doc.pages.find(p => p.id === pageId)!.visuals.push(visual('link_' + pageId, 'actionButton', '', 640, 205, 540, 72, {}, { buttonAction: { kind: 'externalLink', label: '查看合成帮助', url: 'https://docs.example.invalid/guide' } }));
}
if (dialogs) {
  for (const [pageId, id, x, y] of [['button_source', 'dialog_source', 640, 110], ['button_target', 'dialog_target', 520, 100], ['sales', 'dialog_sales', 960, 22]] as const) {
    doc.pages.find(p => p.id === pageId)!.visuals.push(visual(id, 'actionButton', '', x, y, 240, 64, {}, { buttonAction: {
      kind: 'dialog', label: '查看数据说明', icon: 'none', title: '合成订单统计口径',
      body: '这是合成测试数据，不是真实客户业务。\n\n订单指标按销售订单编号去重统计，事业部参数只改变当前页面的筛选条件。\n\n关闭弹窗不会重置筛选、页面参数或选中的数据。\n\n<b>仅作为文字显示，不解析 HTML。</b>\nhttps://example.invalid 只是文字，不会打开或请求网址。'
    } }));
  }
}
if (excel) {
  for (const pageId of ['button_source', 'button_target']) {
    const targetId = pageId === 'button_source' ? 'excel_source_table' : 'excel_target_table';
    doc.pages.find(p => p.id === pageId)!.visuals.push(
      visual(targetId, 'table', '合成订单明细 · 当前范围', 24, 430, 1200, 450, { columns: [dim('sales_orders', 'id', '订单编号'), dim('sales_orders', 'department_id', '事业部编号'), dim('sales_orders', 'order_date', '订单日期')] }),
      visual(pageId === 'button_source' ? 'excel_source' : 'excel_target', 'actionButton', '', 640, 110, 260, 64, {}, { buttonAction: { kind: 'exportExcel', targetVisualId: targetId, label: '导出当前订单 Excel', icon: 'none' } })
    );
  }
}
if (pdf) {
  for (const pageId of ['button_source','button_target']) doc.pages.find(p=>p.id===pageId)!.visuals.push(visual(`pdf_${pageId}`,'actionButton','',920,110,320,64,{}, {buttonAction:{kind:'exportPdf',label:'导出授权整份 PDF（已保存筛选）',icon:'none'}}));
}
const credentials=[{username:'manufacturing_admin',password:randomBytes(32).toString('base64url'),displayName:'合成验收管理员',role:'editor' as const},{username:'manufacturing_viewer',password:randomBytes(32).toString('base64url'),displayName:'合成验收查看者',role:'viewer' as const},{username:'manufacturing_department',password:randomBytes(32).toString('base64url'),displayName:'事业部 1 验收查看者',role:'viewer' as const}];
if (libraryPrefs) credentials.push({username:'manufacturing_editor_two',password:randomBytes(32).toString('base64url'),displayName:'合成验收第二编辑员',role:'editor'});
if (pdf) credentials.push({username:'manufacturing_pdf_scoped',password:randomBytes(32).toString('base64url'),displayName:'合成PDF范围验收',role:'viewer'});
const credentialFile=join(fixture,'fixture-credentials.json');
if(existsSync(credentialFile)){assert.ok(lstatSync(credentialFile).isFile()&&!lstatSync(credentialFile).isSymbolicLink(),'Unsafe credential file');unlinkSync(credentialFile);}
writeFileSync(credentialFile,JSON.stringify(Object.fromEntries(credentials.map(c=>[c.username,c.password]))),{flag:'wx',mode:0o600});
const users=credentials.map(({password,...u})=>{const old=store.getUserByName(u.username); if(old){store.updateUser(old.id,{...u,disabled:false,passwordHash:hashPassword(password)});store.deleteUserSessions(old.id);return store.getUser(old.id)!;}return store.createUser({...u,passwordHash:hashPassword(password)});});
const menu={name:'制造企业经营分析 · 合成验收',startPageId:'sales',order:0};
const rev=(store.getReport(reportId)?.rev??0)+1;
store.saveReport({id:reportId,name:menu.name,datasourceId:ds.id,model,doc,rev,updatedAt:at,createdBy:users[0]!.id,navigation:menu,published:{name:menu.name,model:structuredClone(model),doc:structuredClone(doc),menu},publishedRev:rev,publishedAt:at,visibility:'users',viewerIds:[users[1]!.id,users[2]!.id],allowExport:true});
access.saveGroup({id:'g_manufacturing_all',name:'合成验收 · 全部经营数据',userIds:[users[1]!.id],homeReportId:reportId});
access.saveGroup({id:'g_manufacturing_dept',name:'合成验收 · 事业部 1',userIds:[users[2]!.id],homeReportId:reportId});
access.savePolicy({reportId,revision:access.policy(reportId)?.revision??0,enabled:true,grants:[
...(libraryPrefs ? [{id:'grant_editor_two',subject:'user' as const,subjectId:users[3]!.id,actions:['view','design','export'] as ('view'|'design'|'export')[],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[]}] : []),
...(pdf ? [{id:'grant_pdf_scope',subject:'user' as const,subjectId:users[3]!.id,actions:['view','export'] as ('view'|'export')[],pageIds:['button_source'],visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[{id:'pdf_dept',field:{table:'sales_orders',column:'department_id'},op:'eq' as const,values:[1]}]}] : []),
{id:'grant_all',subject:'group',subjectId:'g_manufacturing_all',actions:['view','export'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[]},
{id:'grant_dept',subject:'group',subjectId:'g_manufacturing_dept',actions:['view'],pageIds:pageFilter ? ['sales','page_filter_review'] : groups ? ['sales','groups_review'] : radar ? ['sales','radar_review'] : resetFilters ? ['sales','button_source','button_target'] : progress ? ['sales','progress_review'] : bubble ? ['sales','bubble_review'] : buttons ? ['sales','button_source'] : ['sales'],visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[{id:'department_scope',field:{table:progress ? 'production_orders' : 'sales_orders',column:'department_id'},op:'in',values:[progress ? 4 : 1]}]},
]});
if (productionDesign) {
  const { id, menu } = productionDashboard;
  const doc = productionDashboardDoc();
  const productionModel = { ...model, measures: [...model.measures, productionGapMeasure] };
  const name = menu.name;
  store.saveReport({
    id, name, datasourceId: ds.id, model: productionModel, doc, rev: 1, updatedAt: at,
    createdBy: users[0]!.id, navigation: menu, published: { name, model: productionModel, doc, menu },
    publishedRev: 1, publishedAt: at, visibility: 'users', viewerIds: [users[1]!.id], allowExport: false,
  });
  access.savePolicy({ reportId: id, revision: 0, enabled: true, grants: [{
    id: 'production_design_view', subject: 'user', subjectId: users[1]!.id, actions: ['view'],
    pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [],
  }] });
}
if (reportLinks) {
  const targetDoc: ReportDoc = { theme: doc.theme, filters: [], pages: [page('button_source', '独立目标页', [visual('destination_count', 'card', '独立看板全量订单（不接收来源筛选）', 24, 100, 800, 200, { values: [val('sales_orders','id','countDistinct','订单数')] })])] };
  store.saveReport({id:'r_synthetic_destination',name:'合成独立目标看板',datasourceId:ds.id,model,doc:targetDoc,rev:1,updatedAt:at,createdBy:users[0]!.id,published:{name:'合成独立目标看板',model,doc:targetDoc},publishedRev:1,publishedAt:at,visibility:'users',viewerIds:[users[1]!.id],allowExport:false});
  access.savePolicy({reportId:'r_synthetic_destination',revision:0,enabled:true,grants:[{id:'destination_view',subject:'user',subjectId:users[1]!.id,actions:['view'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[]}]});
}
if(reportParameter){
 const targetPage:Page=page('customer_detail','客户详情受理页',[
 visual('customer_count','card','客户订单 · 固定ID≤2000',24,100,520,180,{values:[val('sales_orders','id','countDistinct','订单数')]}),
 visual('customer_rows','table','客户订单明细',24,310,1200,380,{columns:[dim('sales_orders','id','OrderId'),dim('sales_orders','customer_id','CustomerId'),dim('sales_orders','department_id','DepartmentId')]}),
 ]);
 targetPage.acceptParameter={table:'sales_orders',column:'customer_id'};targetPage.filters=[{id:'fixed',field:{table:'sales_orders',column:'id'},op:'lte',values:[2000]}];
 const targetDoc:ReportDoc={theme:doc.theme,filters:[],pages:[targetPage]};
 store.saveReport({id:'r_parameter_destination',name:'合成客户详情看板',datasourceId:ds.id,model,doc:targetDoc,rev:1,updatedAt:at,createdBy:users[0]!.id,published:{name:'合成客户详情看板',model,doc:targetDoc},publishedRev:1,publishedAt:at,visibility:'users',viewerIds:[users[1]!.id],allowExport:false});
 access.savePolicy({reportId:'r_parameter_destination',revision:0,enabled:true,grants:[{id:'customer_view',subject:'user',subjectId:users[1]!.id,actions:['view'],pageIds:null,visualIds:null,hiddenBlockIds:[],deniedFields:[],filters:[{id:'positive',field:{table:'sales_orders',column:'customer_id'},op:'gt',values:[0]}]}]});
}
for(const u of users) access.setHome(u.id,reportId);
// Real HTTP handlers + real external SQLite driver: no mocked rows or bypassed access policy.
const {default:Fastify}=await import('fastify'); const {default:cookie}=await import('@fastify/cookie');
const {registerRoutes,HttpError}=await import('../server/src/routes.ts');
const app=Fastify(); await app.register(cookie);
app.setErrorHandler((e,_q,r)=>r.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:String(e)}));
registerRoutes(app,{store,accessStore:access,textileStore:textile});
const results:{id:string;rows:number}[]=[];
try {
let fullCount=0;
for(const [i,credential] of credentials.entries()){
 const login=await app.inject({method:'POST',url:'/api/auth/login',payload:credential}); assert.equal(login.statusCode,200,login.body);
 const token=login.cookies.find(c=>c.name==='cc_session')!; assert.ok(token); const cookies={cc_session:token.value};
 const publication=await app.inject({method:'GET',url:`/api/reports/${reportId}/published`,cookies});assert.equal(publication.statusCode,200,publication.body);
 if (i===3 && libraryPrefs) { const design=await app.inject({method:'GET',url:`/api/reports/${reportId}`,cookies}); assert.equal(design.statusCode,200,design.body); }
 const query=async(pageId:string,visualId:string,more:object={})=>{const r=await app.inject({method:'POST',url:'/api/query',cookies,payload:{reportId,mode:'published',pageId,visualId,...more}});assert.equal(r.statusCode,200,`${visualId}: ${r.body}`);return r.json().main.rows as unknown[][];};
 if (pageFilter) {
   const department={id:'default',field:{table:'sales_orders',column:'department_id'},op:'eq' as const,values:[1]};
   const base=await query('page_filter_review','filter_count',{extra:[department]});
   const result=await query('page_filter_review','filter_count',{extra:[department,{id:'nav_button_filter_apply_0',field:{table:'sales_orders',column:'customer_id'},op:'eq',values:[1]}]});
   const control=await driver.query('SELECT COUNT(DISTINCT id) FROM sales_orders WHERE id<=2000 AND department_id=1 AND customer_id=1');
   assert.deepEqual(result,control.rows);assert.equal(base[0]?.[0],670);assert.ok(Number(result[0]?.[0])>0&&Number(result[0]?.[0])<670);console.log(JSON.stringify({samePageFilter:{base,result},scope:i}));
 }
 if (groups) {
   const rows=await query('groups_review','group_a');
   assert.deepEqual(rows,await query('groups_review','group_b'));
   assert.deepEqual(rows,await query('groups_review','group_control'));
   assert.equal(rows[0]?.[0],i===2 ? 991 : 3000);
 }
 if(boxplot && i<2){const rows=await query('boxplot_review','boxplot_distribution');assert.deepEqual(rows[0]?.slice(1),[1,1,1.5,2,2,6,1]);console.log(JSON.stringify({boxplot:rows,scope:i}));}
 if(sankey && i<2) { const rows=await query('sankey_review','sankey_flow'); assert.equal(rows.filter(r=>r[0]!=null && r[1]!=null && typeof r[2]==='number' && r[2]>0).reduce((s,r)=>s+Number(r[2]),0),65); console.log(JSON.stringify({sankey:rows,scope:i})); }
 if (ranking && i < 2) { assert.deepEqual((await query('ranking_review','ranking_top')).map(r=>r[1]),[100,100,0]); assert.deepEqual((await query('ranking_review','ranking_bottom')).map(r=>r[1]),[-10,-5,0]); }
 if(reportParameter && i<2){
 const body={pageId:'parameter_source',visualId:'parameter_go',value:1,extra:[{id:'selected',field:{table:'sales_orders',column:'customer_id'},op:'eq',values:[1]}]};
 const prep=await app.inject({method:'POST',url:`/api/reports/${reportId}/prepare-parameter`,cookies,payload:body});assert.equal(prep.statusCode,200,prep.body);
 const result=await app.inject({method:'POST',url:'/api/query',cookies,payload:{mode:'published',reportId:'r_parameter_destination',pageId:'customer_detail',visualId:'customer_count',navigationContext:prep.json().token}});assert.equal(result.statusCode,200,result.body);
 const control=await driver.query('SELECT COUNT(DISTINCT id) FROM sales_orders WHERE id<=2000 AND customer_id=1');assert.deepEqual(result.json().main.rows,control.rows);console.log(JSON.stringify({parameterCustomer1:control.rows,scope:i}));
 }
 if (waterfall && i < 2) { const rows=await query('waterfall_review','waterfall_complete'); assert.deepEqual(rows.map(r=>r[1]),[100,-150,20,0,80]); console.log(JSON.stringify({waterfall:rows,scope:i})); }
 if (radar) {
   const rows=await query('radar_review','sales_radar');
   const control=await driver.query(`SELECT d.name,COUNT(DISTINCT s.id),SUM(i.net_cents),SUM(i.quantity) FROM sales_orders s JOIN sales_order_items i ON i.order_id=s.id LEFT JOIN departments d ON d.id=s.department_id ${i===2 ? 'WHERE s.department_id=1' : ''} GROUP BY d.name ORDER BY d.name IS NULL,d.name`);
   assert.deepEqual(rows,control.rows);console.log(JSON.stringify({radar:rows,scope:i}));
 }
 if (freshData) {
   const rows=await query('button_target','fresh_amount_button_target',{extra:[{id:'default',field:{table:'sales_orders',column:'department_id'},op:'eq',values:[1]}]});
   const control=await driver.query('SELECT SUM(total_cents) FROM sales_orders WHERE id<=2000 AND department_id=1');assert.deepEqual(rows,control.rows);console.log(JSON.stringify({freshAmount:rows,scope:i}));
 }
 if (resetFilters) {
   const baseline=await query('button_target','button_count',{extra:[{id:'default',field:{table:'sales_orders',column:'department_id'},op:'in',values:[1]}]});
   const sql=await driver.query('SELECT COUNT(DISTINCT id) FROM sales_orders WHERE id<=2000 AND department_id=1');assert.deepEqual(baseline,sql.rows);
   console.log(JSON.stringify({resetBaseline:baseline,scope:i}));
 }
 if (reportLinks) {
   const sourceAction = publication.json().doc.pages.find((p: {id:string}) => p.id === 'button_source').visuals.find((v: {id:string})=>v.id==='report_button_source').buttonAction;
   const destination = await app.inject({method:'GET',url:'/api/reports/r_synthetic_destination/published',cookies});
   if(i===2) { assert.equal(sourceAction,undefined); assert.equal(destination.statusCode,403); }
   else { assert.equal(sourceAction.reportId,'r_synthetic_destination'); assert.equal(destination.statusCode,200); const count=await app.inject({method:'POST',url:'/api/query',cookies,payload:{reportId:'r_synthetic_destination',mode:'published',pageId:'button_source',visualId:'destination_count'}}); assert.deepEqual(count.json().main.rows,[[3000]]); }
 }
 if (pdf && i===3) { assert.equal(publication.json().doc.pages.length,1); assert.ok(publication.json().exportContext); assert.equal((await query('button_source','excel_source_table')).length,991); continue; }
 if (progress) {
   const rows = await query('progress_review', 'production_progress');
   const control = await driver.query(`SELECT SUM(completed_quantity),SUM(planned_quantity) FROM production_orders ${i===2 ? 'WHERE department_id=4' : ''}`);
   assert.deepEqual(rows,control.rows); console.log(JSON.stringify({scope:i,progress:rows}));
   const zero = await query('progress_review','progress_zero'); assert.deepEqual(zero, i===2 ? [[null,null]] : [[0,0]]);
   continue;
 }
 if (bubble) {
   const rows = await query('bubble_review', 'sales_bubble');
   const control = await driver.query(`SELECT d.name,COUNT(DISTINCT s.id),SUM(i.net_cents),SUM(i.quantity) FROM sales_orders s JOIN sales_order_items i ON i.order_id=s.id LEFT JOIN departments d ON d.id=s.department_id ${i===2 ? 'WHERE s.department_id=1' : ''} GROUP BY d.name ORDER BY d.name IS NULL,d.name`);
   assert.deepEqual(rows,control.rows,'Bubble aggregate must match independent SQL and department ACL');
   console.log(JSON.stringify({scope:i,bubble:rows}));
 }
 if (trend) {
   const rows = await query('sales', 'sales_trend_kpi');
   const control = await driver.query(`SELECT strftime('%Y-%m',c.day_id),COUNT(DISTINCT s.id) FROM sales_orders s JOIN calendar c ON c.day_id=s.order_date ${i === 2 ? 'WHERE s.department_id=1' : ''} GROUP BY 1 ORDER BY 1`);
   assert.deepEqual(rows, control.rows, 'Trend must reconcile with independent monthly SQL and department ACL');
   console.log(JSON.stringify({ scope: i, trend: rows }));
 }
 if (heatmap) {
   const cells = await query('sales', 'sales_heatmap');
   const control = await driver.query(`SELECT c.month_label,d.name,COUNT(DISTINCT s.id) FROM sales_orders s JOIN calendar c ON c.day_id=s.order_date LEFT JOIN departments d ON d.id=s.department_id ${i === 2 ? 'WHERE s.department_id=1' : ''} GROUP BY c.month_label,d.name ORDER BY c.month_label,d.name IS NULL,d.name`);
   assert.deepEqual(cells, control.rows, 'Heatmap must reconcile with independent SQL including scoped department');
 }
 const count=await query('sales','sales_orders'); const actual=Number(count[0]![0]);
 if(i===0)fullCount=actual; else if(i===1 || i===3)assert.equal(actual,fullCount);else assert.ok(actual>0&&actual<fullCount,'Department policy must restrict sales');
 if(i===1){
  for(const p of doc.pages) for(const v of p.visuals) if(Object.values(v.wells).some(w=>w.length)){const rows=await query(p.id,v.id);assert.ok(rows.length>0,`${v.id} empty`);results.push({id:v.id,rows:rows.length});}
  if (buttons && !resetFilters) {
    const button = doc.pages.find(p => p.id === 'button_source')!.visuals.find(v => v.id === 'button_go')!;
    const resolved = resolveButtonAction(button.buttonAction, model, doc.pages.map(p => p.id), [{ id: 'selection', field: { table: 'departments', column: 'id' }, op: 'in', values: [1] }]);
    assert.ok(resolved.ok);
    assert.deepEqual(await query('button_target', 'button_count', { extra: resolved.filters }), [[991]]);
    assert.equal(resolveButtonAction(button.buttonAction, model, doc.pages.map(p => p.id), []).ok, false);
  }
  if (drillthrough) {
    const source = doc.pages.find(p => p.id === 'jump_source')!;
    const response = await app.inject({method:'POST',url:'/api/query',cookies,payload:{reportId,mode:'published',pageId:source.id,visualId:'jump_ok'}});
    assert.equal(response.statusCode, 200, response.body);
    const main = response.json().main;
    const keyIndex = main.fields.findIndex((f: {itemId:string}) => f.itemId === source.visuals[1]!.rowLink!.carry[0]!.itemId);
    const row = main.rows.find((r: unknown[]) => r[keyIndex] === 1);
    assert.ok(row, 'Expected deterministic department 1');
    const resolved = resolveRowDrillthrough(source.visuals[1]!, model, main.fields, row);
    assert.ok(resolved.ok);
    assert.deepEqual(await query('jump_target','jump_count',{extra:resolved.filters}), [[991]]);
    assert.deepEqual(await query('jump_target','jump_departments',{extra:resolved.filters}), [[1,991]]);
    assert.equal(resolveRowDrillthrough(source.visuals[2]!, model, main.fields, row).ok, false);
  }
  const filtered=await query('sales','sales_orders',{extra:[{id:'filter',field:{table:progress ? 'production_orders' : 'sales_orders',column:'department_id'},op:'in',values:[progress ? 4 : 1]}]});assert.ok(Number(filtered[0]![0])<fullCount);
  const drilled=await query('sales','sales_products',{drill:1}); assert.ok(drilled.length>0);
  const trend=await query('sales','sales_trend');assert.ok(trend.length<=24,'Date-grain month grouping must not return daily strings');
  const rawSales=await driver.query('SELECT SUM(net_cents) AS total FROM sales_order_items');
  const salesCard=await query('sales','sales_amount'); assert.ok(Math.abs(Number(salesCard[0]![0])-Number(rawSales.rows[0]![0])/100)<0.01,'Calculated currency metric must match source SQL');
  const rawProduction=await driver.query('SELECT SUM(completed_quantity)*1.0/SUM(planned_quantity) AS rate FROM production_orders');
  const completionCard=await query('production','completed_rate');assert.ok(Math.abs(Number(completionCard[0]![0])-Number(rawProduction.rows[0]![0]))<0.000001,'Calculated completion rate must match source SQL');
  const index=await app.inject({method:'GET',url:'/api/publications',cookies});assert.equal(index.statusCode,200);assert.ok(index.json().menus.some((m:{reportId:string})=>m.reportId===reportId));
  assert.equal(access.home(users[i]!),reportId);
 }
 if(i===2){const denied=await app.inject({method:'POST',url:'/api/query',cookies,payload:{reportId,mode:'published',pageId:'finance',visualId:'finance_total'}});assert.ok([403,404].includes(denied.statusCode),denied.body);}
}
const evidence={synthetic:true,reportId,tables:tables.length,relationships:fks.length,pages:doc.pages.length,verifiedVisuals:results,checks:progress ? ['login','published snapshot','external SQLite two-measure aggregate','independent SQL reconciliation','group row restriction','zero and unavailable target'] : ['login','published snapshot','external SQLite queries','calculated metrics','filter','drill','group row restriction','page denial'],verifiedAt:new Date().toISOString()};
const evidenceFile=join(fixture,'verification.json');assert.ok(!existsSync(evidenceFile)||!lstatSync(evidenceFile).isSymbolicLink());writeFileSync(evidenceFile,JSON.stringify(evidence,null,2));
console.log(JSON.stringify(evidence,null,2));
console.log(`Private fixture credentials: ${credentialFile} (do not log or archive)`);
console.log(`Start: node --env-file=${env} server/src/index.ts`);
console.log(`Open: http://127.0.0.1:${port}/view/${productionDesign ? productionDashboard.id : reportId}?page=${productionDesign ? productionDashboard.menu.startPageId : boxplot ? 'boxplot_review' : sankey ? 'sankey_review' : reportParameter ? 'parameter_source' : pageFilter ? 'page_filter_review' : groups ? 'groups_review' : ranking ? 'ranking_review' : waterfall ? 'waterfall_review' : radar ? 'radar_review' : progress ? 'progress_review' : bubble ? 'bubble_review' : buttons ? 'button_source' : drillthrough ? 'jump_source' : 'sales'}`);
}finally{await app.close();}
}finally{await closeAllDrivers();access.close();textile.close();store.close();}
