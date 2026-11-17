export class QueryBusyError extends Error {
  constructor(message = "查询繁忙，请稍后重试") { super(message); }
}

interface Pending {
  source: string;
  run(): void;
  timer?: ReturnType<typeof setTimeout>;
}

/** Per-process admission control. A slot is held until the driver actually settles. */
export function createQueryBudget({
  total = 32, perSource = 8, maxPending = 128, waitMs = 10_000,
}: { total?: number; perSource?: number; maxPending?: number; waitMs?: number } = {}) {
  let active = 0;
  const bySource = new Map<string, number>();
  const pending: Pending[] = [];

  const pump = () => {
    for (let i = 0; active < total && i < pending.length;) {
      const job = pending[i]!;
      if ((bySource.get(job.source) ?? 0) >= perSource) { i++; continue; }
      pending.splice(i, 1);
      clearTimeout(job.timer);
      active++;
      bySource.set(job.source, (bySource.get(job.source) ?? 0) + 1);
      job.run();
    }
  };

  return {
    execute<T>(source: string, task: () => Promise<T>): Promise<T> {
      const canStart = active < total && (bySource.get(source) ?? 0) < perSource;
      if (!canStart && pending.length >= maxPending)
        return Promise.reject(new QueryBusyError());
      return new Promise<T>((resolve, reject) => {
        const job: Pending = { source, run: () => {
          void Promise.resolve().then(task).then(resolve, reject).finally(() => {
            active--;
            const n = (bySource.get(source) ?? 1) - 1;
            if (n) bySource.set(source, n);
            else bySource.delete(source);
            pump();
          });
        } };
        pending.push(job);
        pump();
        if (pending.includes(job)) job.timer = setTimeout(() => {
          const i = pending.indexOf(job);
          if (i !== -1) {
            pending.splice(i, 1);
            reject(new QueryBusyError("排队超时，请稍后重试"));
          }
        }, waitMs);
      });
    },
  };
}
