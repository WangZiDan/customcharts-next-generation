import { useEffect, useId, useRef } from 'react';
import type { ChartTheme } from './theme.ts';
import { createPortal } from 'react-dom';
import type { DialogButtonAction } from '../../../shared/types.ts';
import '../styles/button-dialog.css';

/** Native modal semantics: inert background, focus containment, Escape and focus
 * restoration. Portal to the current fullscreen overlay (or body) avoids scaled-canvas clipping. */
export function ButtonDialog({ action, trigger, theme, onClose }: { action: DialogButtonAction; trigger: HTMLButtonElement; theme: ChartTheme; onClose: () => void }) {
  const ref = useRef<HTMLDialogElement>(null), titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    return () => {
      dialog.close();
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [trigger]);
  return createPortal(<dialog ref={ref} className="button-text-dialog" aria-labelledby={titleId} style={{ background: theme.surface, color: theme.text, borderColor: theme.border }} data-overlay-root="" onKeyDown={e => { if (e.key === "Escape" || e.key === "Tab") e.stopPropagation(); }} onCancel={e => { e.preventDefault(); e.stopPropagation(); onClose(); }} onClick={e => e.stopPropagation()}>
    <header><h2 id={titleId}>{action.title.trim() || '说明'}</h2></header>
    <div className="button-text-dialog-body">{action.body || '暂无补充说明。'}</div>
    <footer><button type="button" autoFocus onClick={onClose}>关闭</button></footer>
  </dialog>, trigger.closest("[data-overlay-root]") ?? document.fullscreenElement ?? document.body);
}
