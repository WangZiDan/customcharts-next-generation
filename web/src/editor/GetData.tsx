// 「获取数据」：从数据源里挑表和视图加进模型；以及「数据」视图里的表预览。
import { useEffect, useMemo, useState } from 'react';
import { CircleAlert, Search, Table2, View } from 'lucide-react';
import type { Cell, DbColumnInfo, DbForeignKey, DbTableInfo, ModelTable, Relationship } from '../../../shared/types.ts';
import { deriveColumnNames, deriveName } from '../../../shared/naming.ts';
import { api } from '../api.ts';
import { Button, Checkbox, Empty, Modal, Spinner, cx, toast } from '../ui.tsx';
import { dimText } from '../visuals/format.ts';
import { TypeIcon } from './FieldsPane.tsx';
import { addTables, uid, useEditor } from './store.ts';

const keyOf = (t: { schema: string; name: string }) => `${t.schema}.${t.name}`;

export function PreviewGrid({ columns, rows, types }: { columns: string[]; rows: Cell[][]; types?: Record<string, DbColumnInfo & { label?: string }> }) {
  return (
    <div className="preview-grid">
      <table>
        <thead>
          <tr>
            {columns.map((c) => (
              <th key={c} title={types?.[c]?.comment}>
                <span className="th-name">{types?.[c]?.label || deriveName(types?.[c]?.comment) || c}</span>
                {(types?.[c]?.label || deriveName(types?.[c]?.comment)) && <small className="raw-name">{c}</small>}
                {types?.[c] && <span className="th-type">{types[c]!.dbType}</span>}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              {r.map((v, j) => (
                <td key={j} className={cx(typeof v === 'number' && 'num', v === null && 'null')}>
                  {v === null ? 'null' : dimText(v)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function usePreview(datasourceId: string, table: { schema: string; name: string } | null, limit: number) {
  const [state, setState] = useState<{ loading: boolean; error?: string; columns: string[]; rows: Cell[][] }>({ loading: false, columns: [], rows: [] });
  const key = table ? keyOf(table) : '';
  useEffect(() => {
    if (!table) return;
    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: undefined }));
    api.preview(datasourceId, table, limit).then(
      (d) => !cancelled && setState({ loading: false, columns: d.columns, rows: d.rows }),
      (e) => !cancelled && setState({ loading: false, error: e.message, columns: [], rows: [] }),
    );
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datasourceId, key, limit]);
  return state;
}

/** 新表在模型视图里的初始位置：接在已有的表后面，按四列排开 */
function place(existing: ModelTable[], incoming: ModelTable[]): void {
  const heights = [0, 0, 0, 0];
  const colW = 300;
  for (const t of existing) {
    const c = Math.max(0, Math.min(3, Math.round((t.x - 40) / colW)));
    heights[c] = Math.max(heights[c]!, t.y + 64 + Math.min(t.columns.length, 12) * 26);
  }
  for (const t of incoming) {
    let c = 0;
    for (let i = 1; i < 4; i++) if (heights[i]! < heights[c]!) c = i;
    t.x = 40 + c * colW;
    t.y = heights[c]! + 40;
    heights[c] = t.y + 64 + Math.min(t.columns.length, 12) * 26;
  }
}

export function relationshipsFromKeys(tables: ModelTable[], fks: DbForeignKey[]): Relationship[] {
  const byName = new Map(tables.map((t) => [keyOf(t), t]));
  const out: Relationship[] = [];
  for (const fk of fks) {
    const from = byName.get(`${fk.schema}.${fk.table}`);
    const to = byName.get(`${fk.refSchema}.${fk.refTable}`);
    if (!from || !to || from.id === to.id) continue;
    if (!from.columns.some((c) => c.name === fk.column) || !to.columns.some((c) => c.name === fk.refColumn)) continue;
    out.push({ id: uid('rel'), fromTable: from.id, fromColumn: fk.column, fromCard: 'many', toTable: to.id, toColumn: fk.refColumn, toCard: 'one', active: true });
  }
  return out;
}

export function GetDataDialog({ onClose }: { onClose: () => void }) {
  const datasourceId = useEditor((s) => s.datasourceId);
  const datasourceName = useEditor((s) => s.datasourceName);
  const model = useEditor((s) => s.model);
  const [list, setList] = useState<DbTableInfo[] | null>(null);
  const [error, setError] = useState('');
  const [q, setQ] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [focus, setFocus] = useState<DbTableInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const preview = usePreview(datasourceId, focus, 50);

  useEffect(() => {
    api.tables(datasourceId).then(setList, (e) => setError(e.message));
  }, [datasourceId]);

  const existing = useMemo(() => new Set(model.tables.map(keyOf)), [model.tables]);
  const groups = useMemo(() => {
    const needle = q.trim().toLowerCase();
    const m = new Map<string, DbTableInfo[]>();
    for (const t of list ?? []) {
      if (needle && !`${t.schema}.${t.name} ${t.label ?? ''} ${t.description ?? ''} ${deriveName(t.comment) ?? ''} ${t.comment ?? ''}`.toLowerCase().includes(needle)) continue;
      const g = m.get(t.schema);
      if (g) g.push(t);
      else m.set(t.schema, [t]);
    }
    return [...m.entries()];
  }, [list, q]);

  const load = async () => {
    const chosen = (list ?? []).filter((t) => picked.has(keyOf(t)));
    setLoading(true);
    try {
      const [{ columns, foreignKeys }, common] = await Promise.all([
        api.columns(datasourceId, [...chosen, ...model.tables.map((t) => ({ schema: t.schema, name: t.name }))]),
        api.commonColumns(datasourceId).catch(() => ({ names: [] as string[] })),
      ]);
      const tech = new Set(common.names);
      const tables: ModelTable[] = chosen.map((t) => {
        const cols = columns[keyOf(t)] ?? [];
        const labels = deriveColumnNames(cols);
        return {
        id: uid('t'),
        schema: t.schema,
        name: t.name,
        kind: t.kind,
        label: t.label || deriveName(t.comment),
        description: t.description,
        comment: t.comment,
        columns: cols.map((c) => ({ ...c, label: c.label || labels.get(c.name), tech: tech.has(c.name.toLowerCase()) || undefined })),
        x: 0,
        y: 0,
        estRows: t.estRows,
      }; });
      const empty = tables.filter((t) => !t.columns.length);
      if (empty.length) toast(`有 ${empty.length} 张表没有读到字段，已跳过`, 'error');
      const usable = tables.filter((t) => t.columns.length);
      place(model.tables, usable);
      const rels = relationshipsFromKeys([...model.tables, ...usable], foreignKeys);
      addTables(usable, rels);
      if (rels.length) toast(`已加入 ${usable.length} 张表，并按数据库里的外键自动连了线`, 'success');
      else toast(`已加入 ${usable.length} 张表`, 'success');
      useEditor.getState().set({ view: 'model' });
      onClose();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <Modal
      title={`获取数据 · ${datasourceName}`}
      onClose={onClose}
      width={1040}
      bodyClass="flush"
      footer={
        <>
          <span className="muted grow">{picked.size ? `已选 ${picked.size} 张` : '勾选要用到的表和视图，可以多选'}</span>
          <Button onClick={onClose}>取消</Button>
          <Button variant="primary" onClick={load} loading={loading} disabled={!picked.size}>
            加载
          </Button>
        </>
      }
    >
      <div className="navigator">
        <div className="nav-list">
          <div className="pane-search">
            <Search size={13} />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="搜索表或视图" autoFocus />
          </div>
          <div className="nav-scroll">
            {error && (
              <div className="banner error" style={{ margin: 10 }}>
                <CircleAlert size={14} />
                <span>{error}</span>
              </div>
            )}
            {!list && !error && (
              <div className="page-loading">
                <Spinner />
              </div>
            )}
            {list && !groups.length && <div className="pane-empty">没有找到表</div>}
            {groups.map(([schema, tables]) => (
              <div key={schema}>
                <div className="nav-schema">
                  {schema} <span>{tables.length}</span>
                </div>
                {tables.map((t) => {
                  const k = keyOf(t);
                  const added = existing.has(k);
                  return (
                    <div key={k} className={cx('nav-item', focus && keyOf(focus) === k && 'active')} onClick={() => setFocus(t)}>
                      <span onClick={(e) => e.stopPropagation()}>
                        <Checkbox
                          checked={added || picked.has(k)}
                          onChange={(on) => {
                            if (added) return;
                            setPicked((s) => {
                              const n = new Set(s);
                              if (on) n.add(k);
                              else n.delete(k);
                              return n;
                            });
                            setFocus(t);
                          }}
                        />
                      </span>
                      {t.kind === 'view' ? <View size={14} /> : <Table2 size={14} />}
                      <span className="ellipsis grow" title={t.description || t.comment}>{t.label || deriveName(t.comment) || t.name}{(t.label || deriveName(t.comment)) && <small className="raw-name">{t.name}</small>}</span>
                      {added ? <span className="tag">已添加</span> : t.estRows !== null && t.estRows >= 0 ? <span className="nav-rows">{t.estRows >= 10000 ? `${(t.estRows / 10000).toFixed(1)} 万行` : `${t.estRows} 行`}</span> : null}
                    </div>
                  );
                })}
              </div>
            ))}
          </div>
        </div>
        <div className="nav-preview">
          {!focus ? (
            <Empty icon={<Table2 size={24} />} title="点左边的表可以先预览数据">
              勾选后点「加载」，表会出现在模型视图里，再用连线把它们关联起来。
            </Empty>
          ) : (
            <>
              <div className="nav-preview-head">
                <b>
                  {deriveName(focus.comment) || focus.name}
                </b>
                <small className="muted">{focus.schema}.{focus.name}</small>
                <span className="muted">{focus.kind === 'view' ? '视图' : '表'} · 预览前 50 行</span>
                {preview.loading && <Spinner size={13} />}
              </div>
              {focus.comment && <div className="table-description">{focus.comment}</div>}
              {preview.error ? (
                <div className="banner error" style={{ margin: 12 }}>
                  <CircleAlert size={14} />
                  <span>{preview.error}</span>
                </div>
              ) : (
                <PreviewGrid columns={preview.columns} rows={preview.rows} />
              )}
            </>
          )}
        </div>
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------ 「数据」视图
export function DataView() {
  const datasourceId = useEditor((s) => s.datasourceId);
  const tables = useEditor((s) => s.model.tables);
  const [activeId, setActiveId] = useState<string | null>(null);
  const active = tables.find((t) => t.id === activeId) ?? tables[0] ?? null;
  const preview = usePreview(datasourceId, active, 200);
  const types = useMemo(() => Object.fromEntries((active?.columns ?? []).map((c) => [c.name, c])), [active]);

  if (!tables.length) {
    return (
      <div className="data-view">
        <Empty icon={<Table2 size={24} />} title="模型里还没有表">
          到「模型」视图点「添加表」。
        </Empty>
      </div>
    );
  }
  return (
    <div className="data-view">
      <div className="data-tables">
        <div className="pane-head">
          <span>表</span>
        </div>
        <div className="pane-scroll">
          {tables.map((t) => (
            <button key={t.id} type="button" className={cx('data-table-item', active?.id === t.id && 'active')} onClick={() => setActiveId(t.id)}>
              {t.kind === 'view' ? <View size={14} /> : <Table2 size={14} />}
              <span className="ellipsis grow">{t.label || t.name}</span>
            </button>
          ))}
        </div>
      </div>
      <div className="data-main">
        <div className="nav-preview-head">
          <b>{active ? `${active.schema}.${active.name}` : ''}</b>
          <span className="muted">
            {active?.columns.length} 列 · 预览前 200 行（只读）
          </span>
          {preview.loading && <Spinner size={13} />}
          <span className="grow" />
          <span className="data-legend">
            {(['number', 'string', 'date', 'boolean'] as const).map((d) => (
              <span key={d}>
                <TypeIcon dataType={d} />
                {{ number: '数字', string: '文本', date: '日期', boolean: '是/否' }[d]}
              </span>
            ))}
          </span>
        </div>
        {preview.error ? (
          <div className="banner error" style={{ margin: 12 }}>
            <CircleAlert size={14} />
            <span>{preview.error}</span>
          </div>
        ) : (
          <PreviewGrid columns={preview.columns} rows={preview.rows} types={types} />
        )}
      </div>
    </div>
  );
}
