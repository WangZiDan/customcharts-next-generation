import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isButtonAction, resolveButtonAction } from '../../shared/button-action.ts';
import { resolvePageFilter } from '../../shared/page-button-filter.ts';
import type { ButtonAction, ModelColumn, ModelDoc, Page, Visual, WellItem } from '../../shared/types.ts';
import { buttonTargetSetup, hasButtonTargets, receiverKey, type Directory, type TargetAction } from '../../web/src/editor/button-target-setup.ts';

const col = (name:string,dataType:ModelColumn['dataType'],hidden = false):ModelColumn => ({name,dataType,hidden,dbType:'synthetic',nullable:false});
const model:ModelDoc = {tables:['orders','customers','other'].map(id => ({id,name:id,kind:'table',schema:'main',x:0,y:0,
  columns:[col('id','number'),col('name','string'),col('day','date'),col('hidden','number',true),col('blob','other')]})),
  measures:[], relationships:[
    {id:'active',fromTable:'orders',fromColumn:'id',fromCard:'many',toTable:'customers',toColumn:'id',toCard:'one',active:true},
    {id:'off',fromTable:'customers',fromColumn:'id',fromCard:'many',toTable:'other',toColumn:'id',toCard:'one',active:false},
  ]};
const field = (table:string,column = 'id') => ({table,column});
const order = field('orders'), customer = field('customers'), other = field('other');
const well = (column:string, more:Partial<WellItem> = {}):WellItem => ({id:column,kind:'column',field:field('orders',column),...more});
const visual = (id:string,type:Visual['type'],wells:Visual['wells']):Visual => ({id,type,wells,x:0,y:0,w:100,h:100,z:1,format:{},filters:[]});
const page = (id:string,visuals:Visual[]):Page => ({id,name:id,visuals,filters:[],width:800,height:600});
const pages = [page('sales', [
  visual('raw','slicer',{axis:[well('id',{grain:'raw'})]}), visual('text','slicer',{axis:[well('name')]}),
  visual('date','slicer',{axis:[well('day')]}), visual('grouped','slicer',{axis:[well('id',{grain:'year'})]}),
  visual('many','slicer',{axis:[well('id'),well('name')]}), visual('measure','slicer',{axis:[well('id',{kind:'measure'})]}),
  visual('unknown','slicer',{axis:[well('removed')]}), visual('detail','table',{columns:[well('id')]}),
  visual('unbound','table',{}), visual('matrix','matrix',{columns:[well('id')]}),
]),page('later',[visual('otherPage','table',{columns:[well('id')]})])];
const empty:Directory = {state:'ready',items:[]};
const ready:Directory = {state:'ready',items:[{value:'target',label:'目标看板'}]};
const assess = (a:TargetAction, directory:Directory = empty) => buttonTargetSetup(a,model,pages,'sales',directory);

test('stored and blank report links remain distinct through loading, denial, failure, empty or success', () => {
  const link = {kind:'reportLink',label:'详情',reportId:'former',color:'#102030'} as const;
  for (const state of ['loading','denied','error'] as const) {
    const result = assess(link,{state});
    assert.equal(result.state,state);
    assert.equal(result.pickers[0]!.value,'former');
    assert.equal(result.pickers[0]!.disabled,true);
    assert.equal(result.pickers[0]!.pending,true);
    assert.equal(result.pickers[0]!.options.length,0);
  }
  assert.equal(assess({...link,reportId:''}).state,'empty');
  assert.equal(assess({...link,reportId:''},ready).state,'missing');
  assert.equal(assess(link).state,'stale');
  const stale = assess(link,ready);
  assert.equal(stale.state,'stale');
  assert.equal(stale.pickers[0]!.value,'former');
  assert.ok(!stale.text.includes('former'));
  const repaired = stale.pickers[0]!.choose('target')!;
  assert.deepEqual(repaired,{...link,reportId:'target'});
  assert.equal(assess(repaired,ready).state,'ready');
  assert.match(assess(repaired,ready).text,/权限/);
  assert.equal(link.reportId,'former');
});

test('parameter configuration offers only raw single number/text columns and same-type published receivers', () => {
  const r = receiverKey('receiver','n'), directory:Directory = {state:'ready',items:[
    {value:r,label:'数字受理页',type:'number'},{value:receiverKey('receiver','s'),label:'文字受理页',type:'string'}]};
  const bound = {kind:'reportParameter',label:'详情',sourceVisualId:'raw',reportId:'receiver',pageId:'n'} as const;
  const setup = assess(bound,directory);
  assert.equal(setup.state,'ready');
  assert.deepEqual(setup.pickers[0]!.options.map(o => o.value),['raw','text']);
  assert.deepEqual(setup.pickers[1]!.options.map(o => o.value),[r]);
  assert.equal(setup.pickers[1]!.detail,'数字受理页');
  for (const patch of [{sourceVisualId:'grouped'},{pageId:'s'},{pageId:'removed'},{reportId:''}]) {
    const stale = assess({...bound,...patch},directory);
    assert.equal(stale.state,'stale'); assert.equal(stale.pickers[1]!.detail,undefined);
  }
  assert.equal(assess({...bound,sourceVisualId:'',reportId:'',pageId:''},directory).state,'missing');
  assert.equal(assess({...bound,reportId:'',pageId:''}).state,'empty');
  assert.equal(assess({...bound,reportId:'',pageId:''},directory).state,'missing');
  assert.deepEqual(setup.pickers[0]!.choose('text'),{...bound,sourceVisualId:'text',reportId:'',pageId:''});
  assert.deepEqual(setup.pickers[1]!.choose(r),bound);
});

test('navigate accepts no parameter, validates every stored mapping and preserves later mappings on a first-slot edit', () => {
  const nav = {kind:'navigate',label:'详情',pageId:'later',carry:[]} as const;
  const action: TargetAction = {...nav,carry:[]};
  assert.equal(assess(action).state,'ready');
  assert.equal(assess({...action,pageId:''}).state,'missing');
  assert.equal(assess({...action,pageId:'deleted'}).state,'stale');
  const first = {source:order,target:customer}, second = {source:field('orders','name'),target:field('customers','name')};
  const carries = {...action,carry:[first,second]};
  assert.equal(assess(carries).state,'ready');
  assert.equal(resolveButtonAction(carries,model,['later'],[]).ok,false,'draft configuration is not execution with an actual value');
  for (const mapping of [first,{...second,target:other},{...second,source:field('gone')}]) {
    assert.equal(assess({...carries,carry:[first,mapping]}).state,'stale');
  }
  const target = assess(carries).pickers.at(-1)!;
  assert.deepEqual(target.choose(JSON.stringify(other)),{...carries,carry:[{...first,target:other},second]});
});

test('same-page filters require a mapping; suggestions and runtime use the same enabled relationship paths', () => {
  const a:TargetAction = {kind:'applyPageFilter',label:'同页',carry:[]};
  const need = assess(a);
  assert.equal(need.state,'missing');
  assert.equal(need.pickers[0]!.placeholder,'选择来源字段');
  assert.ok(!need.pickers[0]!.options.some(o => o.value.includes('hidden') || o.value.includes('blob')));
  const pair = {source:customer,target:order}, bound = {...a,carry:[pair]};
  assert.equal(assess(bound).state,'ready');
  const choices = assess(bound).pickers[1]!.options;
  assert.ok(choices.some(o => o.value === JSON.stringify(order)));
  assert.ok(!choices.some(o => o.value === JSON.stringify(other) || o.type === 'string'));
  const disallowed = {...a,carry:[{source:order,target:other}]};
  assert.equal(assess(disallowed).state,'stale');
  const raw = [{id:'current',field:order,op:'eq' as const,values:[1]}];
  assert.equal(resolvePageFilter(disallowed,model,raw,'button').ok,false);
  assert.equal(resolvePageFilter({...a,carry:[{source:order,target:customer}]},model,raw,'button').ok,true);
  assert.equal(assess({...a,carry:[{source:order,target:field('customers','hidden')}]}).state,'stale');
});

test('Excel requires a bound detail table on this page, not an empty table, matrix or other page', () => {
  const a = {kind:'exportExcel',label:'下载',targetVisualId:''} as const;
  assert.equal(assess(a).state,'missing');
  assert.deepEqual(assess(a).pickers[0]!.options.map(o => o.value),['detail']);
  for (const id of ['unbound','matrix','otherPage','removed']) assert.equal(assess({...a,targetVisualId:id}).state,'stale');
  assert.equal(buttonTargetSetup(a,model,[page('sales',[visual('empty','table',{})])],'sales',empty).state,'empty');
  assert.equal(assess({...a,targetVisualId:'detail'}).state,'ready');
  const unrelated:ButtonAction = {kind:'externalLink',label:'外链',url:''};
  assert.equal(isButtonAction(unrelated),true); assert.equal(hasButtonTargets(unrelated),false);
});
