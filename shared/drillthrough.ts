import type { Cell, FilterDef, ModelDoc, ResultField, Visual } from "./types.ts";

export type DrillthroughResult =
  | { ok: true; filters: FilterDef[] }
  | { ok: false; error: string };

/** Missing bindings must never become SQL NULL or an unfiltered destination.
 * Keep invalid carry mappings in the document so authors can repair them.
 * An intentionally empty carry list still represents ordinary page navigation.
 */
export function resolveRowDrillthrough(
  visual: Pick<Visual, "wells" | "rowLink">,
  model: ModelDoc,
  fields: Pick<ResultField, "itemId">[],
  row: Cell[],
): DrillthroughResult {
  const filters: FilterDef[] = [];
  for (const carry of visual.rowLink?.carry ?? []) {
    const item = Object.values(visual.wells).flat().find(i => i.id === carry.itemId);
    const index = fields.findIndex(f => f.itemId === carry.itemId);
    const target = model.tables.find(t => t.id === carry.target.table);
    if (!item || index < 0 || row[index] === undefined ||
        !target?.columns.some(c => c.name === carry.target.column)) {
      return { ok: false, error: "无法跳转：关联字段已移除或当前结果缺少跳转值。请在设计器中检查「行点击跳转」的字段映射。" };
    }
    const value = row[index]!;
    filters.push({
      id: `nav_${carry.itemId}`,
      field: carry.target,
      op: value === null ? "isNull" : "eq",
      values: [value],
    });
  }
  return { ok: true, filters };
}
