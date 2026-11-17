import { useState } from 'react';
import { deriveColumnNames, deriveName } from '../../../shared/naming.ts';
import type { ModelTable } from '../../../shared/types.ts';
import { api } from '../api.ts';
import { Button, Checkbox, Field, Modal, TextInput, toast } from '../ui.tsx';
import { useEditor } from './store.ts';

/** 整张表一起整理，点应用后作为一步修改保存，可以撤销。 */
export function FieldDictionary({ table, onClose }: { table: ModelTable; onClose: () => void }) {
  const [draft, setDraft] = useState(() => structuredClone(table));
  const [busy, setBusy] = useState(false);
  const datasourceId = useEditor((s) => s.datasourceId);
  const patchColumn = (name: string, patch: Partial<ModelTable['columns'][number]>) =>
    setDraft((t) => ({ ...t, columns: t.columns.map((c) => c.name === name ? { ...c, ...patch } : c) }));
  const nameFromComments = async () => {
    setBusy(true);
    try {
      const [tables, meta, common] = await Promise.all([api.tables(datasourceId), api.columns(datasourceId, [draft]), api.commonColumns(datasourceId)]);
      const info = tables.find((t) => t.schema === draft.schema && t.name === draft.name);
      const columns = new Map((meta.columns[`${draft.schema}.${draft.name}`] ?? []).map((c) => [c.name, c]));
      setDraft((t) => {
        const next = t.columns.map((c) => ({ ...c, comment: columns.get(c.name)?.comment ?? c.comment, tech: common.names.includes(c.name.toLowerCase()) || undefined }));
        const labels = deriveColumnNames(next);
        return { ...t, comment: info?.comment ?? t.comment, label: t.label || deriveName(info?.comment ?? t.comment), columns: next.map((c) => ({ ...c, label: c.label || labels.get(c.name) })) };
      });
      toast('已填入还没有起名的表和字段；已有显示名保留', 'success');
    } catch (e: any) { toast(e.message, 'error'); }
    finally { setBusy(false); }
  };
  return <Modal title={`字段整理 · ${table.label || table.name}`} width={1060} onClose={onClose} footer={<>
    <Button loading={busy} onClick={() => void nameFromComments()}>按注释起名</Button><span className="grow" />
    <Button onClick={onClose}>取消</Button><Button variant="primary" onClick={() => {
      useEditor.getState().change((d) => {
        const i = d.model.tables.findIndex((t) => t.id === table.id);
        if (i >= 0) d.model.tables[i] = draft;
      });
      onClose();
    }}>应用</Button>
  </>}>
    <div className="dictionary-head">
      <Field label="表的显示名"><TextInput aria-label="表的显示名" value={draft.label ?? ''} placeholder={draft.name} onChange={(e) => setDraft({ ...draft, label: e.target.value || undefined })} /></Field>
      <Field label="表的说明"><textarea className="input" aria-label="表的说明" rows={2} value={draft.description ?? ''} placeholder={draft.comment || '补充这张表的用途'} onChange={(e) => setDraft({ ...draft, description: e.target.value || undefined })} /></Field>
    </div>
    <p className="muted">{draft.schema}.{draft.name} · 所有修改只存于本工具；隐藏字段不会删除数据库里的字段。</p>
    <div className="dictionary-grid"><table><thead><tr><th>英文原名 / 类型</th><th>显示名</th><th>说明（留空使用库里的注释）</th><th>隐藏</th></tr></thead><tbody>
      {draft.columns.map((c) => <tr key={c.name}>
        <td><b>{c.name}</b><small className="raw-name">{c.dbType}{c.tech ? ' · 技术字段' : ''}</small></td>
        <td><TextInput aria-label={`${c.name}显示名`} value={c.label ?? ''} placeholder={c.name} onChange={(e) => patchColumn(c.name, { label: e.target.value || undefined })} /></td>
        <td><textarea className="input" aria-label={`${c.name}说明`} rows={2} value={c.description ?? ''} placeholder={c.comment || '补充字段含义'} onChange={(e) => patchColumn(c.name, { description: e.target.value || undefined })} /></td>
        <td><Checkbox checked={!!c.hidden} onChange={(hidden) => patchColumn(c.name, { hidden: hidden || undefined })}><span className="sr-only">隐藏 {c.name}</span></Checkbox></td>
      </tr>)}
    </tbody></table></div>
  </Modal>;
}
