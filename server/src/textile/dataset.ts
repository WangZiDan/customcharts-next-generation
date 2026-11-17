import { DatabaseSync } from "node:sqlite";
import type {
  Cell,
  DbColumnInfo,
  ModelDoc,
  ReportDoc,
  Visual,
} from "../../../shared/types.ts";
import {
  activeMeasurement,
  activeRecipe,
  activeStandard,
  comparable,
  TEXTILE_STAGES,
  lch,
} from "../../../shared/textile.ts";
import { measurementColor, deltaE00 } from "../../../shared/textile-color.ts";
import {
  defaultCardTemplate,
  cardBlock,
} from "../../../shared/card-template.ts";
import type { Driver } from "../db/drivers.ts";
import type { StoredDataSource, StoredUser } from "../store.ts";
import type { TextileStore } from "./store.ts";
import { sha256 } from "../crypto.ts";

export const TEXTILE_SOURCE: StoredDataSource = {
  id: "builtin_textile",
  name: "已有纺织数据（只读）",
  kind: "sqlite",
  mode: "env",
  envVar: "BUILTIN_TEXTILE",
  secretEnc: null,
  createdAt: "2026-11-15T00:00:00Z",
  updatedAt: "2026-11-15T00:00:00Z",
};
const columns: Record<string, Record<string, string>> = {
  orders: {
    id: "订单标识",
    order_no: "订单号",
    kind: "订单类型",
    customer: "客户",
    due_date: "订单交期",
  },
  lines: {
    id: "明细标识",
    order_id: "订单标识",
    line_no: "行号",
    color_no: "色号",
    color_name: "颜色名称",
    material: "布种／面料",
    quantity: "数量",
    unit: "单位",
    due_date: "明细交期",
  },
  batches: {
    id: "批次标识",
    line_id: "明细标识",
    batch: "批次／缸次",
    purpose: "任务类型",
    parent_id: "来源批次",
    confirmed_at: "确认时间",
  },
  samples: {
    id: "样本标识",
    flow_id: "批次标识",
    line_id: "明细标识",
    order_id: "订单标识",
    parent_id: "来源样本",
    name: "样本名称",
    stage: "阶段",
    stage_index: "阶段顺序",
    delta_e00: "ΔE00（条件一致时）",
    tolerance: "色差限值",
    quality: "色差判定",
    adopted: "是否采用",
    order_no: "订单号",
    color_no: "色号",
    color_name: "颜色名称",
    customer: "客户",
    material: "面料",
    quantity: "订单数量",
    unit: "单位",
    due_date: "交期",
    batch: "批次／缸次",
    color: "屏幕近似色",
    lab_l: "L*",
    lab_a: "a*",
    lab_b: "b*",
    lch_c: "C*",
    lch_h: "h°",
    spectrum: "波长反射率（JSON，%R）",
    recipe: "配方明细（JSON）",
    recipe_name: "配方版本",
    device_brand: "测色仪品牌",
    device_model: "测色仪型号",
    device_serial: "设备编号",
    illuminant: "光源",
    observer: "观察者",
    geometry: "测量几何",
    specular: "SCI／SCE",
    uv: "UV条件",
    aperture: "孔径",
    backing: "衬底",
    condition_notes: "测量条件备注",
    measured_at: "测量时间",
    recorded_at: "记录时间",
    raw_spectrum: "原始反射率（JSON）",
    wavelength_start: "起始波长",
    wavelength_step: "波长间隔",
    spectrum_unit: "原始反射率单位",
  },
};
columns.measurements = {
  ...columns.samples!,
  sample_id: "样本标识",
  measurement_name: "测量记录名称",
  is_current: "是否当前测量",
};
const numberCols = new Set([
  "stage_index",
  "delta_e00",
  "tolerance",
  "quantity",
  "lab_l",
  "lab_a",
  "lab_b",
  "lch_c",
  "lch_h",
  "wavelength_start",
  "wavelength_step",
]);
const booleanCols = new Set(["adopted", "is_current"]);
export const datasetModel = (): ModelDoc => ({
  tables: Object.entries(columns).map(([name, cols], i) => ({
    id: name,
    schema: "textile",
    name,
    kind: "table",
    label: (
      {
        orders: "订单",
        lines: "色号明细",
        batches: "批次／缸次",
        samples: "当前确认样本",
        measurements: "测量历史",
      } as Record<string, string>
    )[name],
    x: 40 + i * 250,
    y: 40,
    columns: Object.entries(cols).map(([name, label]) => ({
      name,
      label,
      dataType: numberCols.has(name)
        ? "number"
        : booleanCols.has(name)
          ? "boolean"
          : "string",
      dbType: numberCols.has(name) ? "REAL" : "TEXT",
      nullable: true,
      defaultAgg: "none",
    })),
  })),
  relationships: [
    ["lines", "order_id", "orders"],
    ["batches", "line_id", "lines"],
    ["samples", "flow_id", "batches"],
    ["measurements", "sample_id", "samples"],
  ].map(([fromTable, fromColumn, toTable], i) => ({
    id: `builtin_rel_${i}`,
    fromTable: fromTable!,
    fromColumn: fromColumn!,
    fromCard: "many",
    toTable: toTable!,
    toColumn: "id",
    toCard: "one",
    active: true,
  })),
  measures: [],
});

export function textileDataset(
  store: TextileStore,
  user?: StoredUser,
): Driver & { cacheKey: string } {
  const flows = store.all().flatMap((d) => {
    const f = store.get(d.id, true);
    return f &&
      (!user ||
        user.role === "editor" ||
        f.visibility === "all" ||
        f.viewerIds.includes(user.id))
      ? [f]
      : [];
  });
  const links = store.orders.links(),
    orders = store.orders.all();
  const data: Record<string, Record<string, Cell>[]> = Object.fromEntries(
    Object.keys(columns).map((k) => [k, []]),
  );
  const visibleLines = new Set(
    links
      .filter((l) => flows.some((f) => f.id === l.flowId))
      .map((l) => l.lineId),
  );
  for (const o of orders) {
    const lines = o.lines.filter(
      (l) => !user || user.role === "editor" || visibleLines.has(l.id),
    );
    if (!lines.length) continue;
    data.orders!.push({
      id: o.id,
      order_no: o.orderNo,
      kind: o.kind,
      customer: o.customer,
      due_date: o.dueDate,
    });
    for (const l of lines)
      data.lines!.push({
        id: l.id,
        order_id: o.id,
        line_no: l.lineNo,
        color_no: l.colorNo,
        color_name: l.colorName,
        material: l.material,
        quantity: l.quantity,
        unit: l.unit,
        due_date: l.dueDate ?? o.dueDate,
      });
  }
  for (const f of flows) {
    const link = links.find((l) => l.flowId === f.id),
      order = orders.find((o) => o.lines.some((l) => l.id === link?.lineId)),
      line = order?.lines.find((l) => l.id === link?.lineId);
    data.batches!.push({
      id: f.id,
      line_id: link?.lineId ?? null,
      batch: link?.batch ?? f.name,
      purpose: link?.purpose ?? "normal",
      parent_id: link?.parentFlowId ?? null,
      confirmed_at: f.publishedAt,
    });
    for (const s of f.samples) {
      const base = {
        id: s.id,
        flow_id: f.id,
        line_id: line?.id ?? null,
        order_id: order?.id ?? null,
        parent_id: s.parentId,
        name: s.name,
        stage: s.stage,
        stage_index: TEXTILE_STAGES.indexOf(s.stage),
        adopted: s.adopted,
        order_no: order?.orderNo ?? f.orderNo,
        color_no: line?.colorNo ?? f.colorNumber,
        color_name: line?.colorName ?? null,
        customer: order?.customer ?? null,
        material: line?.material ?? null,
        quantity: line?.quantity ?? null,
        unit: line?.unit ?? null,
        due_date: line?.dueDate ?? order?.dueDate ?? null,
        batch: link?.batch ?? f.name,
      };
      const record = (m: ReturnType<typeof activeMeasurement>) => {
        const target = activeStandard(f),
          de =
            m && target && comparable(m, target)
              ? deltaE00(m.lab, target.lab)
              : null;
        const lab = m ? lch(m.lab) : null;
        const recipe = m?.recipeVersionId
          ? (s.recipes.find((r) => r.id === m.recipeVersionId) ?? null)
          : activeRecipe(s);
        return {
          ...base,
          color: measurementColor(m),
          delta_e00: de,
          tolerance: f.tolerance,
          quality: !m
            ? "未测"
            : de === null
              ? "条件待补或不一致"
              : f.tolerance === null
                ? "未设限值"
                : de <= f.tolerance
                  ? "符合限值"
                  : "超差",
          lab_l: lab?.l ?? null,
          lab_a: lab?.a ?? null,
          lab_b: lab?.b ?? null,
          lch_c: lab?.c ?? null,
          lch_h: lab?.h ?? null,
          spectrum: m?.spectrum.length ? JSON.stringify(m.spectrum) : null,
          recipe: recipe ? JSON.stringify(recipe.items) : null,
          recipe_name: recipe?.name ?? null,
          device_brand: m?.device.brand ?? null,
          device_model: m?.device.model ?? null,
          device_serial: m?.device.serial ?? null,
          illuminant: m?.conditions.illuminant ?? null,
          observer: m?.conditions.observer ?? null,
          geometry: m?.conditions.geometry ?? null,
          specular: m?.conditions.specular ?? null,
          uv: m?.conditions.uv ?? null,
          aperture: m?.conditions.aperture ?? null,
          backing: m?.conditions.backing ?? null,
          condition_notes: m?.conditions.notes ?? null,
          measured_at: m?.measuredAt ?? null,
          recorded_at: m?.recordedAt ?? null,
          raw_spectrum: m?.rawSpectralData
            ? JSON.stringify(m.rawSpectralData.reflectance)
            : null,
          wavelength_start: m?.rawSpectralData?.wavelengthStart ?? null,
          wavelength_step: m?.rawSpectralData?.wavelengthInterval ?? null,
          spectrum_unit: m?.rawSpectralData?.unit ?? null,
        };
      };
      data.samples!.push(record(activeMeasurement(s)));
      for (const m of s.measurements)
        data.measurements!.push({
          ...record(m),
          id: m.id,
          sample_id: s.id,
          measurement_name: m.name,
          is_current: m.id === s.activeMeasurementId,
        });
    }
  }
  const model = datasetModel();
  return {
    kind: "sqlite",
    cacheKey: sha256(JSON.stringify(data)),
    async listTables() {
      return model.tables.map((t) => ({
        schema: t.schema,
        name: t.name,
        kind: "table",
        estRows: data[t.name]!.length,
        comment: t.label,
      }));
    },
    async listColumns(tables) {
      return Object.fromEntries(
        tables
          .filter((t) => t.schema === "textile" && columns[t.name])
          .map((t) => [
            `textile.${t.name}`,
            model.tables.find((m) => m.name === t.name)!
              .columns as DbColumnInfo[],
          ]),
      );
    },
    async listForeignKeys() {
      return model.relationships.map((r) => ({
        schema: "textile",
        table: r.fromTable,
        column: r.fromColumn,
        refSchema: "textile",
        refTable: r.toTable,
        refColumn: r.toColumn,
      }));
    },
    async serverVersion() {
      return "内置只读 SQLite";
    },
    async close() {},
    async query(sql, params = []) {
      if (!/^\s*(SELECT|WITH)\b/i.test(sql) || /;\s*\S/.test(sql))
        throw new Error("内置数据源仅支持单条只读查询");
      const db = new DatabaseSync(":memory:");
      try {
        db.exec("ATTACH DATABASE ':memory:' AS textile");
        for (const [name, cols] of Object.entries(columns)) {
          const names = Object.keys(cols);
          db.exec(
            `CREATE TABLE textile."${name}"(${names.map((k) => `"${k}" ${numberCols.has(k) ? "REAL" : "TEXT"}`).join(",")})`,
          );
          const put = db.prepare(
            `INSERT INTO textile."${name}" VALUES(${names.map(() => "?").join(",")})`,
          );
          for (const row of data[name]!)
            put.run(
              ...names.map((k) =>
                typeof row[k] === "boolean" ? Number(row[k]) : (row[k] ?? null),
              ),
            );
        }
        db.exec("PRAGMA query_only=ON");
        const statement = db.prepare(sql);
        const rows = statement.all(
          ...(params.map((v) => (typeof v === "boolean" ? Number(v) : v)) as (
            string | number | null
          )[]),
        );
        const names = statement.columns().map((c) => c.name);
        return {
          columns: names,
          rows: rows.map((r) => names.map((n) => r[n] as Cell)),
        };
      } finally {
        db.close();
      }
    },
  };
}
export function textileTemplateDoc(): ReportDoc {
  const item = (table: string, column: string) => ({
    id: `${table}_${column}`,
    kind: "column" as const,
    field: { table, column },
    agg: "none" as const,
  });
  const card: Visual = {
    id: "sample_cards",
    type: "colorCards",
    x: 24,
    y: 28,
    w: 1232,
    h: 1320,
    z: 1,
    wells: {
      fields: Object.keys(columns.samples!).map((k) => item("samples", k)),
    },
    filters: [],
    format: { title: { show: false } },
    cardTemplate: defaultCardTemplate(),
    sort: { itemId: "samples_stage_index", dir: "asc" },
  };
  const t = card.cardTemplate!;
  t.keyItemId = "samples_id";
  t.parentItemId = "samples_parent_id";
  for (const b of t.blocks) {
    if (b.kind === "swatch") {
      b.bindings.color = "samples_color";
      b.bindings.title = "samples_stage";
    }
    if (b.kind === "text") {
      b.text = "";
      b.bindings.value = "samples_name";
    }
    if (b.kind === "lab")
      for (const key of ["l", "a", "b", "c", "h"])
        b.bindings[key] =
          `samples_${key === "c" ? "lch_c" : key === "h" ? "lch_h" : `lab_${key}`}`;
    if (b.kind === "spectrum") {
      b.bindings.json = "samples_spectrum";
      b.spectrumUnit = "percent";
    }
    if (b.kind === "recipe") b.bindings.json = "samples_recipe";
    if (b.kind === "button") {
      b.text = "查看测量历史";
      b.link = {
        pageId: "history",
        carry: [
          {
            itemId: "samples_id",
            target: { table: "measurements", column: "sample_id" },
          },
        ],
      };
    }
  }
  t.height = 584;
  for (const [action, text, x] of [["qtx", "下载当前 QTX", 12]] as const) {
    const b = cardBlock("button");
    b.action = action;
    b.text = text;
    b.title = text;
    b.x = x;
    b.y = 539;
    b.w = 142;
    b.h = 30;
    b.bindings.sample = "samples_id";
    if (action === "qtx")
      b.condition = { itemId: "samples_spectrum", op: "notEmpty", value: null };
    t.blocks.push(b);
  }
  const order: Visual = {
    id: "order_table",
    type: "table",
    x: 24,
    y: 24,
    w: 1232,
    h: 640,
    z: 1,
    wells: {
      columns: [
        ...["order_no", "customer", "due_date"].map((k) => item("orders", k)),
        ...["id", "color_no", "color_name", "material", "quantity", "unit"].map(
          (k) => item("lines", k),
        ),
      ],
    },
    filters: [],
    format: { title: { show: true, text: "订单与色号（可自由修改）" } },
    rowLink: {
      pageId: "colors",
      carry: [
        { itemId: "lines_id", target: { table: "samples", column: "line_id" } },
      ],
    },
  };
  const history: Visual = {
    ...structuredClone(card),
    id: "history_cards",
    wells: {
      fields: Object.keys(columns.measurements!).map((k) =>
        item("measurements", k),
      ),
    },
  };
  for (const b of history.cardTemplate!.blocks) {
    b.id = `history_${b.id}`;
    for (const [key, value] of Object.entries(b.bindings))
      b.bindings[key] = value.replace("samples_", "measurements_");
    if (b.kind === "button") b.text = "测量历史";
    delete b.link;
  }
  history.cardTemplate!.keyItemId = "measurements_id";
  history.cardTemplate!.parentItemId = "";
  history.sort = { itemId: "measurements_recorded_at", dir: "desc" };
  history.cardTemplate!.blocks = history.cardTemplate!.blocks.filter(
    (b) => b.kind !== "button",
  );
  return {
    theme: { mode: "light", palette: "default" },
    filters: [],
    pages: [
      {
        id: "orders",
        name: "订单示例",
        width: 1280,
        height: 720,
        visuals: [order],
        filters: [],
      },
      {
        id: "colors",
        name: "颜色卡片示例",
        width: 1280,
        height: 1380,
        visuals: [card],
        filters: [],
      },
      {
        id: "history",
        name: "测量历史示例",
        width: 1280,
        height: 1380,
        visuals: [history],
        filters: [],
      },
    ],
  };
}
