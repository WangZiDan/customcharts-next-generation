import { useEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { ModelColumn, ModelTable, TableProfile } from '../../../shared/types.ts';
import { isSensitiveColumn } from '../../../shared/naming.ts';
import { api } from '../api.ts';
import { dimText } from '../visuals/format.ts';
import { useEditor } from './store.ts';

const cache = new Map<string, { at: number; result: Promise<TableProfile> }>();
export const clearFieldSamples = () => cache.clear();
function sample(id: string, table: ModelTable, column: ModelColumn): Promise<TableProfile> {
  const start = Math.max(0, Math.floor(table.columns.findIndex((c) => c.name === column.name) / 300) * 300);
  const names = table.columns.slice(start, start + 300).map((c) => c.name);
  const key = JSON.stringify([id, table.schema, table.name, names]);
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < 5 * 60_000) return hit.result;
  const result = api.profile(id, table, names);
  cache.set(key, { at: Date.now(), result });
  result.catch(() => cache.delete(key));
  if (cache.size > 40) cache.delete(cache.keys().next().value!);
  return result;
}

/** 元信息立即出现；示例值按需读取，绝不写入报表。 */
export function FieldHint({ table, column, children }: { table: ModelTable; column: ModelColumn; children: ReactNode }) {
  const datasourceId = useEditor((s) => s.datasourceId);
  const [at, setAt] = useState<{ left: number; top: number } | null>(null);
  const [state, setState] = useState<{ data?: TableProfile; error?: string }>({});
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sensitive = isSensitiveColumn(column.name, column.comment);
  const hold = () => { if (timer.current) clearTimeout(timer.current); };
  const hide = () => { hold(); timer.current = setTimeout(() => setAt(null), 140); };
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);
  useEffect(() => {
    if (!at || sensitive) return;
    let cancelled = false;
    setState({});
    sample(datasourceId, table, column).then((data) => !cancelled && setState({ data }), (e) => !cancelled && setState({ error: e.message }));
    return () => { cancelled = true; };
  }, [!!at, datasourceId, table.schema, table.name, column.name, sensitive]);
  const profile = state.data?.columns[column.name];
  return <div onMouseEnter={(e) => {
    hold();
    const rect = e.currentTarget.getBoundingClientRect();
    setAt({ left: Math.max(8, Math.min(window.innerWidth - 348, rect.left - 344)), top: Math.max(8, Math.min(window.innerHeight - 430, rect.top)) });
  }} onMouseLeave={hide} onDragStart={() => setAt(null)}>
    {children}
    {at && createPortal(<aside className="field-hint-card" role="tooltip" style={at} onMouseEnter={hold} onMouseLeave={hide}>
      <strong>{column.label || column.name}</strong>
      <div className="field-hint-description">{column.description ?? column.comment ?? '还没有说明，可以在字段整理里补充。'}</div>
      <dl><dt>英文原名</dt><dd>{column.name}</dd><dt>类型</dt><dd>{column.dbType}{column.nullable ? ' · 允许空值' : ''}</dd><dt>所在的表</dt><dd>{table.label || table.name}<small className="raw-name">{table.schema}.{table.name}</small></dd></dl>
      {sensitive || profile?.sensitive ? <p className="muted">敏感字段，不读取示例值。</p> : state.error ? <p className="muted">示例值暂不可用：{state.error}</p> : !profile ? <p className="muted">正在读取示例值…</p> : <>
        <div className="sample-caption">按表的前 1000 行统计（实际 {state.data?.sampled ?? 0} 行）</div>
        <p>空值 {profile.nulls} 个（{profile.n ? (profile.nulls / profile.n * 100).toFixed(1) : '0'}%） · 不同值 {profile.distinct} 个</p>
        {profile.min !== undefined && <p>范围：{dimText(profile.min)} ～ {dimText(profile.max ?? null)}</p>}
        <div className="sample-top">{profile.top.length ? profile.top.map((item, i) => <div key={i}><span>{item.v === '' ? '（空字符串）' : dimText(item.v)}</span><small>{item.k} 次</small></div>) : <span className="muted">没有非空示例值</span>}</div>
      </>}
    </aside>, document.body)}
  </div>;
}
