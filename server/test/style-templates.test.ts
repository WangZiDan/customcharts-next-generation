import assert from 'node:assert/strict';
import { test } from 'node:test';
import { applyStyleTemplate, createStyleTemplate, parseStyleTemplates, readStyleTemplates, safeStyle, styleTemplateKey, writeStyleTemplates } from '../../web/src/editor/style-templates.ts';
import { addVisual, currentPage, setVisualPositionLock, updateVisual, useEditor } from '../../web/src/editor/store.ts';
import type { Visual, ReportFull } from '../../shared/types.ts';
const source:Visual={id:'secret-report-visual',type:'card',x:10,y:20,w:200,h:100,z:1,positionLocked:true,wells:{values:[{id:'secret-metric',kind:'column',field:{table:'secret-table',column:'secret-column'}}]},filters:[],description:'secret description',format:{title:{text:'secret title',color:'#123456'},card:{fontSize:60,color:'#abcdef'},background:{color:'#ffffff'},text:{content:'secret text'},colors:{series:{'secret-series':'#ff0000'}},flow:{link:'https://secret.example'},unknown:{password:'secret password'}}};
test('named style templates persist only bounded safe appearance leaves, never business configuration',()=>{
  const preset=createStyleTemplate(source,'My appearance','preset-1')!;
  assert.equal(preset.type,'card'); assert.equal(preset.format.card.fontSize,60);
  assert.equal(JSON.stringify(preset).includes('secret'),false);
  assert.deepEqual(Object.keys(preset),['id','name','type','format']);
  assert.deepEqual(safeStyle({title:{text:'leak',color:'url(https://secret)'},padding:Infinity,card:{fontSize:1000},border:{color:'#abc',width:-1}},'card'),{});
  assert.equal(createStyleTemplate({...source,type:'table'},'No table','x'),null);
  assert.equal(createStyleTemplate(source,' ','x'),null);
  assert.equal(createStyleTemplate(source,'x'.repeat(41),'x'),null);
  assert.equal(createStyleTemplate(source,'a\nb','x'),null);
  const chart=createStyleTemplate({...source,type:'line',format:{line:{width:4,smooth:true},catAxis:{titleText:'secret axis',fontSize:16},colors:{series:{secret:'#ff0000'}}}},'Line','line-1')!;
  assert.equal(chart.format.line.width,4);assert.equal(JSON.stringify(chart).includes('secret'),false);
  assert.equal(applyStyleTemplate(source,chart),null);
});
test('applying safe template preserves target bindings/content/geometry/lock and uses undo history',()=>{
  useEditor.getState().load({id:'r',name:'T',datasourceId:'d',model:{tables:[],relationships:[],measures:[]},doc:{pages:[{id:'p',name:'P',width:1280,height:720,filters:[],visuals:[]}],filters:[],theme:{mode:'light',palette:'default'}}} as unknown as ReportFull);
  const id=addVisual('card')!;
  updateVisual(id,v=>{v.format={title:{text:'Target title'},card:{fontSize:20},custom:{keep:true}};v.wells=source.wells;v.description='Target description';});setVisualPositionLock([id],true);
  const before=structuredClone(currentPage(useEditor.getState())!.visuals[0]!);
  const preset=createStyleTemplate(source,'My appearance','p')!;
  updateVisual(id,v=>{v.format=applyStyleTemplate(v,preset)!;});
  const after=currentPage(useEditor.getState())!.visuals[0]!;
  assert.equal(after.format.card.fontSize,60);assert.equal(after.format.title.text,'Target title');assert.deepEqual(after.format.custom,{keep:true});
  assert.deepEqual({...after,format:{}},{...before,format:{}});
  useEditor.getState().undo();assert.deepEqual(currentPage(useEditor.getState())!.visuals[0],before);
  useEditor.getState().redo();assert.equal(currentPage(useEditor.getState())!.visuals[0]!.format.card.fontSize,60);
});
test('template storage isolates accounts, sanitizes stored payloads, bounds20 and reports denial',()=>{
  for(const raw of [null,'{','{}','null','x'.repeat(65537)]) assert.deepEqual(parseStyleTemplates(raw),[]);
  const good=createStyleTemplate(source,'Style','one')!;
  assert.equal(parseStyleTemplates(JSON.stringify([good,good,{...good,id:'bad?',format:{}}])).length,1);
  assert.equal(parseStyleTemplates(JSON.stringify(Array.from({length:30},(_,i)=>({...good,id:`x-${i}`})))).length,20);
  const descriptor=Object.getOwnPropertyDescriptor(globalThis,'localStorage');const data=new Map<string,string>();
  try{
    Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:(k:string)=>data.get(k)??null,setItem:(k:string,v:string)=>data.set(k,v)}});
    assert.equal(writeStyleTemplates('alice',[good]),true);assert.equal(readStyleTemplates('alice').length,1);assert.deepEqual(readStyleTemplates('bob'),[]);
    assert.equal(writeStyleTemplates(undefined,[good]),false);assert.equal(data.size,1);
    assert.notEqual(styleTemplateKey('a:b'),styleTemplateKey('a%3Ab'));
    data.set(styleTemplateKey('alice'),JSON.stringify([{...good,format:{card:{fontSize:44},title:{text:'private'}}}]));
    assert.equal(JSON.stringify(readStyleTemplates('alice')).includes('private'),false);
    Object.defineProperty(globalThis,'localStorage',{configurable:true,get(){throw Error('denied');}});
    assert.deepEqual(readStyleTemplates('alice'),[]);assert.equal(writeStyleTemplates('alice',[good]),false);
  }finally{if(descriptor)Object.defineProperty(globalThis,'localStorage',descriptor);else Reflect.deleteProperty(globalThis,'localStorage');}
});
