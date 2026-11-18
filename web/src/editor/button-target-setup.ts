// Authoring guidance only. This does not run a button, simulate a reader's filters, or grant access.
import { parameterColumn } from '../../../shared/report-parameter.ts';
import { reachableFilterTables } from '../../../shared/page-button-filter.ts';
import type { ButtonAction, FieldRef, ModelDoc, Page } from '../../../shared/types.ts';

export type TargetAction = Extract<ButtonAction, {kind:'reportLink'|'reportParameter'|'navigate'|'applyPageFilter'|'exportExcel'}>;
export function hasButtonTargets(action: ButtonAction): action is TargetAction {
  return action.kind === 'reportLink' || action.kind === 'reportParameter' || action.kind === 'navigate'
    || action.kind === 'applyPageFilter' || action.kind === 'exportExcel';
}

export interface Pick {value: string; label: string; type?: string}
export type Directory = {state:'ready'; items:Pick[]} | {state:'loading'|'error'|'denied'};
export const receiverKey = (reportId:string, pageId:string) => JSON.stringify([reportId,pageId]);
const fieldKey = (ref: FieldRef) => JSON.stringify({table:ref.table,column:ref.column});
interface Picker {
  label:string; name:string; value:string; options:Pick[]; placeholder:string;
  empty?:string; disabled?:boolean; pending?:boolean; detail?:string; placeholderDisabled?:boolean;
  choose:(value:string) => TargetAction | undefined;
}
export type BindingState = 'ready'|'missing'|'stale'|'loading'|'error'|'denied'|'empty';
interface Setup {state: BindingState; text:string; pickers:Picker[]}
export function buttonTargetSetup(action: TargetAction, model:ModelDoc, pages:Page[], pageId:string, directory:Directory): Setup {
  const pickers: Picker[] = [];
  const result = (state:BindingState, text:string): Setup => ({state,text,pickers});
  const page = pages.find(p => p.id === pageId);
  const items = directory.state === 'ready' ? directory.items : [];
  const unverified = directory.state !== 'ready';
  const remoteState = () => {
    if (directory.state === 'loading') return result('loading','正在读取目标列表，不会改动原配置。');
    if (directory.state === 'denied') return result('denied','当前账号不能读取目标列表。请核对账号权限后重试。');
    if (directory.state === 'error') return result('error','目标列表读取失败。原配置保留，可重新读取。');
  };

  if (action.kind === 'reportLink') {
    pickers.push({label:'目标已发布看板',name:'目标已发布看板',value:action.reportId,options:items,
      placeholder:'选择当前可访问的已发布看板',disabled:unverified,pending:unverified,
      choose:reportId => ({...action,reportId})});
    return remoteState() ?? (items.some(o => o.value === action.reportId)
      ? result('ready','已选目标看板；读者打开时仍会核对权限。')
      : action.reportId ? result('stale','原目标不在当前可选列表中。请重新选择，或核对发布状态和访问权限。')
      : items.length ? result('missing','请选择要打开的已发布看板。')
      : result('empty','当前没有其他可选看板。请先发布目标看板并确认可访问。'));
  }

  if (action.kind === 'reportParameter') {
    const sources = (page?.visuals ?? []).flatMap(v => {
      const axis = v.wells.axis, item = axis?.[0];
      if (v.type !== 'slicer' || axis?.length !== 1 || item?.kind !== 'column' || !item.field || (item.grain && item.grain !== 'raw')) return [];
      const type = parameterColumn(model,item.field)?.dataType;
      return type === 'number' || type === 'string' ? [{value:v.id,label:v.format?.title?.text || v.id,type}] : [];
    });
    const source = sources.find(o => o.value === action.sourceVisualId);
    const options = source ? items.filter(o => o.type === source.type) : [];
    const value = receiverKey(action.reportId,action.pageId), receiver = options.find(o => o.value === value);
    pickers.push({label:'源切片器',name:'跨看板参数来源',value:action.sourceVisualId,options:sources,
      placeholder:'选择当前页单字段切片器',choose:sourceVisualId => ({...action,sourceVisualId,reportId:'',pageId:''})});
    pickers.push({label:'已发布受理页',name:'跨看板参数目标',value,options,empty:receiverKey('',''),
      placeholder:'选择同数据源、已授权受理页',disabled:unverified || !source,pending:unverified || !source,detail:receiver?.label,
      choose:key => {const [reportId,pageId] = JSON.parse(key) as [string,string]; return {...action,reportId,pageId};}});
    return remoteState() ?? (!source
      ? action.sourceVisualId ? result('stale','原来源切片器已不可用。请改选本页未分组的数值或文字字段切片器。')
        : sources.length ? result('missing','先选择本页的来源切片器，再选择接收同类型字段的受理页。')
        : result('empty','本页没有可用来源。请先添加绑定一个未分组数值或文字字段的切片器。')
      : receiver ? result('ready','来源与受理字段类型一致；阅读时仍须有唯一值，并通过双方权限检查。')
      : action.reportId || action.pageId ? result('stale','原受理页不在当前可选列表中。请核对字段类型、发布状态及权限，或改选受理页。')
      : options.length ? result('missing','来源已选，请选择接收该类型字段的受理页。')
      : result('empty','没有匹配的受理页。请确认来源已发布，目标使用同一数据源，并已声明、发布同类型的受理字段。'));
  }

  if (action.kind === 'exportExcel') {
    const tables = (page?.visuals ?? []).filter(v => v.type === 'table');
    const options = tables.filter(v => v.wells.columns?.length).map(v => ({value:v.id,label:v.format?.title?.text || v.id}));
    pickers.push({label:'目标明细表',name:'Excel 目标明细表',value:action.targetVisualId,options,
      placeholder:'选择当前页明细表',choose:targetVisualId => ({...action,targetVisualId})});
    if (options.some(o => o.value === action.targetVisualId)) return result('ready','已选本页明细表；下载仍需读者的导出权限。');
    if (tables.some(v => v.id === action.targetVisualId)) return result('stale','已选明细表还没有列。请先绑定字段，或改选其他明细表。');
    if (action.targetVisualId) return result('stale','本页找不到原明细表。请重新选择目标。');
    return options.length ? result('missing','请选择要导出的本页明细表。') : result('empty','本页没有已绑定字段的明细表。请先添加明细表并绑定列。');
  }

  const fields = model.tables.flatMap(t => t.columns.filter(c => c.dataType !== 'other' && (action.kind !== 'applyPageFilter' || !c.hidden))
    .map(c => { const ref = {table:t.id,column:c.name}; return {value:fieldKey(ref),ref,type:c.dataType,label:(t.label || t.name) + ' / ' + (c.label || c.name)}; }));
  if (action.kind === 'navigate') pickers.push({label:'目标页面',name:'按钮目标页面',value:action.pageId,
    options:pages.map(p => ({value:p.id,label:p.name})),placeholder:'选择同看板页面',choose:pageId => ({...action,pageId})});
  const pair = action.carry[0], source = pair && fields.find(f => f.value === fieldKey(pair.source));
  const reachable = action.kind === 'applyPageFilter' && source ? reachableFilterTables(model,source.ref.table) : undefined;
  const targetOptions = source ? fields.filter(f => f.type === source.type && (!reachable || reachable.has(f.ref.table))) : [];
  pickers.push({label:action.kind === 'navigate' ? '传递当前唯一筛选值（可选）' : '来源字段（必选）',name:'按钮参数来源',
    value:pair ? fieldKey(pair.source) : '',options:fields,placeholder:action.kind === 'navigate' ? '不传递参数' : '选择来源字段',
    choose:key => {
      const f = fields.find(x => x.value === key);
      return {...action,carry:f ? [{source:f.ref,target:f.ref},...action.carry.slice(1)] : []};
    }});
  if (pair) pickers.push({label:'目标字段',name:'按钮参数目标',value:fieldKey(pair.target),options:targetOptions,
    placeholder:'选择同类型目标字段',placeholderDisabled:true,disabled:!source,choose:key => {
      const f = targetOptions.find(x => x.value === key);
      if (f) return {...action,carry:[{...pair,target:f.ref},...action.carry.slice(1)]};
    }});
  if (action.kind === 'navigate' && !pages.some(p => p.id === action.pageId)) return action.pageId
    ? result('stale','原页面已不在当前看板内。请重新选择目标页面。') : result('missing','请选择要打开的同看板页面；不传参数也可以跳转。');
  if (action.kind === 'applyPageFilter' && !pair) return fields.length
    ? result('missing','请选择来源字段，再核对目标字段。没有映射不会应用筛选。')
    : result('empty','模型没有可用筛选字段。请先添加可见、受支持类型的字段。');

  const seen = new Set<string>();
  for (const mapping of action.carry) {
    const to = fieldKey(mapping.target), a = fields.find(f => f.value === fieldKey(mapping.source)), b = fields.find(f => f.value === to);
    if (!a || !b || a.type !== b.type || seen.has(to)) return result('stale','原参数映射含不可用字段、类型不一致或重复目标。请重新配置映射。');
    if (reachable && !reachable.has(b.ref.table))
      return result('stale','来源与目标之间没有启用的关联。请改选同一表或已关联表中的字段。');
    seen.add(to);
  }
  return action.kind === 'applyPageFilter' ? result('ready','字段映射已配置。阅读时仍须有唯一筛选值，并满足访问权限。')
    : result('ready',action.carry.length ? '页面与字段映射已配置。阅读时仍须有唯一筛选值，并满足访问权限。' : '已选目标页面；阅读时仍会核对页面权限。');
}
