import { isButtonAction } from '../../../shared/button-action.ts';
import type { ButtonAction, Visual } from '../../../shared/types.ts';
import { updateVisual, useEditor } from './store.ts';

export function ButtonActionEditor({ visual }: { visual: Visual }) {
  const { doc, model } = useEditor();
  const action: ButtonAction = isButtonAction(visual.buttonAction) ? visual.buttonAction : { kind: 'navigate', pageId: '', label: '查看详情', carry: [], icon: 'arrow' };
  const write = (patch: Partial<ButtonAction>) => updateVisual(visual.id, v => { v.buttonAction = { ...action, ...patch }; });
  const fields = model.tables.flatMap(t => t.columns.filter(c => c.dataType !== 'other').map(c => ({ ref: { table: t.id, column: c.name }, type: c.dataType, label: (t.label || t.name) + ' / ' + (c.label || c.name) })));
  const key = (f: { table: string; column: string }) => JSON.stringify(f);
  const carry = action.carry[0];
  return <div className="pane-section" style={{ display: 'grid', gap: 12, padding: 12 }}>
    <label>按钮文字<input aria-label="按钮文字" value={action.label} maxLength={120} onChange={e => write({ label: e.target.value })} /></label>
    <label>目标页面<select aria-label="按钮目标页面" value={action.pageId} onChange={e => write({ pageId: e.target.value })}><option value="">选择同看板页面</option>{doc.pages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <label>图标<select aria-label="按钮图标" value={action.icon ?? 'none'} onChange={e => write({ icon: e.target.value as 'arrow' | 'none' })}><option value="none">无</option><option value="arrow">向右箭头</option></select></label>
    <label>背景<input aria-label="按钮背景" type="color" value={action.background ?? '#2563eb'} onChange={e => write({ background: e.target.value })}/></label>
    <label>文字颜色<input aria-label="按钮文字颜色" type="color" value={action.color ?? '#ffffff'} onChange={e => write({ color: e.target.value })}/></label>
    <label>字号<input aria-label="按钮字号" type="number" min={12} max={40} value={action.fontSize ?? 14} onChange={e => write({ fontSize: Number(e.target.value) })}/></label>
    <label>传递当前唯一筛选值<select aria-label="按钮参数来源" value={carry ? key(carry.source) : ''} onChange={e => { const f = fields.find(f => key(f.ref) === e.target.value); write({ carry: f ? [{ source: f.ref, target: f.ref }] : [] }); }}><option value="">不传递参数</option>{fields.map(f => <option key={key(f.ref)} value={key(f.ref)}>{f.label}</option>)}</select></label>
    {carry && <label>目标字段<select aria-label="按钮参数目标" value={key(carry.target)} onChange={e => { const f = fields.find(f => key(f.ref) === e.target.value); if (f) write({ carry: [{ ...carry, target: f.ref }] }); }}>{fields.filter(f => f.type === fields.find(x => key(x.ref) === key(carry.source))?.type).map(f => <option key={key(f.ref)} value={key(f.ref)}>{f.label}</option>)}</select></label>}
    <p className="fmt-note">仅跳转同看板内有权限的页面。参数需要当前切片器、点选或页面筛选提供一个未分组的唯一值；为空、多选、冲突或字段失效时阻止跳转。设计时点击只选中组件；进入预览后点击测试参数与跳转。</p>
  </div>;
}
