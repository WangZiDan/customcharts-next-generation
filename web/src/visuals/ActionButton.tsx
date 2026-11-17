import { ArrowRight } from 'lucide-react';
import type { Visual } from '../../../shared/types.ts';
import { isButtonAction, resolveButtonAction } from '../../../shared/button-action.ts';
import { useHost } from './host.tsx';
import { toast } from '../ui.tsx';

export function ActionButton({ visual }: { visual: Visual }) {
  const host = useHost(), action = isButtonAction(visual.buttonAction) ? visual.buttonAction : undefined;
  const result = resolveButtonAction(action, host.model, host.pageIds ?? [], [...host.reportFilters, ...host.pageFilters, ...visual.filters, ...host.extraFor(visual.id)]);
  const hex = (value: string | undefined, fallback: string) => value && /^#[0-9a-f]{6}$/i.test(value) ? value : fallback;
  return <div style={{ height: '100%', padding: 6, boxSizing: 'border-box' }} data-export-state="ready">
    <button type="button" className="visual-action-button" aria-disabled={!result.ok || !host.gotoPage}
      title={host.editable ? '设计时点击只选择组件；请进入预览测试跳转和参数。' : result.ok ? '跳转到看板内页面' : result.error}
      style={{ width: '100%', height: '100%', border: '1px solid transparent', borderRadius: 6, display: 'flex', gap: 8, alignItems: 'center', justifyContent: 'center', overflow: 'hidden', cursor: 'pointer',
        background: hex(action?.background, '#2563eb'), color: hex(action?.color, '#ffffff'), fontSize: Math.max(12, Math.min(40, Number(action?.fontSize) || 14)), opacity: result.ok ? 1 : 0.65 }}
      onClick={e => {
        if (host.editable) return;
        e.stopPropagation();
        if (!result.ok) { toast(result.error); return; }
        host.gotoPage?.(result.pageId, result.filters);
      }}>
      <span>{action?.label?.trim() || '配置交互按钮'}</span>{action?.icon === 'arrow' && <ArrowRight size={18} aria-hidden />}
    </button>
  </div>;
}
