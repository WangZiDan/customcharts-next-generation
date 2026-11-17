// 画在所有视觉对象上面的一层：对象之间的连线、箭头、线上的文字，以及正在拉的那条线。
import { memo } from 'react';
import type { MouseEvent as ReactMouseEvent } from 'react';
import type { LinkEnd, Page } from '../../../shared/types.ts';
import type { ChartTheme } from '../visuals/theme.ts';
import { anchor, arrowPath, routeLink } from './links.ts';

export interface PendingLink {
  from: LinkEnd;
  /** 鼠标现在的位置（页面坐标） */
  x: number;
  y: number;
  /** 鼠标下面有可以连上的对象时 */
  target?: LinkEnd;
}

interface Props {
  page: Page;
  theme: ChartTheme;
  background: string;
  selectedId?: string | null;
  onSelect?: (id: string) => void;
  onContextMenu?: (e: ReactMouseEvent, id: string) => void;
  pending?: PendingLink | null;
}

export const LinksLayer = memo(function LinksLayer({ page, theme, background, selectedId, onSelect, onContextMenu, pending }: Props) {
  const links = page.links ?? [];
  if (!links.length && !pending) return null;
  const byId = new Map(page.visuals.map((v) => [v.id, v]));

  let pendingPath = '';
  if (pending) {
    const from = byId.get(pending.from.id);
    const to = pending.target ? byId.get(pending.target.id) : undefined;
    if (from && to && pending.target) pendingPath = routeLink(from, pending.from.side, to, pending.target.side, 'step').d;
    else if (from) {
      const a = anchor(from, pending.from.side);
      pendingPath = `M ${a.x} ${a.y} L ${pending.x} ${pending.y}`;
    }
  }

  return (
    <svg className="links-layer" width={page.width} height={page.height} viewBox={`0 0 ${page.width} ${page.height}`}>
      {links.map((l) => {
        const from = byId.get(l.from.id);
        const to = byId.get(l.to.id);
        if (!from || !to) return null;
        const width = l.width ?? 1.6;
        const color = l.color ?? theme.text2;
        const arrow = l.arrow ?? 'end';
        const size = 7 + width * 2;
        const cut = size * 0.7;
        const r = routeLink(from, l.from.side, to, l.to.side, l.type ?? 'step', arrow === 'both' ? cut : 0, arrow !== 'none' ? cut : 0);
        const selected = selectedId === l.id;
        return (
          <g key={l.id} className={selected ? 'link selected' : 'link'} data-link={l.id}>
            {selected && <path d={r.d} fill="none" stroke={theme.accent} strokeWidth={width + 6} strokeOpacity={0.3} strokeLinecap="round" strokeLinejoin="round" />}
            <path d={r.d} fill="none" stroke={color} strokeWidth={width} strokeLinejoin="round" strokeDasharray={l.dash ? `${width * 4} ${width * 3}` : undefined} />
            {arrow !== 'none' && <path d={arrowPath(r.end, r.endAngle, size)} fill={color} />}
            {arrow === 'both' && <path d={arrowPath(r.start, r.startAngle, size)} fill={color} />}
            {l.label && (
              <text className="link-label" x={r.mid.x} y={r.mid.y} textAnchor="middle" dominantBaseline="central" fill={theme.text} stroke={background} strokeWidth={6} strokeLinejoin="round" paintOrder="stroke">
                {l.label}
              </text>
            )}
            {onSelect && (
              <path
                className="link-hit"
                d={r.d}
                fill="none"
                stroke="transparent"
                strokeWidth={Math.max(14, width + 10)}
                onPointerDown={(e) => {
                  e.stopPropagation();
                  if (e.button === 0) onSelect(l.id);
                }}
                onContextMenu={(e) => onContextMenu?.(e, l.id)}
              >
                <title>点一下选中这条连线</title>
              </path>
            )}
          </g>
        );
      })}
      {pendingPath && <path d={pendingPath} fill="none" stroke={theme.accent} strokeWidth={2} strokeDasharray="6 5" />}
    </svg>
  );
});
