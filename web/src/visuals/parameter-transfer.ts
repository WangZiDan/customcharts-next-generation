import { api } from '../api.ts';
import type { VisualHost } from './host.tsx';
import type { Visual } from '../../../shared/types.ts';
import { resolveButtonAction } from '../../../shared/button-action.ts';
// One tab-local transfer, never persisted in URL/history/session/local storage.
let active:{token:string;reportId:string;pageId:string;resolved:boolean}|undefined;
export const readParameterTransfer=(id:string)=>active?.reportId===id?active:undefined;
export function parameterInput(host:VisualHost,visual:Visual) {
 const action=visual.buttonAction;
 if(action?.kind!=='reportParameter'||host.mode!=='published'||host.editable||host.readOnlyPreview||host.navigationContext||!host.gotoReport)throw new Error('仅发布来源可传递单个参数；受理上下文不可连续转发');
 const source=host.sourceSlicer?.(action.sourceVisualId),field=source?.wells.axis?.[0]?.field;
 if(!field)throw new Error('参数来源切片器不可用');
 const extra=[...(host.parameterFilters??[]),...host.extraFor(visual.id)];
 const result=resolveButtonAction({kind:'navigate',label:'',pageId:host.pageId,carry:[{source:field,target:field}]},host.model,[host.pageId],extra);
 if(!result.ok)throw new Error(result.error);
 return {pageId:host.pageId,visualId:visual.id,value:result.filters[0]!.values[0],extra};
}
export async function followReportParameter(host:VisualHost,visual:Visual,isCurrent:()=>boolean) {
 const input=parameterInput(host,visual), prepared=await api.prepareParameter(host.reportId,input);
 if(!isCurrent())throw new Error('页面或参数已经变化，请重新选择');
 const action=visual.buttonAction;
 if(action?.kind!=='reportParameter'||prepared.reportId!==action.reportId||prepared.pageId!==action.pageId)throw new Error('受理目标不匹配');
 active={...prepared,resolved:false};host.gotoReport?.(prepared.reportId,true);
}
export async function validateParameterTransfer(id:string) {
 const entry=readParameterTransfer(id);if(!entry)throw new Error('临时跳转上下文已丢失，请从来源重新打开');
 const result=await api.resolveParameter(id,entry.token);
 if(active!==entry||result.pageId!==entry.pageId)throw new Error('跳转上下文已变化');
 entry.resolved=true;return entry;
}
