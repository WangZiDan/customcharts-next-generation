import { resolvePageFilter } from '../../../shared/page-button-filter.ts';
import { externalLink } from '../../../shared/external-link.ts';
import { buttonExportContext } from '../export/button-excel.ts';
import { useEffect, useRef, useState } from 'react';
import { ButtonDialog } from './ButtonDialog.tsx';
import { ArrowRight } from 'lucide-react';
import type { Visual } from '../../../shared/types.ts';
import { isButtonAction, resolveButtonAction } from '../../../shared/button-action.ts';
import { useHost } from './host.tsx';
import { toast } from '../ui.tsx';

export function ActionButton({ visual }: { visual: Visual }) {
  const host = useHost(), action = isButtonAction(visual.buttonAction) ? visual.buttonAction : undefined;
  const [open, setOpen] = useState<HTMLButtonElement | null>(null);
  const [exporting, setExporting] = useState(false), pending = useRef(false), alive = useRef(true);
  const latest = useRef({ host, action }); latest.current = { host, action };
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  let excelReady = false, excelError = '';
  if (action?.kind === 'exportExcel') {
    try { buttonExportContext(host, action.targetVisualId); excelReady = true; }
    catch (error) { excelError = error instanceof Error ? error.message : '目标表不可用'; }
  }
  const exportExcel = async () => {
    if (action?.kind !== 'exportExcel' || pending.current) return;
    if (!excelReady) { toast(excelError, 'error'); return; }
    pending.current = true; setExporting(true);
    try {
    const initial = buttonExportContext(host, action.targetVisualId);
    const isCurrent = () => {
      const current = latest.current;
      if (!alive.current || current.action?.kind !== 'exportExcel' || current.action.targetVisualId !== action.targetVisualId) return false;
      try { return buttonExportContext(current.host, action.targetVisualId).key === initial.key; } catch { return false; }
    };
      const { exportTableButton } = await import('../export/excel.ts');
      await exportTableButton(host, action.targetVisualId, isCurrent);
    } catch (error) { if (alive.current) toast(error instanceof Error ? error.message : '导出失败，请重试', 'error'); }
    finally { pending.current = false; if (alive.current) setExporting(false); }
  };
  const pdfReady = action?.kind === 'exportPdf' && host.mode === 'published' && !host.editable && host.canExport;
  const exportPdf = async () => {
    if (pending.current || !pdfReady) { if (!pdfReady) toast('仅已发布且有导出权限时可用', 'error'); return; }
    pending.current=true;setExporting(true);
    const isCurrent=()=>alive.current && latest.current.action?.kind==='exportPdf' && latest.current.host.mode==='published' && !latest.current.host.editable && latest.current.host.canExport && latest.current.host.reportId===host.reportId && latest.current.host.pageId===host.pageId;
    try { await (await import('../export/button-pdf.ts')).exportPdfButton(host,visual.id,isCurrent); }
    catch(error) { if(alive.current) toast(error instanceof Error ? error.message : 'PDF 导出失败','error'); }
    finally {pending.current=false;if(alive.current)setExporting(false);}
  };
  const refreshReady = action?.kind === 'refreshPageData' && host.mode === 'published' && !host.editable && !!host.refreshPageData;
  const refreshing = refreshReady && (!!host.refreshBusy || !!host.refreshCooldown);
  const resetReady = action?.kind === 'resetPageFilters' && host.mode === 'published' && !host.editable && !!host.resetPageFilters;
  const reportReady = action?.kind === 'reportLink' && host.mode === 'published' && !host.editable && !!host.gotoReport && !!action.reportId && action.reportId !== host.reportId;
  const followReport = async () => {
    if (!reportReady || action?.kind !== 'reportLink' || pending.current) return;
    pending.current = true; setExporting(true);
    const isCurrent = () => alive.current && latest.current.action?.kind === 'reportLink' && latest.current.action.reportId === action.reportId && latest.current.host.mode === 'published' && !latest.current.host.editable && latest.current.host.reportId === host.reportId && latest.current.host.pageId === host.pageId;
    try { await (await import('./report-link.ts')).followReportLink(host, action.reportId, isCurrent); }
    catch (error) { if (alive.current) toast(error instanceof Error ? error.message : '目标看板不可用', 'error'); }
    finally { pending.current = false; if (alive.current) setExporting(false); }
  };
  const parameterReady=action?.kind==='reportParameter'&&host.mode==='published'&&!host.editable&&!host.readOnlyPreview&&!host.navigationContext&&!!host.gotoReport;
  const followParameter=async()=>{
    if(!parameterReady||pending.current)return;pending.current=true;setExporting(true);
    const identity=JSON.stringify([action,host.reportId,host.pageId,host.reportFilters,host.pageFilters,host.extraFor(visual.id)]);
    try {const module=await import('./parameter-transfer.ts');await module.followReportParameter(host,visual,()=>alive.current&&JSON.stringify([latest.current.action,latest.current.host.reportId,latest.current.host.pageId,latest.current.host.reportFilters,latest.current.host.pageFilters,latest.current.host.extraFor(visual.id)])===identity);}
    catch(error){if(alive.current)toast(error instanceof Error?error.message:'跳转失败','error');}
    finally{pending.current=false;if(alive.current)setExporting(false);}
  };
  const link = action?.kind === 'externalLink' ? externalLink(action.url) : null;
  const dialog = action?.kind === "dialog" ? action : undefined;
  const result = resolveButtonAction(action, host.model, host.pageIds ?? [], [...host.reportFilters, ...host.pageFilters, ...visual.filters, ...host.extraFor(visual.id)]);
  const filterResult = action?.kind === 'applyPageFilter' ? resolvePageFilter(action,host.model,[...host.reportFilters,...host.pageFilters,...visual.filters,...host.extraFor(visual.id)],visual.id) : null;
  const filterReady = !!filterResult?.ok && host.mode==='published' && !host.editable && !!host.applyPageFilter;
  const available = !host.readOnlyPreview && (parameterReady || filterReady || refreshReady || resetReady || reportReady || pdfReady || excelReady || !!dialog || !!link || (result.ok && !!host.gotoPage));
  const hex = (value: string | undefined, fallback: string) => value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  return <div style={{ height: '100%', padding: 6, boxSizing: 'border-box' }} data-export-state="ready">
    <button type="button" className="visual-action-button" aria-disabled={!available || exporting || refreshing} disabled={exporting || refreshing} aria-busy={exporting || !!host.refreshBusy} aria-haspopup={dialog || link ? "dialog" : undefined} aria-expanded={dialog || link ? !!open : undefined}
      title={host.readOnlyPreview ? '设备预览不执行按钮动作' : host.editable ? '设计时点击只选择组件；请进入预览测试跳转和参数。' : action?.kind === 'reportParameter' ? '服务器验证唯一授权键后打开明确受理页，不写URL' : action?.kind === 'applyPageFilter' ? filterResult?.ok ? '点击把当前唯一值映射为本页临时筛选，不跳转页面' : filterResult?.error : action?.kind === 'refreshPageData' ? '本页回源刷新：保留筛选，数据仍按权限查询' : action?.kind === 'resetPageFilters' ? '重置本页临时筛选并恢复切片器默认值；保留固定筛选与权限' : action?.kind === 'reportLink' ? '跳转其他已发布看板；重新检查权限，不传递参数' : action?.kind === 'exportExcel' ? (excelReady ? '导出目标明细表的当前授权数据' : excelError) : action?.kind === 'exportPdf' ? '导出授权整份 PDF，使用已保存筛选；下载前复核权限' : action?.kind === 'externalLink' ? (link ? '外部网站：' + link.hostname : '外部链接无效：仅静态 HTTPS 公共域名与简单路径') : dialog ? '打开说明弹窗' : result.ok ? '跳转到看板内页面' : result.error}
      style={{ width: '100%', height: '100%', border: '1px solid transparent', borderRadius: 6, display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', cursor: 'pointer',
        background: hex(action?.background, '#2563eb'), color: hex(action?.color, '#ffffff'), fontSize: Math.max(12, Math.min(40, Number(action?.fontSize) || 14)), opacity: available ? 1 : 0.65 }}
      onClick={e => {
        if (host.editable || host.readOnlyPreview) return;
        e.stopPropagation();
        if (action?.kind === 'reportParameter') {void followParameter();return;}
        if (action?.kind === 'applyPageFilter') { if(filterReady && filterResult?.ok) host.applyPageFilter?.(visual.id,filterResult.filters); else if(filterResult && !filterResult.ok) toast(filterResult.error); return; }
        if (action?.kind === 'refreshPageData') { if(refreshReady && !refreshing) void host.refreshPageData?.(visual.id).catch(error => { if(alive.current) toast(error instanceof Error ? error.message : '回源刷新失败', 'error'); }); return; }
        if (action?.kind === 'resetPageFilters') { if (resetReady) host.resetPageFilters?.(); return; }
        if (action?.kind === 'reportLink') { void followReport(); return; }
        if (action?.kind === 'exportPdf') { void exportPdf(); return; }
        if (action?.kind === 'exportExcel') { void exportExcel(); return; }
        if (action?.kind === 'externalLink') { if (link) setOpen(e.currentTarget); else toast('外部链接无效'); return; }
        if (dialog) { setOpen(e.currentTarget); return; }
        if (!result.ok) { toast(result.error); return; }
        host.gotoPage?.(result.pageId, result.filters);
      }}>
      <span>{refreshReady && host.refreshBusy ? '正在申请回源…' : refreshReady && host.refreshCooldown ? `${host.refreshCooldown}秒后可再次回源` : refreshReady && host.refreshExpired ? '回源已过期 · 重新刷新' : exporting ? (['reportLink','reportParameter'].includes(action?.kind??'') ? '正在验证权限…' : '正在导出…') : action?.label?.trim() || '配置交互按钮'}</span>{link && <span style={{ fontSize: 11 }}>↗ {link.hostname}</span>}{action?.icon === 'arrow' && <ArrowRight size={18} aria-hidden />}
    </button>
    {open && link && <ButtonDialog action={{ kind: 'dialog', label: '', title: host.mode === 'draft' ? '预览测试：前往外部网站' : '前往外部网站', body: '即将离开当前看板并在新标签页打开：\n' + link.href + '\n\n不传递看板、筛选或业务参数，也不发送来源页面。外部网站内容及后续重定向不受本平台控制。' }} link={link} trigger={open} theme={host.theme} onClose={() => setOpen(null)} />}
    {open && dialog && <ButtonDialog action={dialog} trigger={open} theme={host.theme} onClose={() => setOpen(null)} />}
  </div>;
}
