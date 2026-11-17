import { useEffect, useRef, useState, type HTMLAttributes } from 'react';
import { hasScrollOverflow } from './scroll-region.ts';

/** A native scroll stop only when content actually overflows, including after filtering/resizing. */
export function ScrollableGrid({ label, children, ...props }: Omit<HTMLAttributes<HTMLDivElement>, 'role' | 'tabIndex' | 'aria-label'> & { label: string }) {
  const root = useRef<HTMLDivElement>(null);
  const [scrollable, setScrollable] = useState(false);
  useEffect(() => {
    const element = root.current;
    if (!element) return;
    const measure = () => setScrollable(hasScrollOverflow(element));
    const resize = new ResizeObserver(measure);
    resize.observe(element);
    // Tables can change size without changing their clipped viewport.
    const observeChildren = () => {
      resize.disconnect();
      resize.observe(element);
      for (const child of element.children) resize.observe(child);
      measure();
    };
    const content = new MutationObserver(observeChildren);
    content.observe(element, { childList: true, subtree: true, characterData: true });
    observeChildren();
    return () => { content.disconnect(); resize.disconnect(); };
  }, []);
  return <div {...props} ref={root} tabIndex={scrollable ? 0 : undefined} role={scrollable ? 'region' : undefined} aria-label={scrollable ? label : undefined}>{children}</div>;
}
