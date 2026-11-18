import { Check, Filter } from 'lucide-react';
import { useEffect, useId, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { Dropdown } from '../ui.tsx';
import type { PieSlice, PointSel } from './chartOption.ts';
import type { ReadLegend } from './EChart.tsx';

interface Props {
  title: string;
  busy: boolean;
  slices: PieSlice[];
  readLegend: RefObject<ReadLegend | null>;
  selected: Set<string> | null;
  onPoint: (point: PointSel, additive: boolean) => void;
  onClear: () => void;
}

export function PieFilter({ title, busy, slices, readLegend, selected, onPoint, onClear }: Props) {
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();
  const [legend, setLegend] = useState<Record<string, boolean>>({});
  return <span data-nodrag>
    <Dropdown align="right" width={224} trigger={({ open, onClick }) =>
      <button type="button" ref={trigger} className="pie-filter-trigger"
        aria-label={`按类别筛选：${title}`} aria-haspopup="menu" aria-expanded={open} aria-disabled={busy || undefined} aria-controls={open ? menuId : undefined}
        onClick={event => {
          if (busy && !open) return;
          if (!open) setLegend(readLegend.current?.() ?? {});
          onClick(event);
        }}>
        <Filter size={13} aria-hidden="true" />筛选{selected?.size ? ` (${selected.size})` : ''}
      </button>}>
      {close => <SliceMenu id={menuId} slices={busy ? [] : slices.filter(slice => legend[slice.name] !== false)}
        selected={selected} onPoint={onPoint} onClear={onClear}
        finish={() => { close(); trigger.current?.focus(); }} />}
    </Dropdown>
  </span>;
}

function SliceMenu({ id, slices, selected, onPoint, onClear, finish }:
  Pick<Props, 'slices' | 'selected' | 'onPoint' | 'onClear'> & { id: string; finish: () => void }) {
  const menu = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // The dropdown measures its panel before making it visible.
    const frame = requestAnimationFrame(() => {
      const el = menu.current;
      if (el && !el.contains(document.activeElement))
        (el.querySelector<HTMLButtonElement>('[aria-checked="true"]') ?? el.querySelector('button'))?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [slices]);

  function navigate(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === 'Tab' || event.key === 'Escape') {
      if (event.key === 'Escape') event.preventDefault();
      finish();
      return;
    }
    const items = Array.from(event.currentTarget.querySelectorAll('button'));
    const index = items.indexOf(document.activeElement as HTMLButtonElement);
    const next = { Home: 0, End: items.length - 1, ArrowDown: (index + 1) % items.length,
      ArrowUp: (index - 1 + items.length) % items.length }[event.key];
    if (next !== undefined) {
      event.preventDefault();
      items[next]?.focus();
    }
  }

  function choose(slice: PieSlice, additive: boolean) {
    onPoint(slice.sel, additive);
    finish();
  }
  return <div ref={menu} id={id} role="menu" aria-label="按类别筛选" aria-describedby={id + "-hint"} className="pie-filter-menu" onKeyDown={navigate}>
    {slices.map(slice => <button key={slice.sel.key} type="button" role="menuitemcheckbox" tabIndex={-1}
      aria-checked={selected?.has(slice.sel.key) ?? false}
      onClick={event => choose(slice, event.ctrlKey || event.metaKey)}
      onKeyDown={event => {
        if ((event.ctrlKey || event.metaKey) && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          choose(slice, true);
        }
      }}>
      <span className="pie-filter-check">{selected?.has(slice.sel.key) && <Check size={15} aria-hidden="true" />}</span>
      {slice.name}
    </button>)}
    <button type="button" role="menuitem" tabIndex={-1} className="pie-filter-clear"
      onClick={() => { onClear(); finish(); }}>清除本图筛选</button>
    <small id={id + "-hint"} className="pie-filter-hint">Ctrl / ⌘ + Enter 多选</small>
  </div>;
}
