import type { QueryResult } from '../db/drivers.ts';

export interface QueryCacheOptions {
  ttlMs?: number;
  maxEntries?: number;
  maxBytes?: number;
  maxCells?: number;
  maxEntryBytes?: number;
  maxEntryCells?: number;
  now?: () => number;
}

/** Bounded result retention, not a limit on the driver's working memory.
 * TTL starts at admission as before. Pending entries deduplicate until completion;
 * a result arriving after its TTL is returned to callers but not retained.
 */
export function createQueryCache(options: QueryCacheOptions = {}) {
  const ttl = options.ttlMs ?? 45_000;
  const maxEntries = options.maxEntries ?? 400;
  const maxBytes = options.maxBytes ?? 32 * 1024 * 1024;
  const maxCells = options.maxCells ?? 500_000;
  const maxEntryBytes = options.maxEntryBytes ?? 2 * 1024 * 1024;
  const maxEntryCells = options.maxEntryCells ?? 50_000;
  const now = options.now ?? Date.now;
  type Entry = { at: number; pending: boolean; bytes: number; cells: number; value: Promise<QueryResult> };
  const entries = new Map<string, Entry>();
  let bytes = 0, cells = 0;
  const remove = (key: string, expected?: Entry) => {
    const entry = entries.get(key);
    if (!entry || (expected && entry !== expected)) return;
    entries.delete(key);
    bytes -= entry.bytes;
    cells -= entry.cells;
  };
  const evictSettled = () => {
    for (const [key, entry] of entries) if (!entry.pending) { remove(key); return true; }
    return false;
  };
  const sizeOf = (value: QueryResult) => {
    // Conservative accounting units: UTF-16 text + slots/row overhead, not a heap profiler.
    let usedBytes = 64, usedCells = 0;
    for (const column of value.columns) {
      usedBytes += 16 + column.length * 2;
      if (usedBytes > maxEntryBytes) return null;
    }
    for (const row of value.rows) {
      usedCells += row.length;
      usedBytes += 32 + row.length * 16;
      if (usedCells > maxEntryCells || usedBytes > maxEntryBytes) return null;
      for (const cell of row) {
        if (typeof cell === 'string') usedBytes += cell.length * 2;
        if (usedBytes > maxEntryBytes) return null;
      }
    }
    return { bytes: usedBytes, cells: usedCells };
  };
  return {
    get(key: string, load: () => Promise<QueryResult>): Promise<QueryResult> {
      const time = now(), hit = entries.get(key);
      if (hit && (hit.pending || time - hit.at < ttl)) return hit.value;
      if (hit) remove(key, hit);
      for (const [otherKey, entry] of entries) if (!entry.pending && time - entry.at >= ttl) remove(otherKey, entry);
      while (entries.size >= maxEntries && evictSettled()) { /* never drop pending deduplication */ }
      // All slots pending: query admission is handled separately; don't evict a live entry.
      if (entries.size >= maxEntries) return Promise.resolve().then(load);
      const entry: Entry = { at: time, pending: true, bytes: 0, cells: 0, value: null! };
      entry.value = Promise.resolve().then(load).then((result) => {
        if (entries.get(key) !== entry) return result; // clear/replacement must win
        const size = sizeOf(result);
        if (!size || now() - entry.at >= ttl) {
          remove(key, entry);
          return result;
        }
        entry.pending = false;
        entry.bytes = size.bytes; entry.cells = size.cells;
        bytes += size.bytes; cells += size.cells;
        while ((bytes > maxBytes || cells > maxCells) && evictSettled()) { /* oldest settled first */ }
        return result;
      }, (error: unknown) => {
        remove(key, entry); // a late rejection cannot delete a newer request
        throw error;
      });
      entries.set(key, entry);
      return entry.value;
    },
    clear(matches?: (key: string) => boolean): void {
      for (const key of entries.keys()) if (!matches || matches(key)) remove(key);
    },
    stats: () => ({ entries: entries.size, bytes, cells }),
  };
}
