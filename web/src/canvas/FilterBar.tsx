import { ListFilter, LockKeyhole, X } from "lucide-react";
import type { ActiveFilter } from "../visuals/host.tsx";

/** Presentation only: callbacks remain owned by the authorized canvas/query flow. */
export function FilterBar({ items, color, onClear }: { items: ActiveFilter[]; color: string; onClear: () => void }) {
  if (!items.length) return null;
  return (
    <section className="filter-bar" aria-label="当前生效的筛选" style={{ color }}>
      <span className="filter-bar-heading"><ListFilter size={14} aria-hidden="true" /><span>当前筛选</span></span>
      <ul className="filter-bar-list">
        {items.map(f => (
          <li key={f.key} className={`filter-chip${f.clear ? "" : " fixed"}`}
            title={`${f.from}：${f.text}${f.clear ? "" : "（固定条件，不可在此清除）"}`}>
            <span className="filter-chip-copy">
              <small>{f.from} · </small>{f.text}
            </span>
            {!f.clear && <span className="filter-chip-fixed" aria-label="固定条件，不可在此清除"><LockKeyhole size={12} aria-hidden="true" /><span className="sr-only">固定条件</span></span>}
            {f.clear && <button type="button" aria-label={`去掉「${f.text}」`} title={`去掉${f.from}：${f.text}`} onClick={f.clear}><X size={12} aria-hidden="true" /></button>}
          </li>
        ))}
      </ul>
      {items.some(f => f.clear) && <button type="button" className="filter-bar-clear" onClick={onClear} title="清除可移除的图表点选和切片器筛选；固定条件保留">清除全部</button>}
    </section>
  );
}
