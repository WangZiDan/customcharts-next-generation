import { useEffect, useId, useState } from 'react';
import '../styles/button-action-editor.css';
import { api } from '../api.ts';
import type { PublishedMenu } from '../../../shared/publications.ts';
import { externalLink } from '../../../shared/external-link.ts';
import { isButtonAction } from '../../../shared/button-action.ts';
import type { ButtonAction, ButtonAppearance, Visual } from '../../../shared/types.ts';
import { updateVisual, useEditor } from './store.ts';

export function ButtonActionEditor({ visual }: { visual: Visual }) {
  const { doc, model, pageId, reportId } = useEditor();
  const action: ButtonAction = isButtonAction(visual.buttonAction) ? visual.buttonAction : { kind: 'navigate', pageId: '', label: '查看详情', carry: [], icon: 'arrow' };
  const [catalog, setCatalog] = useState<PublishedMenu[]>([]), [catalogError, setCatalogError] = useState(false);
  useEffect(() => { if (action.kind !== 'reportLink') return; let active = true; api.publications().then(index => { if (active) { setCatalog(index.menus.filter(item => item.reportId !== reportId)); setCatalogError(false); } }).catch(() => { if (active) setCatalogError(true); }); return () => { active = false; }; }, [reportId, action.kind]);
  const [parameterTargets,setParameterTargets]=useState<Awaited<ReturnType<typeof api.parameterTargets>>>([]);
  useEffect(()=>{if(action.kind!=='reportParameter')return;let active=true;api.parameterTargets(reportId).then(items=>{if(active)setParameterTargets(items);}).catch(()=>{if(active)setParameterTargets([]);});return()=>{active=false;};},[reportId,action.kind]);
  const sourceSlicers=doc.pages.find(p=>p.id===pageId)?.visuals.filter(v=>v.type==='slicer'&&v.wells.axis?.length===1&&v.wells.axis[0]?.field)??[];
  const selectedSource=action.kind==='reportParameter'?sourceSlicers.find(v=>v.id===action.sourceVisualId)?.wells.axis?.[0]?.field:undefined;
  const sourceType=selectedSource?model.tables.find(t=>t.id===selectedSource.table)?.columns.find(c=>c.name===selectedSource.column)?.dataType:undefined;
  const receiverOptions = parameterTargets.filter(t => t.type === sourceType).map(t => ({
    value: JSON.stringify([t.reportId, t.pageId]),
    label: `${t.name} / ${t.field.column} (${t.type})`,
  }));
  const receiverValue = action.kind === 'reportParameter' ? JSON.stringify([action.reportId, action.pageId]) : undefined;
  const selectedReceiver = receiverOptions.find(option => option.value === receiverValue);
  const receiverDescriptionId = useId();
  const tables = doc.pages.find(p => p.id === pageId)?.visuals.filter(v => v.type === "table") ?? [];
  const setAction = (next: ButtonAction) => updateVisual(visual.id, v => { v.buttonAction = next; });
  const write = (patch: Partial<ButtonAppearance>) => setAction({ ...action, ...patch });
  const fields = model.tables.flatMap(t => t.columns.filter(c => c.dataType !== 'other' && (action.kind !== 'applyPageFilter' || !c.hidden)).map(c => ({ ref: { table: t.id, column: c.name }, type: c.dataType, label: (t.label || t.name) + ' / ' + (c.label || c.name) })));
  const key = (f: { table: string; column: string }) => JSON.stringify(f);
  const carry = action.kind === "navigate" || action.kind === "applyPageFilter" ? action.carry[0] : undefined;
  return <div className="pane-section button-action-editor">
    <label>点击动作<select aria-label="按钮点击动作" value={action.kind} onChange={e => {
      const { label, icon, background, color, fontSize } = action;
      const appearance = { label, icon, background, color, fontSize };
      if (e.target.value === 'reportParameter') {
        setAction({ ...appearance, kind: 'reportParameter', sourceVisualId: '', reportId: '', pageId: '' });
        return;
      }
      setAction(e.target.value === 'applyPageFilter' ? { ...appearance, kind:'applyPageFilter', carry:[] } : e.target.value === 'refreshPageData' ? { ...appearance, kind: 'refreshPageData' } : e.target.value === 'resetPageFilters' ? { ...appearance, kind: 'resetPageFilters' } : e.target.value === 'reportLink' ? { ...appearance, kind: 'reportLink', reportId: '' } : e.target.value === 'externalLink' ? { ...appearance, kind: 'externalLink', url: '' } : e.target.value === 'exportPdf' ? { ...appearance, kind: 'exportPdf' } : e.target.value === 'exportExcel' ? { ...appearance, kind: 'exportExcel', targetVisualId: '' } : e.target.value === 'dialog' ? { ...appearance, kind: 'dialog', title: '数据口径说明', body: '' } : { ...appearance, kind: 'navigate', pageId: '', carry: [] });
    }}><option value="applyPageFilter">应用本页筛选（当前唯一值）</option><option value="refreshPageData">本页数据回源刷新</option><option value="resetPageFilters">重置本页临时筛选</option><option value="reportParameter">跨看板传递单个授权键</option><option value="reportLink">跳转其他已发布看板（无参数）</option><option value="externalLink">外部 HTTPS 链接（无参数）</option><option value="navigate">跳转同看板页面</option><option value="dialog">打开文字弹窗</option><option value="exportExcel">导出同页明细表 Excel</option><option value="exportPdf">导出授权整份 PDF（已保存筛选）</option></select></label>
    <label>按钮文字<input aria-label="按钮文字" value={action.label} maxLength={120} onChange={e => write({ label: e.target.value })} /></label>
    {action.kind === 'reportParameter' && <>
      <label>源切片器<select aria-label="跨看板参数来源" value={action.sourceVisualId} onChange={e=>setAction({...action,sourceVisualId:e.target.value,reportId:'',pageId:''})}><option value="">选择当前页单字段切片器</option>{sourceSlicers.map(v=><option key={v.id} value={v.id}>{v.format?.title?.text||v.id}</option>)}</select></label>
      <label>已发布受理页
        <select aria-label="跨看板参数目标" aria-describedby={selectedReceiver ? receiverDescriptionId : undefined}
          value={receiverValue} onChange={e => {
            const [reportId, pageId] = JSON.parse(e.target.value) as [string, string];
            setAction({ ...action, reportId, pageId });
          }}>
          <option value={'["",""]'}>选择同数据源、已授权受理页</option>
          {receiverOptions.map(option => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        {selectedReceiver && <small className="button-action-receiver" id={receiverDescriptionId}>{selectedReceiver.label}</small>}
      </label>
      <p className="fmt-note">仅发布阅读，唯一未分组数值/文字键。源必须已发布；目标作者须先声明受理字段并发布。服务器重新验证源值与双方权限；不写URL或存储。复杂/多值筛选、跨数据源、预览、失效上下文均阻止。当前首版受理模式不提供导出或连续跨看板转发。</p>
    </>}
    {action.kind === "navigate" && <label>目标页面<select aria-label="按钮目标页面" value={action.pageId} onChange={e => setAction({ ...action, pageId: e.target.value })}><option value="">选择同看板页面</option>{doc.pages.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select></label>}
    <label>图标<select aria-label="按钮图标" value={action.icon ?? 'none'} onChange={e => write({ icon: e.target.value as 'arrow' | 'none' })}><option value="none">无</option><option value="arrow">向右箭头</option></select></label>
    <div className="button-action-colors">
      <label>背景<input aria-label="按钮背景" type="color" value={action.background ?? '#2563eb'} onChange={e => write({ background: e.target.value })}/></label>
      <label>文字颜色<input aria-label="按钮文字颜色" type="color" value={action.color ?? '#ffffff'} onChange={e => write({ color: e.target.value })}/></label>
    </div>
    <label>字号<input aria-label="按钮字号" type="number" min={12} max={40} value={action.fontSize ?? 14} onChange={e => write({ fontSize: Number(e.target.value) })}/></label>
    {(action.kind === "navigate" || action.kind === "applyPageFilter") && <label>传递当前唯一筛选值<select aria-label="按钮参数来源" value={carry ? key(carry.source) : ''} onChange={e => { const f = fields.find(f => key(f.ref) === e.target.value); setAction({ ...action, carry: f ? [{ source: f.ref, target: f.ref }] : [] }); }}><option value="">不传递参数</option>{fields.map(f => <option key={key(f.ref)} value={key(f.ref)}>{f.label}</option>)}</select></label>}
    {(action.kind === "navigate" || action.kind === "applyPageFilter") && carry && <label>目标字段<select aria-label="按钮参数目标" value={key(carry.target)} onChange={e => { const f = fields.find(f => key(f.ref) === e.target.value); if (f) setAction({ ...action, carry: [{ ...carry, target: f.ref }] }); }}>{fields.filter(f => f.type === fields.find(x => key(x.ref) === key(carry.source))?.type).map(f => <option key={key(f.ref)} value={key(f.ref)}>{f.label}</option>)}</select></label>}
    {action.kind === 'exportExcel' && <>
      <label>目标明细表<select aria-label="Excel 目标明细表" value={action.targetVisualId} onChange={e => setAction({ ...action, targetVisualId: e.target.value })}><option value="">选择当前页明细表</option>{tables.map(table => <option key={table.id} value={table.id}>{table.format?.title?.text || table.id}</option>)}</select></label>
      <p className="fmt-note">仅已发布查看页且当前用户有导出权限时可下载。使用目标表的当前筛选/跳转上下文和服务端权限，最多 10 万行；不是整库导出。设计与预览不下载。目标被删除、跨页或权限失效时停止。</p>
    </>}
    {action.kind === 'applyPageFilter' && <p className="fmt-note">仅发布阅读显式点击生效，不跳页。把当前唯一非空raw等值映射到同类型、同表或关联表的授权目标字段；条件与固定/权限相交，不能绕过权限。空值、多选、冲突或字段失效时不执行。条件显示按钮来源，可移除或恢复本页默认；不会改默认、保存配置或其他页。无常量/表达式/API。</p>}
    {action.kind === 'refreshPageData' && <p className="fmt-note">仅发布阅读生效。当前页保持筛选并申请独立服务器回源代次，数据查询仍受权限和并发限制；每账号至少10秒一次。不会清其他用户缓存。代次30分钟有效，过期需重新点击；首版只支持单服务实例。顶栏刷新仍为普通缓存刷新。</p>}
    {action.kind === 'resetPageFilters'  && <p className="fmt-note">仅发布阅读可用。清除当前页临时筛选、跳转参数、图表点选及下钻，切片器恢复作者保存的默认值。不清除固定筛选或权限，不影响其他页面，不强制刷新数据缓存。</p>}
    {action.kind === 'reportLink'  && <>
      <label>目标已发布看板<select aria-label="目标已发布看板" value={catalog.some(item => item.reportId === action.reportId) ? action.reportId : ''} onChange={e => setAction({ ...action, reportId: e.target.value })}><option value="">选择当前可访问的已发布看板</option>{catalog.map(item => <option key={item.reportId} value={item.reportId}>{item.name}</option>)}</select></label>
      <p className="fmt-note">{catalogError ? '无法加载授权目录，请重新打开属性面板。' : '仅发布阅读可跳转，设计/预览不跳转。'} 不传递当前页面、筛选、行数据或参数；每次点击重新验证目标权限，撤销权限/取消发布即停止。</p>
    </>}
    {action.kind === 'externalLink'  && <>
      <label>静态 HTTPS 地址<input aria-label="外部 HTTPS 地址" value={action.url} maxLength={2048} placeholder="https://docs.example.invalid/guide" onChange={e => setAction({ ...action, url: e.target.value })}/></label>
      <p className="fmt-note">{externalLink(action.url) ? '有效静态链接；查看或预览时须确认目的地后打开。' : '请输入绝对 HTTPS 公共域名及简单路径。'} 不接受查询参数、锚点、IP、本地域名、端口、凭据或动态占位符。不传递任何看板数据。无法保证域名解析或后续重定向目的地；请只配置可信网站。</p>
    </>}
    {action.kind === 'exportPdf'  && <p className="fmt-note">仅已发布且有导出权限时可用。重新渲染当前用户获准的整份看板，按原始布局与已保存筛选；不包含当前临时切片器、跳转筛选或下钻。下载前重新检查发布版本及权限；失效即取消。</p>}
    {action.kind === 'dialog' && <>
      <label>弹窗标题<input aria-label="弹窗标题" value={action.title} maxLength={120} onChange={e => setAction({ ...action, title: e.target.value })}/></label>
      <label>弹窗正文<textarea aria-label="弹窗正文" value={action.body} maxLength={6000} rows={8} onChange={e => setAction({ ...action, body: e.target.value })}/></label>
      <p className="fmt-note">仅显示纯文字，不执行 HTML、脚本或网络请求。正文最多 6,000 字符。预览/查看时支持 Enter 打开、Escape 或关闭按钮返回。</p>
    </>}
    {action.kind === 'navigate' && <p className="fmt-note">仅跳转同看板内有权限的页面。参数需要当前切片器、点选或页面筛选提供一个未分组的唯一值；为空、多选、冲突或字段失效时阻止跳转。设计时点击只选中组件；进入预览后点击测试参数与跳转。</p>}
  </div>;
}
