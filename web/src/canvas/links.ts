// 连线的几何计算：连接点、走线、箭头方向。纯函数，不依赖界面。
import type { LinkDef, LinkSide } from '../../../shared/types.ts';

export interface Pt {
  x: number;
  y: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const SIDES: LinkSide[] = ['top', 'right', 'bottom', 'left'];

const NORMAL: Record<LinkSide, Pt> = {
  top: { x: 0, y: -1 },
  right: { x: 1, y: 0 },
  bottom: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
};

/** 某一边的中点，就是连线接上去的位置 */
export function anchor(b: Box, side: LinkSide): Pt {
  if (side === 'top') return { x: b.x + b.w / 2, y: b.y };
  if (side === 'bottom') return { x: b.x + b.w / 2, y: b.y + b.h };
  if (side === 'left') return { x: b.x, y: b.y + b.h / 2 };
  return { x: b.x + b.w, y: b.y + b.h / 2 };
}

/** 离某个点最近的那条边 */
export function nearestSide(b: Box, p: Pt): LinkSide {
  let best: LinkSide = 'left';
  let dist = Infinity;
  for (const s of SIDES) {
    const a = anchor(b, s);
    const d = Math.hypot(a.x - p.x, a.y - p.y);
    if (d < dist) {
      dist = d;
      best = s;
    }
  }
  return best;
}

export interface Route {
  /** SVG 路径 */
  d: string;
  /** 线的中点，放文字用 */
  mid: Pt;
  start: Pt;
  end: Pt;
  /** 起点、终点处线的走向（弧度），画箭头用 */
  startAngle: number;
  endAngle: number;
}

const STUB = 18;

function dedupe(points: Pt[]): Pt[] {
  const out: Pt[] = [];
  for (const p of points) {
    const last = out[out.length - 1];
    if (last && Math.abs(last.x - p.x) < 0.5 && Math.abs(last.y - p.y) < 0.5) continue;
    out.push(p);
  }
  // 去掉落在一条直线上的中间点
  for (let i = out.length - 2; i > 0; i--) {
    const a = out[i - 1]!;
    const b = out[i]!;
    const c = out[i + 1]!;
    if ((Math.abs(a.x - b.x) < 0.5 && Math.abs(b.x - c.x) < 0.5) || (Math.abs(a.y - b.y) < 0.5 && Math.abs(b.y - c.y) < 0.5)) out.splice(i, 1);
  }
  return out;
}

/** 折线：从两端各伸出一小段，中间用横平竖直的线接起来 */
function stepPoints(p1: Pt, s1: LinkSide, p2: Pt, s2: LinkSide): Pt[] {
  const n1 = NORMAL[s1];
  const n2 = NORMAL[s2];
  const a = { x: p1.x + n1.x * STUB, y: p1.y + n1.y * STUB };
  const b = { x: p2.x + n2.x * STUB, y: p2.y + n2.y * STUB };
  const h1 = n1.x !== 0;
  const h2 = n2.x !== 0;
  let mid: Pt[];
  if (h1 && h2) {
    if (n1.x !== n2.x && (b.x - a.x) * n1.x >= 0) {
      const mx = (a.x + b.x) / 2;
      mid = [
        { x: mx, y: a.y },
        { x: mx, y: b.y },
      ];
    } else if (n1.x === n2.x) {
      const ex = n1.x > 0 ? Math.max(a.x, b.x) : Math.min(a.x, b.x);
      mid = [
        { x: ex, y: a.y },
        { x: ex, y: b.y },
      ];
    } else {
      const my = (a.y + b.y) / 2;
      mid = [
        { x: a.x, y: my },
        { x: b.x, y: my },
      ];
    }
  } else if (!h1 && !h2) {
    if (n1.y !== n2.y && (b.y - a.y) * n1.y >= 0) {
      const my = (a.y + b.y) / 2;
      mid = [
        { x: a.x, y: my },
        { x: b.x, y: my },
      ];
    } else if (n1.y === n2.y) {
      const ey = n1.y > 0 ? Math.max(a.y, b.y) : Math.min(a.y, b.y);
      mid = [
        { x: a.x, y: ey },
        { x: b.x, y: ey },
      ];
    } else {
      const mx = (a.x + b.x) / 2;
      mid = [
        { x: mx, y: a.y },
        { x: mx, y: b.y },
      ];
    }
  } else if (h1) {
    mid = [{ x: b.x, y: a.y }];
  } else {
    mid = [{ x: a.x, y: b.y }];
  }
  return dedupe([p1, a, ...mid, b, p2]);
}

/** 把折线画成带圆角的路径 */
function roundedPath(points: Pt[], radius: number): string {
  if (points.length < 2) return '';
  let d = `M ${points[0]!.x} ${points[0]!.y}`;
  for (let i = 1; i < points.length - 1; i++) {
    const prev = points[i - 1]!;
    const cur = points[i]!;
    const next = points[i + 1]!;
    const r = Math.min(radius, Math.hypot(cur.x - prev.x, cur.y - prev.y) / 2, Math.hypot(next.x - cur.x, next.y - cur.y) / 2);
    const from = towards(cur, prev, r);
    const to = towards(cur, next, r);
    d += ` L ${from.x} ${from.y} Q ${cur.x} ${cur.y} ${to.x} ${to.y}`;
  }
  const last = points[points.length - 1]!;
  return `${d} L ${last.x} ${last.y}`;
}

function towards(from: Pt, to: Pt, dist: number): Pt {
  const len = Math.hypot(to.x - from.x, to.y - from.y) || 1;
  return { x: from.x + ((to.x - from.x) / len) * dist, y: from.y + ((to.y - from.y) / len) * dist };
}

function polylineMid(points: Pt[]): Pt {
  let total = 0;
  for (let i = 1; i < points.length; i++) total += Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
  let left = total / 2;
  for (let i = 1; i < points.length; i++) {
    const seg = Math.hypot(points[i]!.x - points[i - 1]!.x, points[i]!.y - points[i - 1]!.y);
    if (left <= seg) return towards(points[i - 1]!, points[i]!, left);
    left -= seg;
  }
  return points[points.length - 1]!;
}

const r1 = (n: number) => Math.round(n * 10) / 10;
const round = (p: Pt): Pt => ({ x: r1(p.x), y: r1(p.y) });

/**
 * 算出一条连线怎么走。cutStart / cutEnd 是两端要缩短的长度（给箭头让出位置）。
 */
export function routeLink(from: Box, fromSide: LinkSide, to: Box, toSide: LinkSide, type: LinkDef['type'] = 'step', cutStart = 0, cutEnd = 0): Route {
  const p1 = anchor(from, fromSide);
  const p2 = anchor(to, toSide);

  if (type === 'curve') {
    const dist = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    const k = Math.max(36, Math.min(160, dist * 0.45));
    const n1 = NORMAL[fromSide];
    const n2 = NORMAL[toSide];
    const s = { x: p1.x + n1.x * cutStart, y: p1.y + n1.y * cutStart };
    const e = { x: p2.x + n2.x * cutEnd, y: p2.y + n2.y * cutEnd };
    const c1 = { x: p1.x + n1.x * k, y: p1.y + n1.y * k };
    const c2 = { x: p2.x + n2.x * k, y: p2.y + n2.y * k };
    const mid = { x: (s.x + 3 * c1.x + 3 * c2.x + e.x) / 8, y: (s.y + 3 * c1.y + 3 * c2.y + e.y) / 8 };
    return {
      d: `M ${r1(s.x)} ${r1(s.y)} C ${r1(c1.x)} ${r1(c1.y)} ${r1(c2.x)} ${r1(c2.y)} ${r1(e.x)} ${r1(e.y)}`,
      mid: round(mid),
      start: p1,
      end: p2,
      startAngle: Math.atan2(-n1.y, -n1.x),
      endAngle: Math.atan2(-n2.y, -n2.x),
    };
  }

  const points = type === 'straight' ? [p1, p2] : stepPoints(p1, fromSide, p2, toSide);
  const first = points[0]!;
  const second = points[1]!;
  const last = points[points.length - 1]!;
  const before = points[points.length - 2]!;
  const startAngle = Math.atan2(first.y - second.y, first.x - second.x);
  const endAngle = Math.atan2(last.y - before.y, last.x - before.x);
  const drawn = points.map((p) => ({ ...p }));
  if (cutStart) drawn[0] = towards(first, second, Math.min(cutStart, Math.hypot(second.x - first.x, second.y - first.y) / 2));
  if (cutEnd) drawn[drawn.length - 1] = towards(last, before, Math.min(cutEnd, Math.hypot(last.x - before.x, last.y - before.y) / 2));
  return { d: roundedPath(drawn.map(round), 8), mid: round(polylineMid(points)), start: p1, end: p2, startAngle, endAngle };
}

/** 箭头：尖端在 tip，朝 angle 方向 */
export function arrowPath(tip: Pt, angle: number, size: number): string {
  const back = { x: tip.x - Math.cos(angle) * size, y: tip.y - Math.sin(angle) * size };
  const half = size * 0.42;
  const px = -Math.sin(angle) * half;
  const py = Math.cos(angle) * half;
  return `M ${r1(tip.x)} ${r1(tip.y)} L ${r1(back.x + px)} ${r1(back.y + py)} L ${r1(back.x - px)} ${r1(back.y - py)} Z`;
}
