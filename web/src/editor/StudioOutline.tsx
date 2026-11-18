import { useState } from 'react';
import { ChevronDown, ChevronRight, Layers, Plus, Search, Table2 } from 'lucide-react';
import { VISUAL_LABELS } from '../../../shared/visuals.ts';
import { autoTitle } from '../visuals/host.tsx';
import { groupOf } from './visual-groups.ts';
import { addPage, useEditor } from './store.ts';

export function StudioOutline({ onReveal }: { onReveal: (pageId: string, visualId: string) => void }) {
  const pages = useEditor(s => s.doc.pages);
  const model = useEditor(s => s.model);
  const pageId = useEditor(s => s.pageId);
  const selected = useEditor(s => s.selectedIds);
  const set = useEditor(s => s.set);
  const [query, setQuery] = useState('');
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const needle = query.trim().toLowerCase();
  const title = (v: typeof pages[number]['visuals'][number]) => v.format?.title?.text || autoTitle(model, v) || VISUAL_LABELS[v.type];
  return <aside className="studio-outline" aria-label="页面与图层">
    <div className="studio-outline-title"><span>页面与图层</span><button type="button" onClick={() => addPage()} aria-label="新增看板页面"><Plus size={16} /></button></div>
    <label className="studio-outline-search"><Search size={14}/><input value={query} onChange={e => setQuery(e.target.value)} placeholder="查找页面或组件" aria-label="查找页面或组件" /></label>
    <div className="studio-outline-tree">
      {pages.map((p, index) => {
        const pageMatches = p.name.toLowerCase().includes(needle);
        const visuals = p.visuals.filter(v => !needle || pageMatches || title(v).toLowerCase().includes(needle));
        if (needle && !pageMatches && !visuals.length) return null;
        const open = needle || !closed.has(p.id);
        return <section className="studio-outline-page" key={p.id}>
          <div className="studio-outline-page-head" data-current={p.id === pageId}>
            <button type="button" aria-expanded={!!open} aria-label={`${open ? '收起' : '展开'} ${p.name}`} onClick={() => setClosed(prev => { const n = new Set(prev); n.has(p.id) ? n.delete(p.id) : n.add(p.id); return n; })}>{open ? <ChevronDown size={13}/> : <ChevronRight size={13}/>}</button>
            <button type="button" onClick={() => set({ pageId: p.id, selectedIds: [] })} title={p.name}><span className="studio-page-number">{String(index + 1).padStart(2,'0')}</span><span>{p.name}</span><small>{p.visuals.length}</small></button>
          </div>
          {open && <div className="studio-outline-objects">{visuals.map(v => <button type="button" key={v.id} title={title(v)} aria-pressed={p.id === pageId && selected.includes(v.id)} aria-description="选中并在画布中定位" onClick={() => onReveal(p.id, v.id)}><Layers size={13}/><span>{title(v)}</span><small>{groupOf(p.visuals,v.id) ? "组合 · " : ""}{VISUAL_LABELS[v.type]}</small></button>)}
          {!p.visuals.length && <p>添加图表开始构建</p>}</div>}
        </section>;
      })}
    </div>
    <div className="studio-outline-source"><Table2 size={14}/><span>{model.tables.length} 张模型表 · {model.measures.length} 个指标</span></div>
  </aside>;
}
