import {
  TEXTILE_STAGES,
  validateSpectrum,
  type ColorMeasurement,
  type RecipeVersion,
  type TextileFlow,
  type TextileSample,
} from "../../../shared/textile.ts";

export class TextileError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}
const object = (v: unknown): Record<string, any> => {
  if (!v || typeof v !== "object" || Array.isArray(v))
    throw new TextileError("颜色流程数据格式不对");
  return v as Record<string, any>;
};
const text = (v: unknown, max = 200): string => {
  if (typeof v !== "string" || v.length > max)
    throw new TextileError("文字格式不对或内容过长");
  return v.trim();
};
const id = (v: unknown) => {
  const s = text(v, 100);
  if (!/^[A-Za-z0-9_-]+$/.test(s)) throw new TextileError("记录标识格式不对");
  return s;
};
const nullableText = (v: unknown, max = 200) =>
  v === null || v === undefined || v === "" ? null : text(v, max) || null;
const number = (v: unknown, min = -1e9, max = 1e9): number | null => {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v !== "number" || !Number.isFinite(v) || v < min || v > max)
    throw new TextileError(`数值须在 ${min} 到 ${max} 之间`);
  return v;
};
const array = (v: unknown, max: number): any[] => {
  if (!Array.isArray(v) || v.length > max)
    throw new TextileError("记录列表格式不对或条目过多");
  return v;
};
const unique = (items: { id: string }[]) => {
  if (new Set(items.map((x) => x.id)).size !== items.length)
    throw new TextileError("记录标识重复");
};
export function readMeasurement(input: unknown): ColorMeasurement {
  const m = object(input);
  const lab = object(m.lab);
  const device = object(m.device);
  const conditions = object(m.conditions);
  let spectrum;
  try {
    spectrum = validateSpectrum(
      array(m.spectrum, 2000).map((p) => ({
        wavelength: object(p).wavelength,
        reflectance: p.reflectance,
      })),
    );
  } catch (e) {
    throw new TextileError(e instanceof Error ? e.message : "光谱格式不对");
  }
  const displayColor = nullableText(m.displayColor, 7);
  if (displayColor && !/^#[0-9a-f]{6}$/i.test(displayColor))
    throw new TextileError("显示颜色须为 #RRGGBB");
  const measuredAt = nullableText(m.measuredAt, 50);
  if (measuredAt && !Number.isFinite(Date.parse(measuredAt)))
    throw new TextileError("测量时间格式不对");
  const recordedAt = text(m.recordedAt, 50);
  if (!Number.isFinite(Date.parse(recordedAt)))
    throw new TextileError("记录创建时间格式不对");
  const raw = m.rawSpectralData ? object(m.rawSpectralData) : null;
  const rawSpectralData = raw
    ? {
        reflectance: array(raw.reflectance, 2000).map((v) => {
          const n = number(v, 0, 200);
          if (n === null) throw new TextileError("原始反射率不能是空值");
          return n;
        }),
        wavelengthStart: number(raw.wavelengthStart, 100, 2500),
        wavelengthInterval: number(raw.wavelengthInterval, 0, 1000),
        unit:
          raw.unit === "percent"
            ? ("percent" as const)
            : raw.unit === "fraction"
              ? ("fraction" as const)
              : null,
      }
    : null;
  return {
    id: id(m.id),
    name: text(m.name),
    recordedAt,
    recipeVersionId:
      m.recipeVersionId === null || m.recipeVersionId === undefined
        ? null
        : id(m.recipeVersionId),
    measuredAt,
    displayColor,
    spectrum,
    rawSpectralData,
    lab: {
      l: number(lab.l, 0, 100),
      a: number(lab.a, -200, 200),
      b: number(lab.b, -200, 200),
      c: number(lab.c, 0, 300),
      h: number(lab.h, 0, 360),
    },
    device: {
      brand: nullableText(device.brand),
      model: nullableText(device.model),
      serial: nullableText(device.serial),
    },
    conditions: {
      illuminant: nullableText(conditions.illuminant),
      observer: nullableText(conditions.observer),
      geometry: nullableText(conditions.geometry),
      specular: nullableText(conditions.specular),
      uv: nullableText(conditions.uv),
      aperture: nullableText(conditions.aperture),
      backing: nullableText(conditions.backing),
      notes: nullableText(conditions.notes, 3000),
    },
    source: m.source
      ? {
          datasourceId: id(object(m.source).datasourceId),
          table: text(m.source.table),
          key: text(m.source.key, 500),
        }
      : null,
  };
}
function readRecipe(input: unknown): RecipeVersion {
  const r = object(input);
  const items = array(r.items, 300).map((raw) => {
    const item = object(raw);
    return {
      id: id(item.id),
      name: text(item.name),
      amount: number(item.amount, 0),
      unit: text(item.unit, 50),
    };
  });
  unique(items);
  return {
    id: id(r.id),
    name: text(r.name),
    createdAt: text(r.createdAt, 50),
    items,
    note: text(r.note, 3000),
  };
}
export function readFlow(input: unknown): TextileFlow {
  const f = object(input);
  const samples: TextileSample[] = array(f.samples, 200).map((raw) => {
    const s = object(raw);
    if (!TEXTILE_STAGES.includes(s.stage))
      throw new TextileError("样本阶段不对");
    const measurements = array(s.measurements, 100).map(readMeasurement);
    const recipes = array(s.recipes, 100).map(readRecipe);
    unique(measurements);
    unique(recipes);
    const activeMeasurementId =
      s.activeMeasurementId === null ? null : id(s.activeMeasurementId);
    const activeRecipeId =
      s.activeRecipeId === null ? null : id(s.activeRecipeId);
    if (
      activeMeasurementId &&
      !measurements.some((m) => m.id === activeMeasurementId)
    )
      throw new TextileError("选中的测量记录不存在");
    if (activeRecipeId && !recipes.some((r) => r.id === activeRecipeId))
      throw new TextileError("选中的配方版本不存在");
    for (const m of measurements)
      if (m.recipeVersionId && !recipes.some((r) => r.id === m.recipeVersionId))
        throw new TextileError("测量关联的配方版本不存在");
    return {
      id: id(s.id),
      name: text(s.name),
      stage: s.stage,
      parentId: s.parentId === null ? null : id(s.parentId),
      adopted: s.adopted === true,
      measurements,
      activeMeasurementId,
      recipes,
      activeRecipeId,
      note: text(s.note, 3000),
    };
  });
  unique(samples);
  for (const s of samples) {
    const seen = new Set([s.id]);
    let parent = s.parentId;
    while (parent) {
      if (seen.has(parent)) throw new TextileError("样本来源不能形成回路");
      seen.add(parent);
      const p = samples.find((n) => n.id === parent);
      if (!p) throw new TextileError("来源样本不存在");
      if (TEXTILE_STAGES.indexOf(p.stage) > TEXTILE_STAGES.indexOf(s.stage))
        throw new TextileError("来源样本不能来自后续阶段");
      parent = p.parentId;
    }
  }
  const standards = array(f.standards, 100).map(readMeasurement);
  unique([...standards, ...samples.flatMap((s) => s.measurements)]);
  unique(samples.flatMap((s) => s.recipes));
  const activeStandardId =
    f.activeStandardId === null ? null : id(f.activeStandardId);
  if (activeStandardId && !standards.some((s) => s.id === activeStandardId))
    throw new TextileError("目标色版本不存在");
  if (!Number.isInteger(f.revision) || f.revision < 0)
    throw new TextileError("版本号不对");
  const viewerIds = array(f.viewerIds, 1000).map(id);
  return {
    id: id(f.id),
    name: text(f.name) || "未命名颜色流程",
    colorNumber: text(f.colorNumber),
    orderNo: text(f.orderNo),
    standards,
    activeStandardId,
    samples,
    tolerance: number(f.tolerance, 0, 100),
    revision: f.revision,
    updatedAt: text(f.updatedAt, 50),
    publishedAt: nullableText(f.publishedAt, 50),
    publishedRevision: number(f.publishedRevision, 0),
    allowExport: f.allowExport !== false,
    visibility: f.visibility === "users" ? "users" : "all",
    viewerIds,
    demo: f.demo === true,
  };
}

/** 已保存的测量和配方是历史事实；修改必须另存新版本。 */
export function preserveHistory(before: TextileFlow, after: TextileFlow): void {
  const checks: [{ id: string }[], { id: string }[], string][] = [
    [
      [...before.standards, ...before.samples.flatMap((s) => s.measurements)],
      [...after.standards, ...after.samples.flatMap((s) => s.measurements)],
      "测量",
    ],
    [
      before.samples.flatMap((s) => s.recipes),
      after.samples.flatMap((s) => s.recipes),
      "配方",
    ],
  ];
  for (const [old, next, label] of checks)
    for (const record of old) {
      const found = next.find((r) => r.id === record.id);
      if (!found || JSON.stringify(found) !== JSON.stringify(record))
        throw new TextileError(`已保存的${label}不能覆盖或删除，请新增版本`);
    }
  for (const s of before.samples)
    if (!after.samples.some((n) => n.id === s.id))
      throw new TextileError("已有样本需保留，可标为未采用");
  for (const sample of before.samples) {
    const next = after.samples.find((s) => s.id === sample.id)!;
    if (
      sample.measurements.some(
        (m) => !next.measurements.some((n) => n.id === m.id),
      ) ||
      sample.recipes.some((r) => !next.recipes.some((n) => n.id === r.id))
    )
      throw new TextileError("已有测量或配方不能移到其他样本");
  }
  if (before.standards.some((m) => !after.standards.some((n) => n.id === m.id)))
    throw new TextileError("已有目标色版本不能移到其他样本");
}
