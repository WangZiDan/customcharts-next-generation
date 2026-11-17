import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { sourceColors, sourceRecipes } from "../src/textile/source.ts";
import type { Driver, QueryResult } from "../src/db/drivers.ts";

function fixture(
  query: (sql: string, params: unknown[]) => Promise<QueryResult>,
): Driver {
  const cols = {
    "color.sd_color": [
      "id",
      "color_name",
      "color_number",
      "lab_l",
      "lab_a",
      "lab_b",
      "color_r",
      "color_g",
      "color_b",
      "spectrums",
      "refllow",
      "viewing",
      "device_name",
    ],
    "color.formula_dtl": [
      "sd_color_id",
      "formula_id",
      "material_name",
      "dosage",
      "dosage_unit",
    ],
  };
  return {
    kind: "postgres",
    close: async () => {},
    serverVersion: async () => "",
    listForeignKeys: async () => [],
    listTables: async () => [
      { schema: "color", name: "sd_color", kind: "table", estRows: 1 },
      { schema: "color", name: "formula_dtl", kind: "table", estRows: 1 },
    ],
    listColumns: async () =>
      Object.fromEntries(
        Object.entries(cols).map(([t, names]) => [
          t,
          names.map((name) => ({
            name,
            dataType: "string" as const,
            dbType: "text",
            nullable: true,
          })),
        ]),
      ),
    query: async (sql, params = []) => {
      assert.match(sql, /^SELECT /);
      return query(sql, params);
    },
  };
}
describe("纺织：原库只读读取", () => {
  it("参数化搜索，保留零值，未明确的波长间隔和测量条件不推测", async () => {
    const d = fixture(async (sql, params) => {
      assert.match(sql, /LIMIT 30/);
      assert.doesNotMatch(sql, /needle/);
      assert.equal(params[0], "%needle!%%");
      return {
        columns: [],
        rows: [
          [
            "asset",
            "fixture",
            "code",
            0,
            3,
            4,
            0,
            0,
            0,
            "[0,0.5,1]",
            400,
            "未解析的条件",
            null,
          ],
        ],
      };
    });
    const [result] = await sourceColors(d, "fixture_ds", "needle%");
    assert.equal(result!.measurement.lab.l, 0);
    assert.equal(result!.measurement.displayColor, "#000000");
    assert.equal(result!.measurement.spectrum.length, 0);
    assert.deepEqual(result!.rawReflectance, [0, 0.5, 1]);
    assert.equal(result!.wavelengthStart, 400);
    assert.equal(result!.measurement.conditions.observer, null);
    assert.equal(result!.measurement.device.model, null);
  });
  it("只按已知色样关联读取配方，保留原用量单位，不把多个配方合在一起", async () => {
    const d = fixture(async (sql, params) => {
      assert.match(sql, /"sd_color_id"=\$1/);
      assert.deepEqual(params, ["asset"]);
      return {
        columns: [],
        rows: [
          ["f1", "dye", 0, "% owf"],
          ["f2", "agent", 1, "g/L"],
        ],
      };
    });
    const recipes = await sourceRecipes(d, "asset");
    assert.equal(recipes.length, 2);
    assert.equal(recipes[0]!.items[0]!.amount, 0);
    assert.equal(recipes[1]!.items[0]!.unit, "g/L");
  });
});
