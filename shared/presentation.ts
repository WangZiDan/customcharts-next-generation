import type { ReportDoc } from "./types.ts";

/** 兼容旧模板：隐藏业务写入按钮，不改动原业务记录。 */
export function presentationDoc(source: ReportDoc): ReportDoc {
  const doc = structuredClone(source);
  for (const page of doc.pages)
    for (const visual of page.visuals) {
      if (visual.cardTemplate)
        visual.cardTemplate.blocks = visual.cardTemplate.blocks.filter(
          (block) => block.action !== "maintain",
        );
    }
  return doc;
}
