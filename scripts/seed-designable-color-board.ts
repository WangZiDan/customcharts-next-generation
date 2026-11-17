import { getStore } from "../server/src/store.ts";
import {
  datasetModel,
  textileTemplateDoc,
  TEXTILE_SOURCE,
} from "../server/src/textile/dataset.ts";
// 只新增可编辑示例配置，不访问来源库，也不覆盖用户已改过的示例。
const store = getStore(),
  id = "r_textile_template_example";
try {
  if (!store.getReport(id)) {
    const at = new Date().toISOString(),
      model = datasetModel(),
      doc = textileTemplateDoc(),
      name = "颜色看板 · 可编辑示例";
    store.saveReport({
      id,
      name,
      datasourceId: TEXTILE_SOURCE.id,
      model,
      doc,
      rev: 1,
      updatedAt: at,
      createdBy: null,
      published: { name, model, doc },
      publishedRev: 1,
      publishedAt: at,
      visibility: "users",
      viewerIds: [],
      allowExport: true,
    });
  }
  console.log(`可编辑颜色看板已就绪：/edit/${id}`);
} finally {
  store.close();
}
