/** Deterministic reporting only: no latency thresholds or discarded failures. */
export type Outcome = { ms: number; kind: 'ok' | 'status' | 'timeout' | 'other' | 'validation'; status?: number; detail?: string };
export function distribution(values: number[]) {
  const sorted = [...values].sort((a, b) => a - b);
  const at = (p: number) => sorted.length ? sorted[Math.ceil(sorted.length * p) - 1]! : null;
  return { samples: sorted.length, p50: at(.5), p95: at(.95), p99: at(.99), max: sorted.at(-1) ?? null };
}
export function summarize(outcomes: Outcome[], elapsedMs: number) {
  const counts = { ok: 0, status: 0, timeout: 0, other: 0, validation: 0 };
  const statuses: Record<string, number> = {};
  for (const o of outcomes) {
    counts[o.kind]++;
    if (o.status !== undefined) statuses[o.status] = (statuses[o.status] ?? 0) + 1;
  }
  return { attempted: outcomes.length, counts, statuses, elapsedMs,
    attemptedPerSecond: outcomes.length * 1000 / elapsedMs, successfulPerSecond: counts.ok * 1000 / elapsedMs,
    allLatencyMs: distribution(outcomes.map(o => o.ms)),
    successfulLatencyMs: distribution(outcomes.filter(o => o.kind === 'ok').map(o => o.ms)) };
}
