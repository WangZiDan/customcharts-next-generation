import assert from 'node:assert/strict';
import { test } from 'node:test';
import { scopedDoc } from '../../shared/access.ts';
import type { ButtonAction, ModelDoc, Page, ReportDoc, Visual, WellItem } from '../../shared/types.ts';
import { affectedPageButtons, needsConversionReview, planChartConversion } from '../../web/src/editor/chart-conversion.ts';
import { applyChartTypeChange, chartTypeReviewCurrent, prepareChartTypeChange, useEditor } from '../../web/src/editor/store.ts';

const field: WellItem = {id:'customer_key',kind:'column',field:{table:'orders',column:'customer_id'},grain:'raw',agg:'none'};
const model: ModelDoc = {tables:[],relationships:[],measures:[]};
const visual = (id:string,type:Visual['type'],wells:Visual['wells'] = {}):Visual =>
  ({id,type,wells,x:0,y:0,w:160,h:100,z:1,filters:[],format:{}});
const slicer = () => visual('source','slicer',{axis:[structuredClone(field)]});
const detail = () => visual('detail','table',{columns:[structuredClone(field)]});
const button = (id:string,action:ButtonAction):Visual => ({...visual(id,'actionButton'),buttonAction:action});
const parameter = (id='go', source='source', label='打开客户明细') => button(id,
  {kind:'reportParameter',sourceVisualId:source,reportId:'remote_board',pageId:'remote_page',label});
const excel = (id='download', target='detail', label='下载明细') => button(id,{kind:'exportExcel',targetVisualId:target,label});
const page = (id:string,visuals:Visual[]):Page => ({id,name:id,width:1280,height:720,filters:[],visuals});
const doc = (pages:Page[]):ReportDoc => ({pages,filters:[],theme:{mode:'light',palette:'default'}});
function load(current:Visual, siblings:Visual[], other:Visual[] = []) {
  const saved = doc([page('here',[current,...siblings]),page('other',other)]);
  useEditor.setState({loaded:true,view:'report',reportId:'r',pageId:'here',model,doc:saved,
    selectedId:current.id,selectedIds:[current.id],selectedLinkId:null,past:[],future:[]});
  return saved;
}

test('a lossless slicer conversion lists each local parameter button by its visible caption, without remote metadata', () => {
  const source=slicer(), uses=[parameter(),parameter('go2','source',' ')];
  const pages=[source,...uses,parameter('other','different'),excel('wrong-kind',source.id),
    {...parameter('old-kind'),type:'text' as const}, {...parameter('malformed'),buttonAction:{kind:'reportParameter'} as ButtonAction}];
  const before=structuredClone(pages);
  const plan=planChartConversion(source,'table',pages);
  assert.deepEqual(plan.dropped,[]); assert.equal(plan.clearSort,false); assert.equal(plan.clearTopN,false);
  assert.deepEqual(plan.wells.columns,[field]); assert.ok(needsConversionReview(plan));
  assert.deepEqual(plan.affectedButtons,[{id:'go',kind:'reportParameter',label:'打开客户明细'},{id:'go2',kind:'reportParameter',label:'配置交互按钮'}]);
  assert.deepEqual(pages,before);
  assert.equal(needsConversionReview(planChartConversion(source,'slicer',pages)),false);
  assert.equal(needsConversionReview(planChartConversion(source,'table',[source,excel('wrong-kind',source.id)])),false);
});

test('Excel table dependencies are independent of field loss, do not cross visual kinds, and compose with existing warnings', () => {
  const table=detail(), button=excel(), unrelated=parameter('not-an-export',table.id);
  const lossless=planChartConversion(table,'slicer',[table,button,unrelated]);
  assert.deepEqual(lossless.dropped,[]); assert.deepEqual(lossless.affectedButtons,[{id:'download',label:'下载明细',kind:'exportExcel'}]);
  assert.deepEqual(lossless.wells.axis.map(i=>[i.id,i.field,i.grain]),[[field.id,field.field,field.grain]]);
  assert.ok(needsConversionReview(lossless));
  const combined=planChartConversion(table,'text',[table,button]);
  assert.deepEqual(combined.dropped,[{wellKey:'columns',item:field}]); assert.deepEqual(combined.affectedButtons,lossless.affectedButtons);
  assert.deepEqual(affectedPageButtons({...table,type:'matrix'},'slicer',[button]),[]);
  assert.deepEqual(affectedPageButtons(table,'table',[button]),[]);
});

test('the plan uses only scoped current-page visuals even with repeated visual IDs and hidden same-page buttons', () => {
  const source=slicer(), full=doc([page('here',[source,parameter('visible'),parameter('excluded','source','不可见的标题')]),
    page('other',[slicer(),parameter('other-button','source','别页的标题')])]);
  const allowed=scopedDoc(full,model,{actions:['design'],pageIds:null,visualIds:['source','visible','other-button'],
    hiddenBlockIds:[],deniedFields:[],filters:[],managed:true});
  useEditor.setState({loaded:true,view:'report',reportId:'r',pageId:'here',model,doc:allowed,selectedId:source.id,selectedIds:[source.id],past:[],future:[]});
  const review=prepareChartTypeChange(source.id,'table')!;
  assert.deepEqual(review.plan.affectedButtons,[{id:'visible',label:'打开客户明细',kind:'reportParameter'}]);
  assert(!JSON.stringify(review.plan).match(/不可见|别页的|remote_board|remote_page/));
  const restricted=scopedDoc(full,model,{actions:['design'],pageIds:['here'],visualIds:['source'],hiddenBlockIds:[],deniedFields:[],filters:[],managed:true});
  useEditor.setState({doc:restricted});
  assert.equal(applyChartTypeChange(review),false); assert.equal(useEditor.getState().past.length,0);
  assert.equal(needsConversionReview(prepareChartTypeChange(source.id,'table')!.plan),false);
});

test('a button added, removed, relinked, or renamed while the source is unchanged cancels the stale plan without a write', () => {
  for (const alter of [
    (_:Visual[]) => [] as Visual[],
    (buttons:Visual[]) => [...buttons,parameter('second')],
    (_:Visual[]) => [parameter('go','other')],
    (_:Visual[]) => [parameter('go','source','新标题')],
  ]) {
    const source=slicer(), saved=load(source,[parameter()]), reviewed=prepareChartTypeChange(source.id,'table')!;
    const updated=doc([page('here',[source,...alter(saved.pages[0].visuals.slice(1))]),saved.pages[1]]);
    useEditor.setState({doc:updated});
    const s=useEditor.getState();
    assert.equal(chartTypeReviewCurrent(reviewed,s),false);
    assert.equal(applyChartTypeChange(reviewed),false);
    assert.equal(useEditor.getState().doc,updated);assert.equal(useEditor.getState().past,s.past);
  }
  const source=detail(), saved=load(source,[]), unguarded=prepareChartTypeChange(source.id,'slicer')!;
  assert.equal(needsConversionReview(unguarded.plan),false);
  useEditor.setState({doc:doc([page('here',[source,excel()]),saved.pages[1]])});
  assert.equal(applyChartTypeChange(unguarded),false,'a newly introduced dependency cannot be silently lost');
});

test('unrelated edits do not invalidate the review; one conversion and one undo leave button settings byte-for-byte intact', () => {
  for(const [source, action, target] of [[slicer(),parameter(),'table'],[detail(),excel(),'slicer']] as const) {
    const saved=load(source,[action]),review=prepareChartTypeChange(source.id,target)!;
    const before=doc([page('here',[source,action,visual('unrelated','text')]),saved.pages[1]]);
    useEditor.setState({doc:before});
    assert.ok(chartTypeReviewCurrent(review,useEditor.getState())); assert.ok(applyChartTypeChange(review));
    const s=useEditor.getState();assert.equal(s.past.length,1);
    assert.equal(s.doc.pages[0].visuals[0].type,target); assert.equal(s.doc.pages[0].visuals[1],action);
    assert.equal(s.doc.pages[1],before.pages[1]); s.undo(); assert.equal(useEditor.getState().doc,before);
  }
});
