/** 色样、配方和测量分开留存；缺失信息用 null，不用 0 代替。 */
export const TEXTILE_STAGES = [
  "小样",
  "复样",
  "生产头缸方",
  "出缸样",
  "后整理样",
  "成品样",
] as const;
export type TextileStage = (typeof TEXTILE_STAGES)[number];
export interface SpectralPoint {
  wavelength: number;
  reflectance: number;
}
export interface ColorMeasurement {
  id: string;
  name: string;
  recordedAt: string;
  recipeVersionId: string | null;
  measuredAt: string | null;
  lab: {
    l: number | null;
    a: number | null;
    b: number | null;
    c: number | null;
    h: number | null;
  };
  displayColor: string | null;
  spectrum: SpectralPoint[];
  rawSpectralData: {
    reflectance: number[];
    wavelengthStart: number | null;
    wavelengthInterval: number | null;
    unit: "percent" | "fraction" | null;
  } | null;
  device: { brand: string | null; model: string | null; serial: string | null };
  conditions: {
    illuminant: string | null;
    observer: string | null;
    geometry: string | null;
    specular: string | null;
    uv: string | null;
    aperture: string | null;
    backing: string | null;
    notes: string | null;
  };
  source: { datasourceId: string; table: string; key: string } | null;
}
export interface RecipeItem {
  id: string;
  name: string;
  amount: number | null;
  unit: string;
}
export interface RecipeVersion {
  id: string;
  name: string;
  createdAt: string;
  items: RecipeItem[];
  note: string;
}
export interface TextileSample {
  id: string;
  name: string;
  stage: TextileStage;
  parentId: string | null;
  adopted: boolean;
  measurements: ColorMeasurement[];
  activeMeasurementId: string | null;
  recipes: RecipeVersion[];
  activeRecipeId: string | null;
  note: string;
}
export interface TextileFlow {
  id: string;
  name: string;
  colorNumber: string;
  orderNo: string;
  standards: ColorMeasurement[];
  activeStandardId: string | null;
  samples: TextileSample[];
  tolerance: number | null;
  revision: number;
  updatedAt: string;
  publishedAt: string | null;
  publishedRevision: number | null;
  allowExport: boolean;
  visibility: "all" | "users";
  viewerIds: string[];
  demo: boolean;
}
export type TextileSummary = Pick<
  TextileFlow,
  | "id"
  | "name"
  | "colorNumber"
  | "orderNo"
  | "revision"
  | "updatedAt"
  | "publishedAt"
  | "publishedRevision"
  | "demo"
> & { sampleCount: number };

export const textileId = (prefix: string) =>
  `${prefix}_${globalThis.crypto.randomUUID().replaceAll("-", "").slice(0, 16)}`;
export function emptyMeasurement(name = "测量记录"): ColorMeasurement {
  return {
    id: textileId("measure"),
    name,
    recordedAt: new Date().toISOString(),
    recipeVersionId: null,
    measuredAt: null,
    lab: { l: null, a: null, b: null, c: null, h: null },
    displayColor: null,
    spectrum: [],
    rawSpectralData: null,
    device: { brand: null, model: null, serial: null },
    conditions: {
      illuminant: null,
      observer: null,
      geometry: null,
      specular: null,
      uv: null,
      aperture: null,
      backing: null,
      notes: null,
    },
    source: null,
  };
}
export const activeMeasurement = (sample: TextileSample) =>
  sample.measurements.find((m) => m.id === sample.activeMeasurementId) ?? null;
export const activeRecipe = (sample: TextileSample) =>
  sample.recipes.find((m) => m.id === sample.activeRecipeId) ?? null;
export const activeStandard = (flow: TextileFlow) =>
  flow.standards.find((m) => m.id === flow.activeStandardId) ?? null;

export function lch(lab: ColorMeasurement["lab"]): ColorMeasurement["lab"] {
  const { a, b } = lab;
  if (a === null || b === null) return lab;
  const chroma = Math.hypot(a, b);
  return {
    ...lab,
    c: lab.c ?? chroma,
    h:
      lab.h ??
      (chroma < 1e-12
        ? null
        : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360),
  };
}

/** 接受两列 CSV/TSV/空格表格，明确单位，不插值、不补波长。 */
export function parseSpectralTable(
  text: string,
  unit: "percent" | "fraction" = "percent",
): SpectralPoint[] {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .filter((s) => s.trim());
  const points: SpectralPoint[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i]!.trim().replace(/^\uFEFF/, "");
    const cells = /[,;\t]/.test(line)
      ? line.split(/[,;\t]/).map((s) => s.trim())
      : line.split(/\s+/);
    if (i === 0 && /波长|wavelength|reflectance|反射率/i.test(cells.join(" ")))
      continue;
    if (
      cells.length !== 2 ||
      cells.some((c) => c === "" || !Number.isFinite(Number(c)))
    )
      throw new Error(`光谱第 ${i + 1} 行需要两列数字：波长、反射率`);
    points.push({
      wavelength: Number(cells[0]),
      reflectance: Number(cells[1]) * (unit === "fraction" ? 100 : 1),
    });
  }
  return validateSpectrum(points);
}
export function validateSpectrum(points: SpectralPoint[]): SpectralPoint[] {
  if (points.length > 2000) throw new Error("一次测量最多 2000 个波长点");
  const sorted = points
    .map((p) => ({ ...p }))
    .sort((a, b) => a.wavelength - b.wavelength);
  for (let i = 0; i < sorted.length; i++) {
    const p = sorted[i]!;
    if (
      !Number.isFinite(p.wavelength) ||
      p.wavelength < 100 ||
      p.wavelength > 2500 ||
      !Number.isFinite(p.reflectance) ||
      p.reflectance < 0 ||
      p.reflectance > 200
    )
      throw new Error(
        "波长须在 100–2500 nm，反射率须在 0–200%（允许荧光样大于100%）",
      );
    if (i && p.wavelength === sorted[i - 1]!.wavelength)
      throw new Error(`波长 ${p.wavelength} nm 重复`);
  }
  return sorted;
}

/** 只比较明确相同的计算与测量条件；未知条件不能当作相同。 */
export function comparable(a: ColorMeasurement, b: ColorMeasurement): boolean {
  const keys = [
    "illuminant",
    "observer",
    "geometry",
    "specular",
    "uv",
  ] as const;
  return (
    keys.every(
      (k) => !!a.conditions[k] && a.conditions[k] === b.conditions[k],
    ) &&
    (["aperture", "backing"] as const).every(
      (k) =>
        (!a.conditions[k] && !b.conditions[k]) ||
        a.conditions[k] === b.conditions[k],
    )
  );
}
