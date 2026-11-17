import type { Cell } from '../../../shared/types.ts';
/** Competition ranks: 1,1,3. Database order/tie-break remains authoritative. */
export function rankedRows(rows: Cell[][], measureIndex: number) {
  let previous: number | undefined, rank = 0, index = 0;
  return rows.flatMap(row => {
    const value = row[measureIndex];
    if (typeof value !== 'number' || !Number.isFinite(value)) return [];
    index++;
    if (previous !== value) rank = index;
    previous = value;
    return [{ row, value, rank }];
  });
}
