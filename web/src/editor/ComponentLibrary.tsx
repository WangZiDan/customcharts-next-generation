import { useEffect, useId, useRef, useState } from 'react';
import { Search, Plus, Star, X } from 'lucide-react';
import { VISUAL_LABELS, VISUAL_WELLS } from '../../../shared/visuals.ts';
import type { VisualType } from '../../../shared/types.ts';
import { setDrag } from './store.ts';
import { VisualIcon } from '../visuals/icons.tsx';
import { COMPONENT_GROUPS, matchesComponent, searchComponents, type ComponentGroup } from './component-library.ts';
import { readStyleTemplates, STYLE_TEMPLATES_EVENT, type StyleTemplate } from './style-templates.ts';

import { COMPONENT_PREFERENCES_EVENT, readComponentPreferences, updateComponentPreference } from './component-preferences.ts';

const lists = { all: '所有组件', favorites: '收藏', recent: '最近插入', styles: '个人样式' } as const;
type LibraryList = keyof typeof lists;

export function ComponentLibrary({ onInsert, userId }: { onInsert: (type: VisualType, template?: StyleTemplate) => void; userId?: string }) {
  const [prefs, setPrefs] = useState(() => readComponentPreferences(userId));
  const [templates, setTemplates] = useState(() => readStyleTemplates(userId));
  const [list, setList] = useState<LibraryList>('all');
  useEffect(() => {
    const refreshPrefs = () => setPrefs(readComponentPreferences(userId));
    const refreshStyles = () => setTemplates(readStyleTemplates(userId));
    window.addEventListener(COMPONENT_PREFERENCES_EVENT, refreshPrefs);
    window.addEventListener(STYLE_TEMPLATES_EVENT, refreshStyles);
    window.addEventListener('storage', refreshPrefs);
    window.addEventListener('storage', refreshStyles);
    return () => {
      window.removeEventListener(COMPONENT_PREFERENCES_EVENT, refreshPrefs);
      window.removeEventListener(STYLE_TEMPLATES_EVENT, refreshStyles);
      window.removeEventListener('storage', refreshPrefs);
      window.removeEventListener('storage', refreshStyles);
    };
  }, [userId]);
  const searchRef = useRef<HTMLInputElement>(null);
  const resultsRef = useRef<HTMLDivElement>(null);
  const hintId = useId();
  const reset = () => { setQuery(''); setGroup('all'); setList('all'); searchRef.current?.focus(); };
  const [query, setQuery] = useState('');
  const [group, setGroup] = useState<ComponentGroup>('all');
  const matches = searchComponents(query, group);
  const personal = list === 'styles';
  const types = list === 'favorites' || list === 'recent' ? prefs[list].filter(type => matches.includes(type)) : matches;
  const styles = personal ? templates.filter(t => matchesComponent(t.type, query, group, t.name)) : [];
  const count = personal ? styles.length : types.length;
  function insertStyle(chosen: StyleTemplate) {
    // Another tab can remove a preset between showing the list and activation.
    const latest = readStyleTemplates(userId);
    const current = latest.find(t => t.id === chosen.id && t.type === chosen.type);
    if (current) onInsert(current.type, current);
    else {
      setTemplates(latest);
      searchRef.current?.focus();
    }
  }
  return <section className="component-library" aria-label="组件库">
    <div className="studio-outline-title"><span>添加组件</span><small>{personal ? '选择样式插入' : '点击或拖入画布'}</small></div>
    <div className="studio-outline-search component-search"><Search size={14} aria-hidden="true"/><input ref={searchRef} aria-label={personal ? '搜索个人样式' : '搜索组件'} aria-describedby={hintId} placeholder={personal ? '搜索样式名称或组件类型…' : '搜索名称或类型…'} value={query} onChange={e => setQuery(e.target.value)} onKeyDown={e => {
      if (e.nativeEvent.isComposing || e.keyCode === 229) return;
      if ((e.key === 'ArrowDown' || e.key === 'Enter') && count) {
        e.preventDefault(); resultsRef.current?.querySelector<HTMLButtonElement>('.component-tile')?.focus();
      } else if (e.key === 'Escape' && query) { e.preventDefault(); e.stopPropagation(); setQuery(''); }
    }}/>{query && <button type="button" aria-label="清除组件搜索" onClick={() => { setQuery(''); searchRef.current?.focus(); }}><X size={14} aria-hidden="true"/></button>}</div>
    <p className="component-search-help" id={hintId}>↓ / Enter 定位首项，再按 Enter 插入 · Esc 清除搜索</p>
    <div className="component-categories" role="group" aria-label="组件分类">
      {(Object.keys(COMPONENT_GROUPS) as ComponentGroup[]).map(key => <button type="button" key={key} aria-pressed={key === group} onClick={() => setGroup(key)}>{COMPONENT_GROUPS[key]}</button>)}
    </div>
    <div className="component-categories component-lists" role="group" aria-label="我的组件">
      {(Object.keys(lists) as LibraryList[]).filter(key => key !== 'styles' || userId).map(key =>
        <button type="button" key={key} aria-pressed={list === key} onClick={() => setList(key)}>{lists[key]}</button>)}
    </div>
    <div className="component-search-summary"><p className="component-count" role="status">{count} {personal ? '个样式' : '个组件'} · {COMPONENT_GROUPS[group]}{list !== 'all' && ` · ${lists[list]}`}</p>{(query || group !== 'all' || list !== 'all') && <button type="button" onClick={reset}>重置筛选</button>}</div>
    <div className="component-results" ref={resultsRef}>
      {personal ? styles.map(t => <button type="button" key={t.id} className="component-tile component-style-tile"
        aria-label={`用「${t.name}」新增${VISUAL_LABELS[t.type]}`} onClick={() => insertStyle(t)}>
        <span className="component-preview" aria-hidden="true"><VisualIcon type={t.type}/></span>
        <span className="component-copy"><strong>{t.name}</strong><small>{VISUAL_LABELS[t.type]}</small></span>
        <Plus size={14} aria-hidden="true"/>
      </button>) : types.map(type => <div className="component-library-row" key={type}><button className="component-tile" type="button" key={type} data-component-type={type} aria-label={`新增${VISUAL_LABELS[type]}`} draggable onDragStart={e => { setDrag({ kind: "component", type }); e.dataTransfer.effectAllowed = "copy"; e.dataTransfer.setData("text/plain", `CustomCharts component: ${type}`); }} onDragEnd={() => setDrag(null)} onClick={() => onInsert(type)}>
        <span className="component-preview" aria-hidden="true"><VisualIcon type={type}/></span>
        <span className="component-copy"><strong>{VISUAL_LABELS[type]}</strong><small>{VISUAL_WELLS[type].map(w => w.label).join(' · ') || (type === 'actionButton' ? '同看板跳转 · 唯一筛选参数' : '在格式面板编辑内容')}</small></span><Plus size={14} aria-hidden="true"/>
      </button><button type="button" className="component-favorite" disabled={!userId} aria-label={`${prefs.favorites.includes(type) ? '取消收藏' : '收藏'}${VISUAL_LABELS[type]}`} aria-pressed={prefs.favorites.includes(type)} onClick={() => setPrefs(updateComponentPreference(userId, 'favorite', type))}><Star size={16} aria-hidden="true" fill={prefs.favorites.includes(type) ? 'currentColor' : 'none'}/></button></div>)}
      {!count && <p className="pane-empty">{personal && !templates.length ? '还没有个人样式。在组件的「样式」面板保存外观后，可在此插入。' : list === 'favorites' && !prefs.favorites.length ? '还没有收藏组件。切换到所有组件，点击星标收藏。' : list === 'recent' && !prefs.recent.length ? '还没有插入记录。切换到所有组件，添加第一个组件。' : '当前搜索与分类没有匹配项。重置筛选可查看全部组件。'}</p>}
    </div>
    <p className="component-library-note">{personal ? '个人样式仅在此浏览器的当前账号可用。插入后可在构建面板选择字段。' : '收藏与最近插入仅保存在此浏览器的当前账号下。插入后在右侧配置字段与样式。'}</p>
  </section>;
}
