/** Native link navigation: the input is position -1, results are 0..count-1. */
export function searchFocusIndex(key: string, current: number, count: number): number | null {
  if (!Number.isInteger(count) || count < 1) return null;
  const position = Math.max(-1, Math.min(count - 1, current));
  if (key === 'ArrowDown') return position >= count - 1 ? -1 : position + 1;
  if (key === 'ArrowUp') return position <= -1 ? count - 1 : position - 1;
  if (key === 'Home' && position >= 0) return -1;
  if (key === 'End' && position >= 0) return count - 1;
  return null;
}
