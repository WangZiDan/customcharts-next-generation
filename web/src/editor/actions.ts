import type { ModelDoc, Visual } from '../../../shared/types.ts';

/** 只刷外观，目标对象的文字、跳转和数据绑定保持自己的。 */
export function paintedFormat(source: Visual, target: Visual): Visual['format'] {
  const sourceFormat = structuredClone(source.format ?? {});
  const out = source.type === target.type ? sourceFormat : structuredClone(target.format ?? {});
  if (source.type !== target.type) {
    for (const key of ['title', 'background', 'border', 'shadow']) {
      if (key in sourceFormat) out[key] = sourceFormat[key];
      else delete out[key];
    }
  }
  // 文本内容不是外观。源对象的文字不能覆盖目标内容。
  if (out.title || target.format?.title?.text !== undefined) (out.title ??= {}).text = target.format?.title?.text;
  if (out.text || target.type === 'text') (out.text ??= {}).content = target.format?.text?.content;
  if (source.type === target.type && target.type === 'flowCard') {
    out.flow ??= {};
    for (const key of ['title', 'main', 'sub']) (out.flow[key] ??= {}).text = target.format?.flow?.[key]?.text;
    out.flow.link = target.format?.flow?.link;
  }
  return out;
}

export function withoutMissingFields(visual: Visual, model: ModelDoc): Visual {
  const out = structuredClone(visual);
  const exists = (f: { table: string; column: string } | undefined) => !!f && !!model.tables.find((t) => t.id === f.table)?.columns.some((c) => c.name === f.column);
  for (const well of Object.keys(out.wells)) out.wells[well] = out.wells[well]!.filter((i) => i.kind === 'measure' ? model.measures.some((m) => m.id === i.measureId) : exists(i.field));
  out.filters = out.filters.filter((f) => exists(f.field));
  const ids = new Set(Object.values(out.wells).flat().map((i) => i.id));
  if (out.sort && !ids.has(out.sort.itemId)) delete out.sort;
  if (out.topN && !ids.has(out.topN.itemId)) delete out.topN;
  return out;
}

/** Whether「移除失效字段」would actually change this visual (a broken field inside a measure does not count). */
export function hasRemovableMissingFields(visual: Visual, model: ModelDoc): boolean {
  const fixed = withoutMissingFields(visual, model);
  const parts = (v: Visual) => JSON.stringify([v.wells, v.filters, v.sort ?? null, v.topN ?? null]);
  return parts(fixed) !== parts(visual);
}
