import { randomBytes } from 'node:crypto';

/** Single-process, bounded cache generations. A token is not authorization: routes
 * revalidate actor/session/page/publication/ACL and normal query admission each time. */
export function createPageRefresh(options: { now?: () => number; maxEntries?: number; cooldownMs?: number; ttlMs?: number } = {}) {
  const now = options.now ?? Date.now, max = options.maxEntries ?? 1024, cooldown = options.cooldownMs ?? 10_000, ttl = options.ttlMs ?? 1_800_000;
  const entries = new Map<string, { binding: string; expires: number }>();
  const actors = new Map<string, number>();
  const latest = new Map<string,string>();
  const cleanup = (time: number) => {
    for (const [token, value] of entries) if (value.expires <= time) { entries.delete(token); if(latest.get(value.binding)===token)latest.delete(value.binding); }
    for (const [actor, at] of actors) if (time - at >= cooldown) actors.delete(actor);
  };
  return {
    issue(actor: string, binding: string) {
      const time = now(); cleanup(time);
      const previous = latest.get(binding);
      if (actors.has(actor) || actors.size >= max || (entries.size >= max && !previous)) return null;
      if(previous)entries.delete(previous);
      const token = randomBytes(32).toString('hex');
      entries.set(token, { binding, expires: time + ttl }); latest.set(binding,token); actors.set(actor, time);
      return { token, expiresAt: time + ttl, cooldownMs: cooldown };
    },
    valid(token: unknown, binding: string) {
      const time = now(); cleanup(time);
      return typeof token === 'string' && /^[0-9a-f]{64}$/.test(token) && entries.get(token)?.binding === binding;
    },
    stats: () => ({ entries: entries.size, actors: actors.size }),
  };
}
