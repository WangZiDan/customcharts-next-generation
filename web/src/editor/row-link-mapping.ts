import type { FieldRef, ModelDoc, Page, Visual } from '../../../shared/types.ts';
import { useEditor } from './store.ts';

type Choice<T> = {value:string; label:string; original:T};
const pick = <T>(value:string, label:string, original:T): Choice<T> => ({value,label,original});
export const idKey = (id:string) => JSON.stringify(id);
export const fieldKey = (ref?:FieldRef) => ref?.table && ref.column ? JSON.stringify([ref.table,ref.column]) : '';
function unique<T>(options: Choice<T>[]) {
  const counts = new Map<string,number>();
  for (const option of options) counts.set(option.value,(counts.get(option.value) ?? 0)+1);
  return options.filter(option => counts.get(option.value) === 1);
}

/** Only offer fields present in the editor's already-authorized model and the table's own wells. */
export function rowLinkChoices(visual:Visual, model:ModelDoc, pages:Page[]) {
  const targets = unique(model.tables.flatMap(t => t.columns.map(c => {
    const field = {table:t.id,column:c.name};
    return pick(fieldKey(field),`${t.label || t.name} / ${c.label || c.name}`,field);
  })));
  const items = Object.values(visual.wells).flat();
  const sources = unique(items.map(item => {
    const label = item.kind === 'measure' ? model.measures.find(m=>m.id === item.measureId)?.name :
      item.field && model.tables.find(t=>t.id === item.field!.table)?.columns.find(c=>c.name === item.field!.column);
    return pick(idKey(item.id),label ? item.label || (typeof label === 'string' ? label : label.label || label.name) : '',item.id);
  })).filter(o => o.label && o.original);
  return {sources,targets,pages:unique(pages.map(p=>pick(idKey(p.id),p.name,p.id)))};
}

export interface RowLinkOwner {reportId:string; pageId:string; model:ModelDoc; visual:Visual}
export type RowLinkEdit = {kind:'page'; value:string} | {kind:'source'|'target'; index:number; value:string} |
  {kind:'remove'; index:number} | {kind:'add'; source:string; target:string};

/** Revalidate the actual selected table. Page-local raw IDs may recur on another page. */
export function applyRowLinkEdit(owner:RowLinkOwner, edit:RowLinkEdit): boolean {
  const s=useEditor.getState(), {visual}=owner;
  const page=s.doc.pages.find(p=>p.id===owner.pageId), local=page?.visuals.filter(v=>v.id===visual.id);
  if (s.view!=='report' || s.reportId!==owner.reportId || s.pageId!==owner.pageId || s.selectedId!==visual.id ||
      s.model!==owner.model || visual.type!=='table' || !page || local?.length!==1 || local[0]!==visual) return false;
  const choices=rowLinkChoices(visual,s.model,s.doc.pages), link=visual.rowLink ?? {pageId:'',carry:[]};
  let next:NonNullable<Visual['rowLink']>;
  if (edit.kind==='page') {
    const id=edit.value==='' ? '' : choices.pages.find(o=>o.value===edit.value)?.original;
    if (id===undefined || id===link.pageId) return false;
    next={...link,pageId:id};
  } else {
    if (!choices.pages.some(p=>p.original===link.pageId)) return false;
    if (edit.kind==='add') {
      const source=choices.sources.find(o=>o.value===edit.source),target=choices.targets.find(o=>o.value===edit.target);
      if (!source || !target) return false;
      next={...link,carry:[...link.carry,{itemId:source.original,target:target.original}]};
    } else {
      const current=link.carry[edit.index]; if (!current) return false;
      if (edit.kind==='remove') next={...link,carry:link.carry.filter((_,i)=>i!==edit.index)};
      else {
        const source=edit.kind==='source' ? choices.sources.find(o=>o.value===edit.value) : undefined;
        const target=edit.kind==='target' ? choices.targets.find(o=>o.value===edit.value) : undefined;
        if ((!source && !target) || (source && source.original===current.itemId) || (target && fieldKey(target.original)===fieldKey(current.target))) return false;
        const repaired=source ? {...current,itemId:source.original} : {...current,target:target!.original};
        next={...link,carry:link.carry.map((m,i)=>i===edit.index?repaired:m)};
      }
    }
  }
  s.change(d=>{d.doc.pages.find(p=>p.id===page.id)!.visuals.find(v=>v.id===visual.id)!.rowLink=next;});
  return true;
}
