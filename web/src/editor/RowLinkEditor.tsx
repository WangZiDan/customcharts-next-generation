import { useState } from 'react';
import { Trash2 } from 'lucide-react';
import type { Visual } from '../../../shared/types.ts';
import { Button, IconButton } from '../ui.tsx';
import { applyRowLinkEdit, fieldKey, idKey, rowLinkChoices, type RowLinkEdit, type RowLinkOwner } from './row-link-mapping.ts';
import { useEditor } from './store.ts';

type Option = {value:string; label:string};
/** A stored value that vanished is neither the placeholder nor the first permitted option. */
function Picker({label,caption,value,options,placeholder,staleLabel,onPick,clear=false,autoFocus=false}: {
  label:string; caption:string; value:string; options:Option[]; placeholder:string; staleLabel:string;
  onPick:(value:string)=>void; clear?:boolean; autoFocus?:boolean;
}) {
  const stale=!!value && !options.some(o=>o.value===value);
  return <label className="row-link-picker"><span>{caption}</span>
    <select autoFocus={autoFocus} aria-label={label} value={stale?'unavailable':value} onChange={e=>onPick(e.target.value)}>
      <option value="" disabled={!clear}>{placeholder}</option>
      {stale && <option value="unavailable" disabled>{staleLabel}</option>}
      {options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}
    </select></label>;
}

export function RowLinkEditor({visual}:{visual:Visual}) {
  const pages=useEditor(s=>s.doc.pages),model=useEditor(s=>s.model),pageId=useEditor(s=>s.pageId),reportId=useEditor(s=>s.reportId);
  const choices=rowLinkChoices(visual,model,pages);
  // Abandon an uncommitted addition when its table, target page, mappings or valid fields change.
  const key=JSON.stringify([reportId,pageId,visual.id,visual.rowLink,choices.sources.map(o=>o.value),choices.targets.map(o=>o.value),choices.pages.map(o=>o.value)]);
  return <RowLinkFields key={key} owner={{reportId,pageId,model,visual}} choices={choices} />;
}
function RowLinkFields({owner,choices}:{owner:RowLinkOwner;choices:ReturnType<typeof rowLinkChoices>}) {
  const [draft,setDraft]=useState<{source:string;target:string}|null>(null);
  const link=owner.visual.rowLink ?? {pageId:'',carry:[]}, validPage=choices.pages.some(p=>p.original===link.pageId);
  const apply=(edit:RowLinkEdit)=>applyRowLinkEdit(owner,edit);
  const finishAdd=()=>{
    setDraft(null);
    if (typeof window !== 'undefined') window.requestAnimationFrame(()=>{
      const s=useEditor.getState();
      if(s.reportId===owner.reportId && s.pageId===owner.pageId && s.selectedId===owner.visual.id)
        document.getElementById('row-link-add')?.focus();
    });
  };
  const invalid=link.carry.filter(m=>!choices.sources.some(o=>o.original===m.itemId) || !choices.targets.some(o=>o.value===fieldKey(m.target))).length;
  return <section className="template-panel row-link-editor" aria-label="点击行跳转">
    <b>点击行跳转</b>
    <Picker caption="目标页面" label="行跳转目标页面" value={link.pageId?idKey(link.pageId):''} options={choices.pages}
      placeholder="不跳转" staleLabel="已存页面（当前不可用）" clear onPick={value=>apply({kind:'page',value})} />
    {link.pageId && !validPage && <p className="fmt-note" role="status">原目标页已不可用。请改选本看板中的页面；原传参保留。</p>}
    {validPage && <>
      <p role="status" className="fmt-note">{invalid ? `有 ${invalid} 项传参的来源或目标不可用。请重新选择；不会自动替换或移除。` : link.carry.length ? '已配置的传参会作为目标页筛选。' : '当前只跳转页面，不携带筛选。'}</p>
      {link.carry.map((m,i)=><div key={i} className="row-link-mapping">
        <Picker caption={`传参 ${i+1} · 来源字段`} label={`传参 ${i+1} 来源字段`} value={m.itemId?idKey(m.itemId):''} options={choices.sources}
          placeholder="选择本表字段" staleLabel="已存来源（当前不可用）" onPick={value=>apply({kind:'source',index:i,value})} />
        <Picker caption="目标字段" label={`传参 ${i+1} 目标字段`} value={fieldKey(m.target)} options={choices.targets}
          placeholder="选择目标字段" staleLabel="已存目标（当前不可用）" onPick={value=>apply({kind:'target',index:i,value})} />
        <IconButton label={`移除传参 ${i+1}`} onClick={()=>apply({kind:'remove',index:i})}><Trash2 size={14}/></IconButton>
      </div>)}
      {link.carry.length===1 && <small>移除最后一项会保留跳转，但不再携带行筛选。</small>}
      {!draft ? <><Button id="row-link-add" size="sm" disabled={!choices.sources.length||!choices.targets.length} onClick={()=>setDraft({source:'',target:''})}>添加传参</Button>
        {(!choices.sources.length||!choices.targets.length) && <small>请先为明细表绑定可用字段，并确认模型中有目标字段。</small>}</> :
        <div className="row-link-mapping">
          <Picker autoFocus caption="新传参 · 来源字段" label="新传参来源字段" value={draft.source} options={choices.sources} placeholder="选择本表字段" staleLabel="来源不可用" onPick={source=>setDraft({...draft,source})} />
          <Picker caption="目标字段" label="新传参目标字段" value={draft.target} options={choices.targets} placeholder="选择目标字段" staleLabel="目标不可用" onPick={target=>setDraft({...draft,target})} />
          <div className="row-link-actions"><Button size="sm" onClick={finishAdd}>取消添加</Button><Button size="sm" variant="primary" disabled={!draft.source||!draft.target} onClick={()=>{if(apply({kind:'add',...draft}))finishAdd();}}>确认添加</Button></div>
        </div>}
    </>}
  </section>;
}
