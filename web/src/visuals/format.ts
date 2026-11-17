// 数字和单元格的显示格式，以及读写嵌套格式对象的小工具。
import type { Cell, NumberFormat, ResultField } from '../../../shared/types.ts';

export const BLANK = '（空白）';

const UNIT_DIV: Record<string, [number, string]> = {
  k: [1e3, '千'],
  wan: [1e4, '万'],
  m: [1e6, '百万'],
  yi: [1e8, '亿'],
};

function group(intPart: string): string {
  return intPart.replace(/\B(?=(\d{3})+(?!\d))/g, ',');
}

function fixed(v: number, decimals: number | null | undefined, autoMax: number): string {
  if (decimals !== null && decimals !== undefined) return v.toFixed(Math.max(0, Math.min(10, decimals)));
  // 自动：整数不带小数；小数最多保留 autoMax 位并去掉末尾的 0
  if (Number.isInteger(v)) return String(v);
  return String(Number(v.toFixed(autoMax)));
}

export function formatNumber(value: number, f: NumberFormat = {}, compact = false): string {
  if (!Number.isFinite(value)) return '';
  let v = value;
  let unitText = '';
  // 字段自己的小数位是给原始数值定的；被自动缩成「万 / 亿」以后不能照搬，否则 11,271 会变成「1万」
  let ignoreDecimals = false;
  if (f.percent) {
    v *= 100;
    unitText = '%';
  } else {
    let unit = f.unit ?? (compact ? 'auto' : 'none');
    if (unit === 'auto') {
      const abs = Math.abs(v);
      unit = abs >= 1e8 ? 'yi' : abs >= 1e5 ? 'wan' : 'none';
      ignoreDecimals = unit !== 'none' && f.unit === undefined;
    }
    const u = UNIT_DIV[unit];
    if (u) {
      v /= u[0];
      unitText = u[1];
    }
  }
  let text = fixed(v, ignoreDecimals ? null : (f.decimals ?? (f.percent ? 1 : null)), 2);
  if (f.thousands !== false) {
    const neg = text.startsWith('-');
    const [i, d] = (neg ? text.slice(1) : text).split('.');
    text = `${neg ? '-' : ''}${group(i!)}${d !== undefined ? `.${d}` : ''}`;
  }
  return `${f.prefix ?? ''}${text}${unitText}${f.suffix ?? ''}`;
}

/** 维度值的显示文本 */
export function dimText(v: Cell): string {
  if (v === null || v === undefined || v === '') return BLANK;
  if (typeof v === 'boolean') return v ? '是' : '否';
  return String(v);
}

export function formatCell(v: Cell, field: ResultField, compact = false): string {
  if (field.role === 'dim') return dimText(v);
  if (v === null || v === undefined) return '';
  if (typeof v === 'number') return formatNumber(v, field.format, compact);
  return String(v);
}

export function getPath(obj: any, path: string): any {
  let cur = obj;
  for (const k of path.split('.')) {
    if (cur === null || cur === undefined) return undefined;
    cur = cur[k];
  }
  return cur;
}

/** 在 immer 草稿上按路径写值；undefined 表示删掉这一项（恢复默认） */
export function setPath(obj: any, path: string, value: unknown): void {
  const keys = path.split('.');
  let cur = obj;
  for (let i = 0; i < keys.length - 1; i++) {
    const k = keys[i]!;
    if (cur[k] === null || typeof cur[k] !== 'object') cur[k] = {};
    cur = cur[k];
  }
  const last = keys[keys.length - 1]!;
  if (value === undefined) delete cur[last];
  else cur[last] = value;
}

export function deepMerge<T extends Record<string, any>>(base: T, over: Record<string, any> | undefined): T {
  if (!over) return base;
  const out: Record<string, any> = { ...base };
  for (const [k, v] of Object.entries(over)) {
    if (v === undefined) continue;
    const b = out[k];
    out[k] = v && typeof v === 'object' && !Array.isArray(v) && b && typeof b === 'object' && !Array.isArray(b) ? deepMerge(b, v) : v;
  }
  return out as T;
}
