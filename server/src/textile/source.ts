import type { Driver } from "../db/drivers.ts";
import { DIALECTS } from "../db/dialect.ts";
import {
  emptyMeasurement,
  textileId,
  validateSpectrum,
  type ColorMeasurement,
  type RecipeVersion,
} from "../../../shared/textile.ts";
import { TextileError } from "./model.ts";

const TABLE = { schema: "color", name: "sd_color" };
/** 只读导入候选，不依据未核实的阶段枚举自动接线。 */
export async function sourceColors(
  driver: Driver,
  datasourceId: string,
  query: string,
): Promise<
  {
    key: string;
    name: string;
    colorNumber: string;
    measurement: ColorMeasurement;
    rawReflectance: number[] | null;
    wavelengthStart: number | null;
  }[]
> {
  if (
    !(await driver.listTables()).some(
      (t) => t.schema === TABLE.schema && t.name === TABLE.name,
    )
  )
    throw new TextileError(
      "该数据源没有 color.sd_color 色样表，可用手工录入或光谱表格导入",
    );
  const columns = (await driver.listColumns([TABLE]))["color.sd_color"] ?? [];
  const names = new Set(columns.map((c) => c.name));
  const d = DIALECTS[driver.kind];
  const requested = [
    "id",
    "color_name",
    "color_number",
    "lab_l",
    "lab_a",
    "lab_b",
    "lch_c",
    "lch_h",
    "c_value",
    "h_value",
    "color_r",
    "color_g",
    "color_b",
    "spectrums",
    "refllow",
    "light_source_code",
    "viewing",
    "device_name",
  ];
  const selected = requested.filter((name) => names.has(name));
  if (!names.has("id")) throw new TextileError("色样表缺少标识字段");
  const fields = ["color_name", "color_number"].filter((name) =>
    names.has(name),
  );
  const params: unknown[] = [];
  const clauses =
    query && fields.length
      ? fields.map((name) => {
          params.push(`%${query.replace(/[!%_]/g, (c) => `!${c}`)}%`);
          return d.like(d.text(d.quote(name)), d.placeholder(params.length));
        })
      : [];
  const { top, tail } = d.limit(30);
  const result = await driver.query(
    `SELECT ${top}${selected.map((n) => d.quote(n)).join(",")} FROM ${d.table(TABLE.schema, TABLE.name)}${clauses.length ? ` WHERE (${clauses.join(" OR ")})` : ""} ORDER BY ${d.quote("id")}${tail}`,
    params,
  );
  const numeric = (v: unknown) =>
    v === null || v === undefined || v === "" || !Number.isFinite(Number(v))
      ? null
      : Number(v);
  return result.rows.map((row) => {
    const r = Object.fromEntries(selected.map((name, i) => [name, row[i]]));
    const m = emptyMeasurement(
      String(r.color_name || r.color_number || "库中色样"),
    );
    m.lab = {
      l: numeric(r.lab_l),
      a: numeric(r.lab_a),
      b: numeric(r.lab_b),
      c: numeric(r.lch_c ?? r.c_value),
      h: numeric(r.lch_h ?? r.h_value),
    };
    const rgb = [numeric(r.color_r), numeric(r.color_g), numeric(r.color_b)];
    if (rgb.every((n) => n !== null && n >= 0 && n <= 255))
      m.displayColor =
        "#" +
        rgb.map((n) => Math.round(n!).toString(16).padStart(2, "0")).join("");
    m.device.model = r.device_name ? String(r.device_name) : null;
    m.conditions.illuminant = r.light_source_code
      ? String(r.light_source_code)
      : null;
    // viewing 是未解析的仪器条件原文，不能擅自当作观察者角度。
    m.conditions.notes = r.viewing ? String(r.viewing) : null;
    m.source = { datasourceId, table: "color.sd_color", key: String(r.id) };
    let values: unknown = r.spectrums;
    if (typeof values === "string") {
      const raw = values;
      try {
        values = JSON.parse(raw);
      } catch {
        values = raw
          .split(/[,;\s]+/)
          .filter(Boolean)
          .map(Number);
      }
    }
    let rawReflectance: number[] | null = null;
    if (
      Array.isArray(values) &&
      values.length &&
      values.every((n) => typeof n === "number" && Number.isFinite(n))
    )
      rawReflectance = values as number[];
    else if (
      Array.isArray(values) &&
      values.every(
        (p) =>
          p && typeof p === "object" && "wavelength" in p && "reflectance" in p,
      )
    ) {
      try {
        m.spectrum = validateSpectrum(values);
      } catch {
        /* 保持缺失，不制造波长 */
      }
    }
    return {
      key: String(r.id),
      name: m.name,
      colorNumber: String(r.color_number ?? ""),
      measurement: m,
      rawReflectance,
      wavelengthStart: numeric(r.refllow),
    };
  });
}

export async function sourceRecipes(
  driver: Driver,
  key: string,
): Promise<RecipeVersion[]> {
  const t = { schema: "color", name: "formula_dtl" };
  if (
    !(await driver.listTables()).some(
      (x) => x.schema === t.schema && x.name === t.name,
    )
  )
    return [];
  const cols = (await driver.listColumns([t]))["color.formula_dtl"] ?? [];
  const known = new Set(cols.map((c) => c.name));
  if (!["sd_color_id", "material_name", "dosage"].every((c) => known.has(c)))
    return [];
  const fields = [
    "formula_id",
    "material_name",
    "dosage",
    "dosage_unit",
  ].filter((c) => known.has(c));
  const d = DIALECTS[driver.kind];
  const { top, tail } = d.limit(500);
  const result = await driver.query(
    `SELECT ${top}${fields.map((c) => d.quote(c)).join(",")} FROM ${d.table(t.schema, t.name)} WHERE ${d.quote("sd_color_id")}=${d.placeholder(1)}${tail}`,
    [key],
  );
  if (result.rows.length === 500)
    throw new TextileError(
      "关联配方超过500条明细，请先在源系统缩小范围，避免导入截断的配方",
    );
  const groups = new Map<string, RecipeVersion>();
  for (const row of result.rows) {
    const r = Object.fromEntries(fields.map((c, i) => [c, row[i]]));
    const group = String(r.formula_id ?? "source");
    let recipe = groups.get(group);
    if (!recipe) {
      recipe = {
        id: textileId("recipe"),
        name: `业务库配方 ${group}`,
        createdAt: new Date().toISOString(),
        note: `只读来源：color.formula_dtl；色样关联标识 ${key}`,
        items: [],
      };
      groups.set(group, recipe);
    }
    if (r.material_name === null || r.material_name === undefined) continue;
    const dosage =
      r.dosage === null || r.dosage === "" || !Number.isFinite(Number(r.dosage))
        ? null
        : Number(r.dosage);
    recipe.items.push({
      id: textileId("item"),
      name: String(r.material_name),
      amount: dosage,
      unit: String(r.dosage_unit ?? ""),
    });
  }
  return [...groups.values()].filter((r) => r.items.length);
}
