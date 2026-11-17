import type { Cell, ColumnProfile } from '../../../shared/types.ts';

function decimal(value: Cell): { n: bigint; scale: number } | null {
  const match = String(value).match(/^([+-]?)(\d+)(?:\.(\d*))?(?:e([+-]?\d+))?$/i);
  if (!match) return null;
  const scale = (match[3]?.length ?? 0) - Number(match[4] ?? 0);
  if (Math.abs(scale) > 1000) return null;
  return { n: BigInt(`${match[1] === '-' ? '-' : ''}${match[2]}${match[3] ?? ''}`), scale };
}

function compare(a: Cell, b: Cell, type: string): number {
  if (type === 'number') {
    const x = decimal(a); const y = decimal(b);
    if (x && y) {
      const scale = Math.max(x.scale, y.scale);
      const left = x.n * 10n ** BigInt(scale - x.scale);
      const right = y.n * 10n ** BigInt(scale - y.scale);
      return left < right ? -1 : left > right ? 1 : 0;
    }
  }
  if (type === 'datetime' && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(String(a)) && /(?:Z|[+-]\d{2}:?\d{2})$/i.test(String(b))) {
    const x = Date.parse(String(a)); const y = Date.parse(String(b));
    if (Number.isFinite(x) && Number.isFinite(y)) return x - y;
  }
  return String(a) < String(b) ? -1 : String(a) > String(b) ? 1 : 0;
}

/** 按完整值统计，只有返回的展示文本截短；NULL 与空字符串分开。 */
export function profileColumn(values: Cell[], dataType: string): ColumnProfile {
  const counts = new Map<string, { v: Cell; k: number }>();
  let nulls = 0;
  let min: Cell | undefined; let max: Cell | undefined;
  const ordered = ['number', 'date', 'datetime'].includes(dataType);
  for (const raw of values) {
    if (raw === null || raw === undefined) { nulls++; continue; }
    const key = JSON.stringify(raw);
    const hit = counts.get(key);
    if (hit) hit.k++; else counts.set(key, { v: raw, k: 1 });
    if (ordered) {
      if (min === undefined || compare(raw, min, dataType) < 0) min = raw;
      if (max === undefined || compare(raw, max, dataType) > 0) max = raw;
    }
  }
  const top = [...counts.values()].sort((a, b) => b.k - a.k || String(a.v).localeCompare(String(b.v))).slice(0, 5)
    .map(({ v, k }) => ({ v: typeof v === 'string' && v.length > 80 ? `${v.slice(0, 80)}…` : v, k }));
  return { n: values.length, nulls, distinct: counts.size, top, ...(ordered && min !== undefined ? { min, max } : {}) };
}
