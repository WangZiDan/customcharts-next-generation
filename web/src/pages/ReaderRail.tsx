import { useEffect, useState } from 'react';
import { Bookmark, Check, ChevronRight, ListFilter, LockKeyhole, X } from 'lucide-react';
import type { FilterDef, PublishedReport } from '../../../shared/types.ts';
import { filterActive, filterText } from '../visuals/describe.ts';
import { readerBookmarkKey, readerFields, readerFilter, validBookmark } from './reader-state.ts';

interface Props {
  report: PublishedReport; pageId: string; userId?: string; review: boolean;
  selectPage: (id: string) => void;
  filterSources?: Record<string,string>;
  filters: FilterDef[]; addFilter: (filter: FilterDef) => void;
  removeFilter: (id: string) => void; resetFilters: () => void;
  context: FilterDef[]; clearContext: () => void;
}
export function ReaderRail({ report, pageId, userId, review, selectPage, filters, filterSources, addFilter, removeFilter, resetFilters, context, clearContext }: Props) {
  const [fieldKey, setFieldKey] = useState('');
  const [value, setValue] = useState('');
  const [error, setError] = useState('');
  const [bookmark, setBookmark] = useState<string | null>(null);
  const [storageMessage, setStorageMessage] = useState('');
  const key = userId ? readerBookmarkKey(userId, report.id, review) : null;
  useEffect(() => {
    setBookmark(null); setStorageMessage('');
    if (!key) return;
    try { setBookmark(validBookmark(localStorage.getItem(key), report.doc.pages)); }
    catch { setStorageMessage('浏览器无法保存书签。'); }
  }, [key, report.doc.pages]);
  useEffect(() => { setFieldKey(''); setValue(''); setError(''); }, [pageId]);
  const page = report.doc.pages.find(item => item.id === pageId);
  const fields = readerFields(report.model);
  const field = fields.find(item => item.key === fieldKey);
  const fixed = [...(report.doc.filters ?? []), ...(page?.filters ?? [])].filter(filterActive);
  const saveBookmark = () => {
    if (!key) return;
    try {
      if (bookmark === pageId) { localStorage.removeItem(key); setBookmark(null); setStorageMessage('已移除本地书签。'); }
      else { localStorage.setItem(key, pageId); setBookmark(pageId); setStorageMessage('已保存当前页面，不保存筛选值或业务数据。'); }
    } catch { setStorageMessage('浏览器无法保存书签。'); }
  };
  return <aside className="reader-rail" aria-label="分析导航与筛选">
    <nav className="reader-pages" aria-label="分析页面">
      {report.doc.pages.map((item, index) => <button type="button" key={item.id} aria-current={pageId === item.id ? 'page' : undefined} onClick={() => selectPage(item.id)}>
        <span className="reader-page-index">{String(index + 1).padStart(2, '0')}</span><span>{item.name}</span>{bookmark === item.id ? <Bookmark size={13} /> : <ChevronRight size={13} />}
      </button>)}
    </nav>
    {userId && <section className="reader-bookmark">
      <button type="button" onClick={saveBookmark} aria-pressed={bookmark === pageId}><Bookmark size={13} />{bookmark === pageId ? '移除本页书签' : '将本页设为书签'}</button>
      {bookmark && bookmark !== pageId && <button type="button" onClick={() => selectPage(bookmark)}>打开已存书签 <ChevronRight size={13} /></button>}
      <small>{storageMessage || '仅此账号、此浏览器保存页面位置。'}</small>
    </section>}
    <section className="reader-filter-section">
      <div className="reader-section-title"><ListFilter size={15} /><h3>我的页面筛选</h3><span>{filters.length}</span></div>
      <p>条件会叠加在作者筛选上，不改变原始看板。</p>
      <form onSubmit={event => {
        event.preventDefault();
        const next = readerFilter(report.model, fieldKey, value);
        if (!next) { setError(field?.dataType === 'number' ? '请输入有效数字。' : '请选择字段并输入有效值。'); return; }
        addFilter(next); setValue(''); setError('');
      }}>
        <label>选择字段<select value={fieldKey} onChange={event => { setFieldKey(event.target.value); setValue(''); setError(''); }}>
          <option value="">选择要聚焦的字段</option>{fields.map(item => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select></label>
        <label>等于{field?.dataType === 'boolean' ? <select value={value} onChange={event => setValue(event.target.value)}><option value="">选择值</option><option value="true">是</option><option value="false">否</option></select> :
          <input value={value} disabled={!field} type={field?.dataType === 'date' ? 'date' : field?.dataType === 'number' ? 'number' : 'text'} step="any" placeholder="输入精确匹配值" onChange={event => setValue(event.target.value)} />}</label>
        {error && <span className="reader-filter-error" role="alert">{error}</span>}
        <button className="reader-apply" type="submit" disabled={!field || !value.trim()}><Check size={13} />应用到本页</button>
      </form>
      <ul className="reader-filter-list">{filters.map(filter => <li key={filter.id}><span>{filterSources?.[filter.id] && <small>{filterSources[filter.id]} · </small>}{filterText(report.model, filter)}</span><button type="button" aria-label={`移除筛选 ${filterText(report.model, filter)}`} onClick={() => removeFilter(filter.id)}><X size={13} /></button></li>)}</ul>
      {filters.length > 0 && <button type="button" className="reader-clear" onClick={resetFilters}>重置我的页面筛选</button>}
      {context.length > 0 && <div className="reader-jump"><strong>跨页分析上下文</strong>{context.map((filter, index) => <p key={index}>{filterText(report.model, filter)}</p>)}<button type="button" onClick={clearContext}>清除跳转筛选</button></div>}
      {fixed.length > 0 && <details className="reader-fixed"><summary><LockKeyhole size={12} />作者设置的条件 · {fixed.length}</summary>{fixed.map((filter, index) => <p key={index}>{filterText(report.model, filter)}</p>)}</details>}
      <p className="reader-filter-help">图表选中和切片器筛选仍可直接在看板中操作；使用画布上方的筛选条清除。数据权限始终由服务器执行。</p>
    </section>
  </aside>;
}
