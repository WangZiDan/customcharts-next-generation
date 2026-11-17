import {
  emptyMeasurement,
  lch,
  TEXTILE_STAGES,
  textileId,
  type ColorMeasurement,
  type TextileFlow,
} from "./textile.ts";

/** 全部为程序生成的演示数据，不代表实测。 */
export function textileDemo(id: string): TextileFlow {
  const at = new Date().toISOString();
  const measure = (name: string, index: number): ColorMeasurement => {
    const m = emptyMeasurement(name);
    m.measuredAt = at;
    m.lab = lch({
      l: 46 + index * 0.18,
      a: -19 + index * 0.22,
      b: -10 + index * 0.16,
      c: null,
      h: null,
    });
    m.displayColor = [
      "#267e89",
      "#2a818a",
      "#2c838b",
      "#2d7f88",
      "#32818a",
      "#2d8089",
      "#2b7d87",
    ][index % 7]!;
    m.spectrum = Array.from({ length: 31 }, (_, j) => ({
      wavelength: 400 + j * 10,
      reflectance: +(
        8 +
        27 * Math.exp(-(((j - 12) / 7) ** 2)) +
        5 * Math.exp(-(((j - 26) / 5) ** 2)) +
        index * 0.2
      ).toFixed(4),
    }));
    m.conditions = {
      ...m.conditions,
      illuminant: "D65",
      observer: "10°",
      geometry: "d/8",
      specular: "SCI",
      uv: "UV包含",
    };
    return m;
  };
  const standard = measure("目标色 · 演示数据", 0);
  const samples = TEXTILE_STAGES.map((stage, i) => {
    const m = measure(`${stage}首次测量 · 演示数据`, i + 1);
    const recipe = {
      id: textileId("recipe"),
      name: "配方 V1",
      createdAt: at,
      note: "仅用于界面演示",
      items: [
        {
          id: textileId("item"),
          name: "活性蓝（演示）",
          amount: +(1.8 + i * 0.02).toFixed(3),
          unit: "% owf",
        },
        {
          id: textileId("item"),
          name: "活性黄（演示）",
          amount: 0.32,
          unit: "% owf",
        },
        {
          id: textileId("item"),
          name: "匀染剂（演示）",
          amount: 1,
          unit: "g/L",
        },
      ],
    };
    m.recipeVersionId = recipe.id;
    return {
      id: textileId("sample"),
      name: `${stage} ${i === 0 ? "A" : "01"}`,
      stage,
      parentId: null as string | null,
      adopted: true,
      measurements: stage === "生产头缸方" ? [] : [m],
      activeMeasurementId: stage === "生产头缸方" ? null : m.id,
      recipes: [recipe],
      activeRecipeId: recipe.id,
      note:
        stage === "生产头缸方" ? "配方方案，颜色参考上游复样；尚未实测。" : "",
    };
  });
  samples.forEach((s, i) => {
    if (i) s.parentId = samples[i - 1]!.id;
  });
  const branch = structuredClone(samples[1]!);
  branch.id = textileId("sample");
  branch.name = "复样 02 · 备选";
  branch.adopted = false;
  branch.recipes = branch.recipes.map((r) => ({
    ...r,
    id: textileId("recipe"),
  }));
  branch.activeRecipeId = branch.recipes[0]!.id;
  branch.measurements = [measure("备选方案测量 · 演示数据", 5)];
  branch.activeMeasurementId = branch.measurements[0]!.id;
  branch.measurements[0]!.recipeVersionId = branch.activeRecipeId;
  samples.push(branch);
  return {
    id,
    name: "青碧色 · 从小样到成品",
    colorNumber: "DEMO-TEAL-01",
    orderNo: "演示任务",
    standards: [standard],
    activeStandardId: standard.id,
    samples,
    tolerance: null,
    revision: 0,
    updatedAt: at,
    publishedAt: null,
    publishedRevision: null,
    allowExport: true,
    visibility: "all",
    viewerIds: [],
    demo: true,
  };
}
