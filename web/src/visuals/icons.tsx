// 视觉对象类型的小图标（20×20，单色，靠透明度分层次）。
import type { ReactNode } from "react";
import type { VisualType } from "../../../shared/types.ts";

const o = (v: number) => ({ fill: "currentColor", opacity: v });
const stroke = {
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.6,
  strokeLinecap: "round" as const,
  strokeLinejoin: "round" as const,
};

const cols = (segments: number[][]) =>
  segments.map((seg, i) => {
    let y = 17;
    return seg.map((h, k) => {
      y -= h;
      return (
        <rect
          key={`${i}-${k}`}
          x={3 + i * 5}
          y={y}
          width="3.6"
          height={h - 0.6}
          rx="0.8"
          {...o(k === 0 ? 1 : k === 1 ? 0.55 : 0.3)}
        />
      );
    });
  });
const rowsOf = (segments: number[][]) =>
  segments.map((seg, i) => {
    let x = 3;
    return seg.map((w, k) => {
      const el = (
        <rect
          key={`${i}-${k}`}
          x={x}
          y={3.4 + i * 4.8}
          width={w - 0.6}
          height="3.4"
          rx="0.8"
          {...o(k === 0 ? 1 : k === 1 ? 0.55 : 0.3)}
        />
      );
      x += w;
      return el;
    });
  });

const ICONS: Record<VisualType, ReactNode> = {
  actionButton: <><rect x="2" y="5" width="16" height="10" rx="3" {...stroke}/><path d="M7 10h6m-3-3 3 3-3 3" {...stroke}/></>,
  colorCards: (
    <>
      <rect x="2" y="2" width="16" height="16" rx="2" {...stroke} />
      <path d="M2 8h16M6 11h8M6 14h5" {...stroke} />
    </>
  ),
  columnClustered: (
    <>
      <rect x="2.5" y="9" width="3" height="8" rx="0.8" {...o(1)} />
      <rect x="6" y="5" width="3" height="12" rx="0.8" {...o(0.5)} />
      <rect x="11" y="7" width="3" height="10" rx="0.8" {...o(1)} />
      <rect x="14.5" y="11" width="3" height="6" rx="0.8" {...o(0.5)} />
    </>
  ),
  columnStacked: (
    <>
      {cols([
        [5, 4],
        [7, 5],
        [4, 3],
      ])}
    </>
  ),
  column100: (
    <>
      {cols([
        [6, 5, 3],
        [4, 6, 4],
        [8, 3, 3],
      ])}
    </>
  ),
  barClustered: (
    <>
      <rect x="3" y="2.5" width="9" height="3" rx="0.8" {...o(1)} />
      <rect x="3" y="6" width="13" height="3" rx="0.8" {...o(0.5)} />
      <rect x="3" y="11" width="11" height="3" rx="0.8" {...o(1)} />
      <rect x="3" y="14.5" width="6" height="3" rx="0.8" {...o(0.5)} />
    </>
  ),
  barStacked: (
    <>
      {rowsOf([
        [6, 4],
        [8, 5],
        [5, 3],
      ])}
    </>
  ),
  bar100: (
    <>
      {rowsOf([
        [6, 5, 3],
        [4, 6, 4],
        [8, 3, 3],
      ])}
    </>
  ),
  line: (
    <>
      <polyline points="2.5,14 7,8.5 11,11.5 17.5,4.5" {...stroke} />
      <circle cx="7" cy="8.5" r="1.4" {...o(1)} />
      <circle cx="11" cy="11.5" r="1.4" {...o(1)} />
    </>
  ),
  area: (
    <>
      <path d="M2.5 17 V12.5 L7 7.5 L11 10.5 L17.5 4.5 V17 Z" {...o(0.3)} />
      <polyline points="2.5,12.5 7,7.5 11,10.5 17.5,4.5" {...stroke} />
    </>
  ),
  areaStacked: (
    <>
      <path d="M2.5 17 V13.5 L7 11 L11 13 L17.5 9.5 V17 Z" {...o(0.9)} />
      <path
        d="M2.5 13.5 L7 11 L11 13 L17.5 9.5 V4 L11 8 L7 5.5 L2.5 9 Z"
        {...o(0.4)}
      />
    </>
  ),
  combo: (
    <>
      <rect x="3" y="10" width="3.4" height="7" rx="0.8" {...o(0.45)} />
      <rect x="8.3" y="7" width="3.4" height="10" rx="0.8" {...o(0.45)} />
      <rect x="13.6" y="11.5" width="3.4" height="5.5" rx="0.8" {...o(0.45)} />
      <polyline points="2.8,7.5 7.5,4 12.5,8 17.2,3" {...stroke} />
    </>
  ),
  pie: (
    <>
      <circle cx="10" cy="10" r="7.2" {...o(0.35)} />
      <path d="M10 10 V2.8 A7.2 7.2 0 0 1 16.6 12.9 Z" {...o(1)} />
    </>
  ),
  donut: (
    <>
      <circle
        cx="10"
        cy="10"
        r="5.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.2"
        opacity="0.35"
      />
      <path
        d="M10 4.4 A5.6 5.6 0 0 1 15.2 12.1"
        fill="none"
        stroke="currentColor"
        strokeWidth="3.2"
      />
    </>
  ),
  statusCard: (<g fill="none" stroke="currentColor" strokeWidth="1.7"><rect x="2" y="4" width="20" height="16" rx="3"/><circle cx="8.5" cy="12" r="3.5"/><path d="m6.6 12 1.3 1.3 2.5-2.7M14 10h5m-5 4h3"/></g>),
  rankingCard: (<g><path d="M9 5h13M9 12h13M9 19h13" stroke="currentColor" strokeWidth="2"/><text x="1" y="7" fontSize="7">1</text><text x="1" y="14" fontSize="7">2</text><text x="1" y="21" fontSize="7">3</text></g>),
  progressCard: (<g><rect x="3" y="14" width="18" height="6" rx="2" fill="none" stroke="currentColor"/><path d="M4 17h11M4 6h8M4 10h13" stroke="currentColor" strokeWidth="2"/></g>),
  trendKpi: (<g><path d="M3 18 8 12 13 15 21 5" fill="none" stroke="currentColor" strokeWidth="2"/><path d="M3 22h18" stroke="currentColor"/></g>),
  heatmap: (<g>{[0,1,2].flatMap(y => [0,1,2].map(x => <rect key={`${x}:${y}`} x={3+x*7} y={3+y*7} width={6} height={6} fill="currentColor" opacity={0.2+(x+y)*0.18}/>))}</g>),
  boxplot: (<g><path d="M12 2v20M6 2h12M6 22h12M4 7h16v10H4zM4 12h16" fill="none" stroke="currentColor" strokeWidth="2"/></g>),
  sankey: (<g><path d="M3 3v18M21 3v18M4 5C12 5 12 17 20 17M4 17C12 17 12 5 20 5" fill="none" stroke="currentColor" strokeWidth="3"/></g>),
  waterfall: (<g><path d="M2 20h5v-8H2zM9 12h5V5H9zM16 5h5v5h-5z" fill="currentColor"/><path d="M1 23h22M7 12h2M14 5h2" stroke="currentColor"/></g>),
  radar: (<g><path d="M12 2 23 10 19 22 5 22 1 10Z M12 2v12M23 10l-11 4 7 8M5 22l7-8L1 10" fill="none" stroke="currentColor"/><path d="m12 5 8 6-3 8-9-1-4-7Z" fill="currentColor" opacity=".4"/></g>),
  bubble: (<g><circle cx="6" cy="14" r="3" fill="currentColor" opacity=".7"/><circle cx="15" cy="8" r="5" fill="currentColor" opacity=".85"/><circle cx="17" cy="18" r="2" fill="currentColor" opacity=".5"/></g>),
  scatter: (
    <>
      <circle cx="5" cy="13.5" r="1.7" {...o(1)} />
      <circle cx="8.5" cy="8.5" r="1.7" {...o(0.55)} />
      <circle cx="12" cy="12" r="2.2" {...o(1)} />
      <circle cx="15" cy="5.5" r="1.7" {...o(0.55)} />
      <circle cx="15.5" cy="14.5" r="1.3" {...o(0.55)} />
    </>
  ),
  funnel: (
    <>
      <rect x="2.5" y="3" width="15" height="3.4" rx="0.8" {...o(1)} />
      <rect x="4.5" y="7.4" width="11" height="3.4" rx="0.8" {...o(0.7)} />
      <rect x="6.5" y="11.8" width="7" height="3.4" rx="0.8" {...o(0.45)} />
      <rect x="8.2" y="16.2" width="3.6" height="1.6" rx="0.8" {...o(0.3)} />
    </>
  ),
  treemap: (
    <>
      <rect x="2.5" y="3" width="8.5" height="14" rx="1" {...o(1)} />
      <rect x="12" y="3" width="5.5" height="7.5" rx="1" {...o(0.6)} />
      <rect x="12" y="11.5" width="5.5" height="5.5" rx="1" {...o(0.35)} />
    </>
  ),
  gauge: (
    <>
      <path
        d="M3.5 14.5 A7 7 0 1 1 16.5 14.5"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
        opacity="0.3"
      />
      <path
        d="M3.5 14.5 A7 7 0 0 1 12.4 4.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="2.6"
        strokeLinecap="round"
      />
    </>
  ),
  card: (
    <>
      <rect
        x="2.5"
        y="4"
        width="15"
        height="12"
        rx="2"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.4"
        opacity="0.45"
      />
      <text
        x="10"
        y="13.2"
        textAnchor="middle"
        fontSize="7.5"
        fontWeight="700"
        fill="currentColor"
        fontFamily="Segoe UI, sans-serif"
      >
        123
      </text>
    </>
  ),
  multiCard: (
    <>
      <rect
        x="2.5"
        y="3.5"
        width="15"
        height="5.6"
        rx="1.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        opacity="0.45"
      />
      <rect
        x="2.5"
        y="10.9"
        width="15"
        height="5.6"
        rx="1.4"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.3"
        opacity="0.45"
      />
      <rect x="4.5" y="5.4" width="6" height="1.8" rx="0.9" {...o(1)} />
      <rect x="4.5" y="12.8" width="8" height="1.8" rx="0.9" {...o(1)} />
    </>
  ),
  parentChildTable: (
    <>
      <rect x="2" y="3" width="16" height="14" rx="1.5" {...stroke} />
      <path d="M2 7h16 M7 7v10 M10 10l2 2-2 2 M14 10h2 M14 14h2" {...stroke} />
    </>
  ),
  table: (
    <>
      <rect x="2.5" y="3.5" width="15" height="3.4" rx="1" {...o(1)} />
      <rect x="2.5" y="8.2" width="15" height="2.2" rx="0.8" {...o(0.4)} />
      <rect x="2.5" y="11.6" width="15" height="2.2" rx="0.8" {...o(0.4)} />
      <rect x="2.5" y="15" width="15" height="2.2" rx="0.8" {...o(0.4)} />
    </>
  ),
  matrix: (
    <>
      <rect x="2.5" y="3.5" width="4.2" height="3.4" rx="0.9" {...o(0.35)} />
      <rect x="7.9" y="3.5" width="9.6" height="3.4" rx="0.9" {...o(1)} />
      <rect x="2.5" y="8.2" width="4.2" height="8.8" rx="0.9" {...o(1)} />
      <rect x="7.9" y="8.2" width="4.2" height="3.8" rx="0.8" {...o(0.4)} />
      <rect x="13.3" y="8.2" width="4.2" height="3.8" rx="0.8" {...o(0.4)} />
      <rect x="7.9" y="13.2" width="4.2" height="3.8" rx="0.8" {...o(0.4)} />
      <rect x="13.3" y="13.2" width="4.2" height="3.8" rx="0.8" {...o(0.4)} />
    </>
  ),
  slicer: (
    <>
      <rect x="2.8" y="3.6" width="3.4" height="3.4" rx="0.9" {...o(1)} />
      <rect x="8" y="4.4" width="9.4" height="1.8" rx="0.9" {...o(0.5)} />
      <rect
        x="2.8"
        y="8.3"
        width="3.4"
        height="3.4"
        rx="0.9"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        opacity="0.6"
      />
      <rect x="8" y="9.1" width="7" height="1.8" rx="0.9" {...o(0.5)} />
      <rect x="2.8" y="13" width="3.4" height="3.4" rx="0.9" {...o(1)} />
      <rect x="8" y="13.8" width="8.4" height="1.8" rx="0.9" {...o(0.5)} />
    </>
  ),
  text: (
    <>
      <path
        d="M5 15.5 L9.4 4.5 H10.6 L15 15.5 M6.8 11.6 H13.2"
        {...stroke}
        strokeWidth="1.8"
      />
    </>
  ),
  flowCard: (
    <>
      <rect
        x="2"
        y="3.5"
        width="6.5"
        height="5"
        rx="1.4"
        {...stroke}
        strokeWidth="1.5"
      />
      <rect
        x="11.5"
        y="11.5"
        width="6.5"
        height="5"
        rx="1.4"
        {...stroke}
        strokeWidth="1.5"
      />
      <path
        d="M8.5 6 H12 Q14.75 6 14.75 8.6 V11"
        {...stroke}
        strokeWidth="1.5"
      />
      <path d="M13 9.6 L14.75 11.4 L16.5 9.6" {...stroke} strokeWidth="1.5" />
    </>
  ),
};

export function VisualIcon({
  type,
  size = 20,
}: {
  type: VisualType;
  size?: number;
}) {
  return (
    <svg width={size} height={size} viewBox="0 0 20 20" aria-hidden>
      {ICONS[type]}
    </svg>
  );
}
