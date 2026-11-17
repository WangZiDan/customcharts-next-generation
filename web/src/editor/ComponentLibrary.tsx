import { useState } from 'react';
import { Search, Plus } from 'lucide-react';
import { VISUAL_LABELS, VISUAL_WELLS } from '../../../shared/visuals.ts';
import type { VisualType } from '../../../shared/types.ts';
import { setDrag } from './store.ts';
import { VisualIcon } from '../visuals/icons.tsx';
import { COMPONENT_GROUPS, searchComponents, type ComponentGroup } from './component-library.ts';

export function ComponentLibrary({ onInsert }: { onInsert: (type: VisualType) => void }) {
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<ComponentGroup>('all');
  const types = searchComponents(query, group);
  return <section className="component-library" aria-label="组件库">
    <div className="studio-outline-title"><span>添加组件</span><small>点击或拖入画布</small></div>
    <label className="studio-outline-search"><Search size={14} aria-hidden="true"/><input aria-label="搜索组件" placeholder="搜索名称或类型…" value={query} onChange={e => setQuery(e.target.value)}/></label>
    <div className="component-categories" role="group" aria-label="组件分类">
      {(Object.keys(COMPONENT_GROUPS) as ComponentGroup[]).map(key => <button type="button" key={key} aria-pressed={key === group} onClick={() => setGroup(key)}>{COMPONENT_GROUPS[key]}</button>)}
    </div>
    <p className="component-count" role="status">{types.length} 个组件 · 图标为类型示意</p>
    <div className="component-results">
      {types.map(type => <button className="component-tile" type="button" key={type} data-component-type={type} aria-label={`新增${VISUAL_LABELS[type]}`} draggable onDragStart={e => { setDrag({ kind: "component", type }); e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", `CustomCharts component: ${type}`); }} onDragEnd={() => setDrag(null)} onClick={() => onInsert(type)}>
        <span className="component-preview" aria-hidden="true"><VisualIcon type={type}/></span>
        <span className="component-copy"><strong>{VISUAL_LABELS[type]}</strong><small>{VISUAL_WELLS[type].map(w => w.label).join(' · ') || (type === 'actionButton' ? '同看板跳转 · 唯一筛选参数' : '在格式面板编辑内容')}</small></span><Plus size={14} aria-hidden="true"/>
      </button>)}
      {!types.length && <p className="pane-empty">没有匹配的组件。尝试其他名称或分类。</p>}
    </div>
    <p className="component-library-note">插入新对象后，在右侧配置字段与样式。</p>
  </section>;
}
