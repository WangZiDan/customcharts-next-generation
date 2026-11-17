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
  const dialog = action?.kind === "dialog" ? action : undefined;
  const result = resolveButtonAction(action, host.model, host.pageIds ?? [], [...host.reportFilters, ...host.pageFilters, ...visual.filters, ...host.extraFor(visual.id)]);
  const available = excelReady || !!dialog || (result.ok && !!host.gotoPage);
  const hex = (value: string | undefined, fallback: string) => value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  return <div style={{ height: '100%', padding: 6, boxSizing: 'border-box' }} data-export-state="ready">
    <button type="button" className="visual-action-button" aria-disabled={!available || exporting} disabled={exporting} aria-busy={exporting} aria-haspopup={dialog ? "dialog" : undefined} aria-expanded={dialog ? !!open : undefined}
      title={host.editable ? '设计时点击只选择组件；请进入预览测试跳转和参数。' : action?.kind === 'exportExcel' ? (excelReady ? '导出目标明细表的当前授权数据' : excelError) : dialog ? '打开说明弹窗' : result.ok ? '跳转到看板内页面' : result.error}
      style={{ width: '100%', height: '100%', border: '1px solid transparent', borderRadius: 6, display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', cursor: 'pointer',
        background: hex(action?.background, '#2563eb'), color: hex(action?.color, '#ffffff'), fontSize: Math.max(12, Math.min(40, Number(action?.fontSize) || 14)), opacity: available ? 1 : 0.65 }}
      onClick={e => {
        if (host.editable) return;
        e.stopPropagation();
        if (action?.kind === 'exportExcel') { void exportExcel(); return; }
        if (dialog) { setOpen(e.currentTarget); return; }
        if (!result.ok) { toast(result.error); return; }
        host.gotoPage?.(result.pageId, result.filters);
      }}>
      <span>{exporting ? '正在导出…' : action?.label?.trim() || '配置交互按钮'}</span>{action?.icon === 'arrow' && <ArrowRight size={18} aria-hidden />}
    </button>
    {open && dialog && <ButtonDialog action={dialog} trigger={open} theme={host.theme} onClose={() => setOpen(null)} />}
  </div>;
}
