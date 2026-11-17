/** Missing/overflow interrupts the cumulative chain; it is never a zero change. */
export function waterfallSteps(values: unknown[], truncated: boolean) {
  let running = 0, stopped = false;
  const steps = values.map((delta) => {
    if (stopped || typeof delta !== 'number' || !Number.isFinite(delta) || !Number.isFinite(running + delta)) { stopped = true; return null; }
    const start = running; running += delta;
    return { start, end: running, delta };
  });
  return { steps, complete: !stopped && !truncated && values.length > 0, total: running, stopped };
}
