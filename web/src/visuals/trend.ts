import type { Cell } from '../../../shared/types.ts';

/** Input is chronologically ordered by the query engine; gaps are never zero-filled. */
export function trendSummary(rows: Cell[][]) {
  const valid = (v: Cell | undefined): v is number => typeof v === 'number' && Number.isFinite(v);
  const latest = rows.at(-1);
  const value = valid(latest?.[1]) ? latest[1] : null;
  const previous = rows.slice(0, -1).findLast(row => valid(row[1]));
  const prior = previous?.[1] as number | undefined;
  const delta = value !== null && prior !== undefined ? value - prior : null;
  const percent = delta !== null && prior !== undefined && prior !== 0 ? delta / Math.abs(prior) * 100 : null;
  const finite = rows.flatMap(row => valid(row[1]) ? [row[1]] : []);
  const scale = Math.max(1, ...finite.map(Math.abs));
  const min = Math.min(...finite.map(v => v / scale)), max = Math.max(...finite.map(v => v / scale));
  const points = rows.map((row, i) => valid(row[1]) ? {
    x: 4 + i / Math.max(1, rows.length - 1) * 292,
    y: max === min ? 40 : 76 - (row[1] / scale - min) / (max - min) * 72,
  } : null);
  let path = '', connected = false;
  for (const point of points) {
    if (!point) { connected = false; continue; }
    path += `${connected ? 'L' : 'M'}${point.x},${point.y} `; connected = true;
  }
  return { value, period: latest?.[0], previousPeriod: previous?.[0], prior, delta: delta !== null && Number.isFinite(delta) ? delta : null, percent: percent !== null && Number.isFinite(percent) ? percent : null, path, points };
}
