/** No inferred targets or absolute-value conversion. The bar is bounded; the ratio is not. */
export function progressSummary(actual: unknown, target: unknown) {
  const finite = (v: unknown): number | null => typeof v === 'number' && Number.isFinite(v) ? v : null;
  const a = finite(actual), t = finite(target);
  const delta = a !== null && t !== null ? finite(a - t) : null;
  const percent = a !== null && t !== null && t > 0 ? finite(a / t * 100) : null;
  const reason = a === null ? '实际值缺失或无效' : t === null ? '目标值缺失或无效' : t === 0 ? '目标为零，不计算完成率' : t < 0 ? '目标为负，不计算完成率' : percent === null ? '完成率超出数值范围' : '';
  return { actual: a, target: t, delta, percent, bar: percent === null ? null : Math.max(0, Math.min(100, percent)), reason };
}
