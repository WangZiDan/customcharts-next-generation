import type { ButtonAction, FilterDef, ModelDoc } from './types.ts';
import { isButtonAction, resolveButtonAction } from './button-action.ts';
export const buttonFilterPrefix = (visualId: string) => `nav_button_${encodeURIComponent(visualId)}_`;
// Use the same active-relationship reachability for authoring guidance and published execution.
export function reachableFilterTables(model: ModelDoc, source: string): ReadonlySet<string> {
  const reached = new Set([source]);
  for (let changed=true; changed;) {
    changed=false;
    for (const r of model.relationships.filter(r => r.active)) {
      if (reached.has(r.fromTable) && !reached.has(r.toTable)) { reached.add(r.toTable); changed=true; }
      if (reached.has(r.toTable) && !reached.has(r.fromTable)) { reached.add(r.fromTable); changed=true; }
    }
  }
  return reached;
}
/** Reuses typed equality context; a button cannot bootstrap from its own previous output. */
export function resolvePageFilter(action: ButtonAction | undefined, model: ModelDoc, context: FilterDef[], visualId: string): {ok:true;filters:FilterDef[]} | {ok:false;error:string} {
  if (!isButtonAction(action) || action.kind !== 'applyPageFilter' || action.carry.length < 1) return {ok:false,error:'请配置至少一个同页筛选映射。'};
  const column = (field: {table:string;column:string}) => model.tables.find(t=>t.id===field.table)?.columns.find(c=>c.name===field.column && !c.hidden);
  for (const pair of action.carry) {
    if (!column(pair.source) || !column(pair.target)) return {ok:false,error:'筛选字段不可用。'};
    if (!reachableFilterTables(model,pair.source.table).has(pair.target.table)) return {ok:false,error:'来源和目标需要位于同一表或启用的模型关系中。'};
  }
  const result=resolveButtonAction({...action,kind:'navigate',pageId:'current'},model,['current'],context.filter(f=>f.id !== buttonFilterPrefix(visualId)+'0'));
  return result.ok ? {ok:true,filters:result.filters.map((f,i)=>({...f,id:buttonFilterPrefix(visualId)+i}))} : result;
}
