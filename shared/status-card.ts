import type { FlowRule, MeasureExpr, ModelDoc, FieldRef } from './types.ts';

export const STATUS_RULE_LIMIT = 12;
export const STATUS_LABEL_LIMIT = 64;
export const STATUS_OPERATORS = {
  lt: '小于', lte: '小于或等于', gt: '大于', gte: '大于或等于', eq: '等于', between: '介于（含两端）',
} satisfies Record<FlowRule['op'], string>;
export const STATUS_ICONS = { good: '对勾', warning: '警示三角', critical: '停止', info: '提示' } as const;
export type StatusIcon = keyof typeof STATUS_ICONS;
export interface StatusRule {
  id: string;
  op: keyof typeof STATUS_OPERATORS | null;
  value: number | null;
  value2?: number | null;
  label: string;
  icon: StatusIcon | null;
}

const finite = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null;
function keyOf<T extends object>(options: T, value: unknown): keyof T | null {
  return typeof value === 'string' && Object.hasOwn(options, value) ? value as keyof T : null;
}

/** Keep incomplete draft rows editable. Unknown operators, icons and numeric strings remain inert. */
export function readStatusRules(value: unknown): StatusRule[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  return value.slice(0, STATUS_RULE_LIMIT).map((entry, index) => {
    const row = entry && typeof entry === 'object' ? entry : {};
    const id = typeof row.id === 'string' && /^[\w-]{1,80}$/.test(row.id) && !ids.has(row.id)
      ? row.id : 'import:' + index;
    ids.add(id);
    return {
      id, op: keyOf(STATUS_OPERATORS, row.op), icon: keyOf(STATUS_ICONS, row.icon),
      value: finite(row.value), ...(row.op === 'between' ? {value2: finite(row.value2)} : {}),
      label: typeof row.label === 'string' ? row.label.trim().slice(0, STATUS_LABEL_LIMIT) : '',
    };
  });
}

export function statusRuleIssue(rule: StatusRule): string | null {
  if (!rule.op || !rule.icon || !rule.label || rule.value === null) return '请填写条件、阈值、状态文字和图标。';
  if (rule.op === 'between' && (rule.value2 == null || rule.value2 < rule.value)) return '请填写不小于下限的上限。';
  return null;
}

export function statusFor(rawValue: unknown, rules: unknown): {value: number | null; label: string; icon: StatusIcon | 'missing' | 'unmatched'} {
  const value = finite(rawValue);
  if (value === null) return {value, label: '无数据', icon: 'missing'};
  for (const rule of readStatusRules(rules)) {
    if (statusRuleIssue(rule)) continue;
    const threshold = rule.value!;
    let matches = false;
    switch (rule.op) {
      case 'lt': matches = value < threshold; break;
      case 'lte': matches = value <= threshold; break;
      case 'gt': matches = value > threshold; break;
      case 'gte': matches = value >= threshold; break;
      case 'eq': matches = value === threshold; break;
      case 'between': matches = value >= threshold && value <= rule.value2!; break;
    }
    if (matches) return {value, label: rule.label, icon: rule.icon!};
  }
  return {value, label: '未匹配规则', icon: 'unmatched'};
}

/** Only data-backed numeric expressions can describe the current filtered rows. */
export function statusMetricFields(expr: MeasureExpr, model: ModelDoc): FieldRef[] {
  const fields = new Map<string, FieldRef>();
  const pending = [expr];
  while (pending.length) {
    const node = pending.pop();
    if (!node || typeof node !== 'object') return [];
    if (node.t === 'op') pending.push(node.a, node.b);
    if (node.t !== 'agg') continue;
    if (!node.field) return [];
    const field = node.field;
    const column = model.tables.find(t => t.id === field.table)?.columns.find(c => c.name === field.column);
    if (!column || (column.dataType !== 'number' && node.agg !== 'count' && node.agg !== 'countDistinct')) return [];
    fields.set(JSON.stringify([field.table, field.column]), field);
  }
  return [...fields.values()];
}
