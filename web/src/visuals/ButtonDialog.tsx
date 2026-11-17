import { useEffect, useId, useRef } from 'react';
import type { ChartTheme } from './theme.ts';
import { createPortal } from 'react-dom';
import type { DialogButtonAction } from '../../../shared/types.ts';
import '../styles/button-dialog.css';

/** Native modal semantics: inert background, focus containment, Escape and focus
 * restoration. Portal to the current fullscreen overlay (or body) avoids scaled-canvas clipping. */
export function ButtonDialog({ action, trigger, theme, onClose, link }: { action: DialogButtonAction; trigger: HTMLButtonElement; theme: ChartTheme; onClose: () => void; link?: { href: string; hostname: string } }) {
  const ref = useRef<HTMLDialogElement>(null), closeRef = useRef<HTMLButtonElement>(null), titleId = useId();
  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    dialog.showModal();
    // Native modal focusing happens during showModal, after React autofocus.
    // Default Enter must dismiss, never follow an external destination.
    closeRef.current?.focus({ preventScroll: true });
    return () => {
      dialog.close();
      if (trigger.isConnected) trigger.focus({ preventScroll: true });
    };
  }, [trigger]);
  return createPortal(<dialog ref={ref} className="button-text-dialog" aria-labelledby={titleId} style={{ background: theme.surface, color: theme.text, borderColor: theme.border }} data-overlay-root="" onKeyDown={e => { if (e.key === "Escape" || e.key === "Tab") e.stopPropagation(); }} onCancel={e => { e.preventDefault(); e.stopPropagation(); onClose(); }} onClick={e => e.stopPropagation()}>
    <header><h2 id={titleId}>{action.title.trim() || '说明'}</h2></header>
    <div className="button-text-dialog-body">{action.body || '暂无补充说明。'}</div>
    <footer>{link && <a href={link.href} target="_blank" rel="noopener noreferrer" referrerPolicy="no-referrer" onClick={onClose}>继续前往 {link.hostname} ↗</a>}<button ref={closeRef} type="button" autoFocus onClick={onClose}>关闭</button></footer>
  </dialog>, trigger.closest("[data-overlay-root]") ?? document.fullscreenElement ?? document.body);
}
