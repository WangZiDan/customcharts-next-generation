import type { FilterDef, ModelDoc, Page } from '../../../shared/types.ts';
import { isButtonAction } from '../../../shared/button-action.ts';
import { resolvePageFilter } from '../../../shared/page-button-filter.ts';
export interface ButtonFilterState { visualId:string; mapping:string; filters:FilterDef[] }
export function activeButtonFilters(page:Page | undefined, model:ModelDoc, state:ButtonFilterState[]) {
  if(!page) return [];
  return state.flatMap(item=>{
    const action=page.visuals.find(v=>v.id===item.visualId && v.type==='actionButton')?.buttonAction;
    if(!isButtonAction(action) || action.kind!=='applyPageFilter' || JSON.stringify(action.carry)!==item.mapping || item.filters.length!==action.carry.length)return [];
    const context=action.carry.map((pair,i)=>({...item.filters[i]!,id:'validate_'+i,field:pair.source}));
    const valid=resolvePageFilter(action,model,context,item.visualId);
    if(!valid.ok || JSON.stringify(valid.filters)!==JSON.stringify(item.filters))return [];
    return valid.filters.map(filter=>({filter,source:`按钮「${action.label || '本页筛选'}」`}));
  });
}
/** Replaces only this button's own conditions. Other buttons and pages are retained. */
export function applyButtonFilters(page:Page | undefined, model:ModelDoc, state:ButtonFilterState[], visualId:string, filters:FilterDef[]):ButtonFilterState[] {
  const action=page?.visuals.find(v=>v.id===visualId && v.type==='actionButton')?.buttonAction;
  if(!isButtonAction(action) || action.kind!=='applyPageFilter')return state;
  const item={visualId,mapping:JSON.stringify(action.carry),filters:structuredClone(filters)};
  if(activeButtonFilters(page,model,[item]).length!==filters.length || !filters.length)return state;
  return [...state.filter(x=>x.visualId!==visualId),item];
}
export function removeButtonFilter(state:ButtonFilterState[], filterId:string):ButtonFilterState[] {
  // Mappings are atomic: removing one chip removes that button's mapping batch.
  return state.filter(item=>!item.filters.some(filter=>filter.id===filterId));
}
