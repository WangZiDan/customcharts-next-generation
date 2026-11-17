import type { ModelDoc, SystemDatasetConfig } from "../../shared/types.ts";
import { datasetModel, TEXTILE_SOURCE } from "./textile/dataset.ts";
import type { Store } from "./store.ts";

export function textileDatasetConfig(store: Store): SystemDatasetConfig {
  const saved = store.getSystemDataset(TEXTILE_SOURCE.id);
  const model = datasetModel();
  // 始终从当前物理模型开始，升级新增的字段也能出现；仅合并显示元数据。
  for (const table of model.tables) {
    const previous = saved?.model.tables.find((t) => t.id === table.id);
    if (!previous) continue;
    table.label = previous.label;
    table.description = previous.description;
    for (const column of table.columns) {
      const before = previous.columns.find((c) => c.name === column.name);
      if (before)
        Object.assign(column, {
          label: before.label,
          description: before.description,
          hidden: before.hidden,
        });
    }
  }
  return {
    name: saved?.name ?? TEXTILE_SOURCE.name,
    model,
    revision: saved?.revision ?? 0,
    updatedAt: saved?.updatedAt ?? TEXTILE_SOURCE.updatedAt,
  };
}

/** 允许改显示名、说明和默认隐藏，不允许用配置修改物理表、类型或关系。 */
export function readDatasetModel(input: unknown): ModelDoc {
  const model = datasetModel();
  const incoming = input as ModelDoc | undefined;
  if (
    !Array.isArray(incoming?.tables) ||
    incoming.tables.length !== model.tables.length
  )
    throw new Error("请保留系统数据集的全部表，表的取舍在具体看板模型中设置");
  const text = (value: unknown, max: number): string | undefined => {
    if (value === undefined || value === "") return undefined;
    if (typeof value !== "string" || value.length > max)
      throw new Error("显示名或说明格式不正确，或超出长度限制");
    return value.trim() || undefined;
  };
  const seen = new Set<string>();
  for (const candidate of incoming.tables) {
    const table = model.tables.find((t) => t.id === candidate?.id);
    if (
      !table ||
      seen.has(table.id) ||
      candidate.schema !== table.schema ||
      candidate.name !== table.name ||
      !Array.isArray(candidate.columns) ||
      candidate.columns.length !== table.columns.length
    )
      throw new Error("系统数据集的物理表和字段不可在显示配置中修改");
    seen.add(table.id);
    table.label = text(candidate.label, 120);
    table.description = text(candidate.description, 2000);
    const fields = new Set<string>();
    for (const candidateColumn of candidate.columns) {
      const column = table.columns.find(
        (c) => c.name === candidateColumn?.name,
      );
      if (
        !column ||
        fields.has(column.name) ||
        candidateColumn.dataType !== column.dataType ||
        candidateColumn.dbType !== column.dbType
      )
        throw new Error("系统数据集的物理表和字段不可在显示配置中修改");
      fields.add(column.name);
      if (
        candidateColumn.hidden !== undefined &&
        typeof candidateColumn.hidden !== "boolean"
      )
        throw new Error("字段的隐藏设置必须为布尔值");
      column.label = text(candidateColumn.label, 120);
      column.description = text(candidateColumn.description, 2000);
      column.hidden = candidateColumn.hidden || undefined;
    }
  }
  return model;
}
