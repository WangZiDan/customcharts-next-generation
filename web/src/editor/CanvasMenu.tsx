import { useEffect, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import type { CanvasContext } from '../canvas/ReportCanvas.tsx';

export function CanvasMenu({ at, close, children }: { at: CanvasContext; close: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const pointer = (e: PointerEvent) => { if (!ref.current?.contains(e.target as Node)) close(); };
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.stopPropagation(); close(); } };
    window.addEventListener('pointerdown', pointer);
    window.addEventListener('keydown', key, true);
    window.addEventListener('resize', close);
    return () => { window.removeEventListener('pointerdown', pointer); window.removeEventListener('keydown', key, true); window.removeEventListener('resize', close); };
  }, [close]);
  return createPortal(<div ref={ref} tabIndex={-1} role="menu" className="canvas-context menu" style={{ left: Math.max(8, Math.min(at.x, window.innerWidth - 260)), top: Math.max(8, Math.min(at.y, window.innerHeight - 430)) }} onContextMenu={(e) => e.preventDefault()}>{children}</div>, document.body);
}
