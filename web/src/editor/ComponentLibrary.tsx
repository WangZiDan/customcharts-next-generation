import { useEffect, useState } from 'react';
import { Search, Plus, Star } from 'lucide-react';
import { VISUAL_LABELS, VISUAL_WELLS } from '../../../shared/visuals.ts';
import type { VisualType } from '../../../shared/types.ts';
import { setDrag } from './store.ts';
import { VisualIcon } from '../visuals/icons.tsx';
import { COMPONENT_GROUPS, searchComponents, type ComponentGroup } from './component-library.ts';

import { COMPONENT_PREFERENCES_EVENT, readComponentPreferences, updateComponentPreference } from './component-preferences.ts';

export function ComponentLibrary({ onInsert, userId }: { onInsert: (type: VisualType) => void; userId?: string }) {
  const [prefs, setPrefs] = useState(() => readComponentPreferences(userId));
  const [list, setList] = useState<'all'|'favorites'|'recent'>('all');
  useEffect(() => {
    const refresh = () => setPrefs(readComponentPreferences(userId));
    window.addEventListener(COMPONENT_PREFERENCES_EVENT, refresh);
    window.addEventListener('storage', refresh);
    return () => { window.removeEventListener(COMPONENT_PREFERENCES_EVENT, refresh); window.removeEventListener('storage', refresh); };
  }, [userId]);
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<ComponentGroup>('all');
  const matches = searchComponents(query, group);
  const types = list === 'all' ? matches : (list === 'favorites' ? prefs.favorites : prefs.recent).filter(type => matches.includes(type));
  return <section className="component-library" aria-label="组件库">
    <div className="studio-outline-title"><span>添加组件</span><small>点击或拖入画布</small></div>
    <label className="studio-outline-search"><Search size={14} aria-hidden="true"/><input aria-label="搜索组件" placeholder="搜索名称或类型…" value={query} onChange={e => setQuery(e.target.value)}/></label>
    <div className="component-categories" role="group" aria-label="组件分类">
      {(Object.keys(COMPONENT_GROUPS) as ComponentGroup[]).map(key => <button type="button" key={key} aria-pressed={key === group} onClick={() => setGroup(key)}>{COMPONENT_GROUPS[key]}</button>)}
    </div>
    <div className="component-categories" role="group" aria-label="我的组件">
      {([['all','所有组件'],['favorites','收藏'],['recent','最近插入']] as const).map(([value,label]) => <button type="button" key={value} aria-pressed={list === value} onClick={() => setList(value)}>{label}</button>)}
    </div>
    <p className="component-count" role="status">{types.length} 个组件 · 图标为类型示意</p>
    <div className="component-results">
      {types.map(type => <div className="component-library-row" key={type}><button className="component-tile" type="button" key={type} data-component-type={type} aria-label={`新增${VISUAL_LABELS[type]}`} draggable onDragStart={e => { setDrag({ kind: "component", type }); e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", `CustomCharts component: ${type}`); }} onDragEnd={() => setDrag(null)} onClick={() => onInsert(type)}>
        <span className="component-preview" aria-hidden="true"><VisualIcon type={type}/></span>
        <span className="component-copy"><strong>{VISUAL_LABELS[type]}</strong><small>{VISUAL_WELLS[type].map(w => w.label).join(' · ') || (type === 'actionButton' ? '同看板跳转 · 唯一筛选参数' : '在格式面板编辑内容')}</small></span><Plus size={14} aria-hidden="true"/>
      </button><button type="button" className="component-favorite" disabled={!userId} aria-label={`${prefs.favorites.includes(type) ? '取消收藏' : '收藏'}${VISUAL_LABELS[type]}`} aria-pressed={prefs.favorites.includes(type)} onClick={() => setPrefs(updateComponentPreference(userId, 'favorite', type))}><Star size={16} aria-hidden="true" fill={prefs.favorites.includes(type) ? 'currentColor' : 'none'}/></button></div>)}
      {!types.length && <p className="pane-empty">没有匹配的组件。尝试其他名称或分类。</p>}
    </div>
    <p className="component-library-note">收藏与最近插入仅保存在此浏览器的当前账号下。插入后在右侧配置字段与样式。</p>
  </section>;
}
