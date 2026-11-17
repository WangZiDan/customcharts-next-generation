import assert from 'node:assert/strict';
import { test } from 'node:test';
import { distribution, summarize } from '../../scripts/benchmark-manufacturing-stats.ts';
test('benchmark nearest-rank percentiles preserve input and empty samples', () => {
  const values = [100, ...Array.from({ length: 99 }, (_, i) => i + 1)];
  assert.deepEqual(distribution(values), { samples: 100, p50: 50, p95: 95, p99: 99, max: 100 });
  assert.equal(values[0], 100);
  assert.deepEqual(distribution([]), { samples: 0, p50: null, p95: null, p99: null, max: null });
});
test('benchmark includes overload, HTTP failure, timeout, transport and invalid success', () => {
  const result = summarize([{ ms: 1, kind: 'ok', status: 200 }, { ms: 2, kind: 'status', status: 503 }, { ms: 3, kind: 'status', status: 403 }, { ms: 4, kind: 'timeout' }, { ms: 5, kind: 'other' }, { ms: 6, kind: 'validation', status: 200 }], 1000);
  assert.deepEqual(result.counts, { ok: 1, status: 2, timeout: 1, other: 1, validation: 1 });
  assert.deepEqual(result.statuses, { 200: 2, 503: 1, 403: 1 });
  assert.equal(result.attemptedPerSecond, 6);
  assert.equal(result.successfulPerSecond, 1);
  assert.equal(result.allLatencyMs.samples, 6);
  assert.equal(result.successfulLatencyMs.samples, 1);
});
