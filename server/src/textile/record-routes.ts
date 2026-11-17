import type { FastifyInstance, FastifyRequest } from "fastify";
import type { AccessStore } from "../access.ts";
import { publishedDatasource, type StoredReport, type StoredUser } from "../store.ts";
import { HttpError } from "../routes.ts";
import { deniedField } from "../../../shared/access.ts";
import {
  emptyMeasurement,
  activeMeasurement,
  textileId,
  TEXTILE_STAGES,
} from "../../../shared/textile.ts";
import { buildQtx } from "../../../shared/textile-qtx.ts";
import { runSpec } from "../engine/run.ts";
import { DIALECTS } from "../db/dialect.ts";
import { datasetModel, textileDataset, TEXTILE_SOURCE } from "./dataset.ts";
import type { TextileStore } from "./store.ts";
import { TextileError } from "./model.ts";
export function registerRecordRoutes(
  app: FastifyInstance,
  deps: {
    requireUser(req: FastifyRequest): StoredUser;
    report(id: string): StoredReport;
    access: AccessStore;
    store(): TextileStore;
  },
) {
  const load = async (req: FastifyRequest, action: "maintain" | "export") => {
    const user = deps.requireUser(req),
      { id, sampleId } = req.params as { id: string; sampleId: string },
      r = deps.report(id),
      access = deps.access.effective(user, r, "published");
    if (
      !r.published ||
      publishedDatasource(r) !== TEXTILE_SOURCE.id ||
      !access.actions.includes("view") ||
      !access.actions.includes(action)
    )
      throw new HttpError(403, "没有这项业务记录操作权限");
    const driver = textileDataset(deps.store(), user),
      model = datasetModel();
    const scoped = await runSpec(
      {
        dsId: `record:${user.id}:${r.id}:${deps.access.policy(r.id)?.revision ?? 0}:${driver.cacheKey}`,
        model,
        driver,
        dialect: DIALECTS.sqlite,
        sql: [],
        warnings: new Set(),
        mandatoryFilters: access.filters,
      },
      {
        dims: [{ key: "id", field: { table: "samples", column: "id" } }],
        measures: [],
        filters: [
          {
            id: "sample_id",
            field: { table: "samples", column: "id" },
            op: "eq",
            values: [sampleId],
          },
        ],
        order: [],
        limit: 1,
      },
    );
    if (!scoped.rows.length)
      throw new HttpError(404, "记录不存在或不在授权数据范围");
    const flow = deps
      .store()
      .all()
      .find((f) => f.samples.some((s) => s.id === sampleId));
    const confirmed = flow && deps.store().get(flow.id, true),
      sample = confirmed?.samples.find((s) => s.id === sampleId);
    if (!flow || !confirmed || !sample)
      throw new HttpError(404, "没有已确认样本");
    const allowed = (column: string) =>
      !deniedField(access, { table: "samples", column }) &&
      !deniedField(access, { table: "measurements", column });
    return { user, r, access, flow, confirmed, sample, allowed };
  };
  const wrap =
    (fn: (req: FastifyRequest) => unknown | Promise<unknown>) =>
    async (req: FastifyRequest) => {
      try {
        return await fn(req);
      } catch (e) {
        if (e instanceof HttpError) throw e;
        throw new HttpError(
          e instanceof TextileError ? e.status : 400,
          e instanceof Error ? e.message : "记录操作失败",
        );
      }
    };
  app.get(
    "/api/reports/:id/records/:sampleId",
    wrap(async (req) => {
      const { flow, confirmed, sample, allowed } = await load(req, "maintain"),
        m = activeMeasurement(sample),
        recipe = sample.recipes.find((r) => r.id === sample.activeRecipeId);
      const fields: Record<string, unknown> = {
        name: sample.name,
        stage: sample.stage,
        adopted: sample.adopted,
        lab_l: m?.lab.l ?? null,
        lab_a: m?.lab.a ?? null,
        lab_b: m?.lab.b ?? null,
        lch_c: m?.lab.c ?? null,
        lch_h: m?.lab.h ?? null,
        color: m?.displayColor ?? null,
        spectrum: m?.spectrum ?? [],
        device_brand: m?.device.brand ?? null,
        device_model: m?.device.model ?? null,
        device_serial: m?.device.serial ?? null,
        ...Object.fromEntries(
          [
            "illuminant",
            "observer",
            "geometry",
            "specular",
            "uv",
            "aperture",
            "backing",
          ].map((k) => [
            k,
            m?.conditions[k as keyof typeof m.conditions] ?? null,
          ]),
        ),
        condition_notes: m?.conditions.notes ?? null,
        measured_at: m?.measuredAt ?? null,
        recipe: recipe?.items ?? [],
        recipe_name: recipe?.name ?? null,
      };
      return {
        sampleId: sample.id,
        revision: flow.revision,
        confirmedRevision: confirmed.revision,
        hasDraft: flow.revision !== flow.publishedRevision,
        fields: Object.fromEntries(
          Object.entries(fields).filter(([key]) => allowed(key)),
        ),
        allowedFields: Object.keys(fields).filter(allowed),
      };
    }),
  );
  app.post(
    "/api/reports/:id/records/:sampleId",
    wrap(async (req) => {
      const { flow, confirmed, sample, allowed } = await load(req, "maintain"),
        b = req.body as any;
      if (flow.revision !== flow.publishedRevision)
        throw new HttpError(409, "此批次有未确认修改，请先处理已有草稿");
      if (b?.revision !== flow.revision)
        throw new HttpError(409, "记录已更新，请重新打开");
      const check = (key: string) => {
        if (!allowed(key)) throw new HttpError(403, "不能修改无权限字段");
      };
      const next = structuredClone(flow),
        s = next.samples.find((s) => s.id === sample.id)!;
      for (const key of ["name", "stage", "adopted"] as const)
        if (b[key] !== undefined) {
          check(key);
          if (key === "stage" && !TEXTILE_STAGES.includes(b[key]))
            throw new HttpError(400, "阶段不对");
          (s as any)[key] = b[key];
        }
      if (b.recipe) {
        check("recipe");
        check("recipe_name");
        const recipe = {
          id: textileId("recipe"),
          name: String(b.recipe.name || "配方新版本"),
          createdAt: new Date().toISOString(),
          note: "",
          items: (b.recipe.items ?? []).map((i: any) => ({
            id: textileId("item"),
            name: i.name,
            amount: i.amount ?? null,
            unit: i.unit ?? "",
          })),
        };
        s.recipes.push(recipe);
        s.activeRecipeId = recipe.id;
      }
      if (b.measurement) {
        const input = b.measurement,
          m = emptyMeasurement("看板维护测量");
        m.recipeVersionId = s.activeRecipeId;
        for (const [column, value] of Object.entries(input)) {
          check(column);
          const key = (
            {
              lab_l: "l",
              lab_a: "a",
              lab_b: "b",
              lch_c: "c",
              lch_h: "h",
            } as Record<string, string>
          )[column];
          if (key) (m.lab as any)[key] = value;
          else if (column === "color") m.displayColor = value as any;
          else if (column === "spectrum") m.spectrum = value as any;
          else if (column === "measured_at") m.measuredAt = value as any;
          else if (
            column.startsWith("device_") &&
            ["brand", "model", "serial"].includes(column.slice(7))
          )
            (m.device as any)[column.slice(7)] = value;
          else if (
            [
              "illuminant",
              "observer",
              "geometry",
              "specular",
              "uv",
              "aperture",
              "backing",
              "condition_notes",
            ].includes(column)
          )
            (m.conditions as any)[
              column === "condition_notes" ? "notes" : column
            ] = value;
          else throw new HttpError(400, "不支持的测量字段");
        }
        s.measurements.push(m);
        s.activeMeasurementId = m.id;
      }
      const saved = deps.store().save(next);
      deps
        .store()
        .publish(
          saved.id,
          saved.revision,
          confirmed.allowExport,
          confirmed.visibility,
          confirmed.viewerIds,
        );
      return { ok: true, revision: saved.revision };
    }),
  );
  app.post("/api/reports/:id/records/:sampleId/qtx", async (req, reply) => {
    const { user, confirmed, sample, allowed } = await load(req, "export");
    if (
      !allowed("spectrum") ||
      (user.role !== "editor" && !confirmed.allowExport)
    )
      throw new HttpError(403, "没有此测量的光谱导出权限");
    const measurement = activeMeasurement(sample);
    if (!measurement?.spectrum.length)
      throw new HttpError(400, "当前确认测量没有完整光谱");
    const m = structuredClone(measurement);
    if (!allowed("measured_at")) m.measuredAt = null;
    if (!allowed("recorded_at") && (!m.measuredAt || !allowed("measured_at")))
      throw new HttpError(403, "当前权限不能导出文件所需的记录时间");
    m.name = sample.id;
    m.source = null;
    for (const key of ["brand", "model", "serial"] as const)
      if (!allowed(`device_${key}`)) m.device[key] = null;
    for (const key of Object.keys(
      m.conditions,
    ) as (keyof typeof m.conditions)[])
      if (!allowed(key === "notes" ? "condition_notes" : key))
        m.conditions[key] = null;
    for (const [column, key] of Object.entries({
      lab_l: "l",
      lab_a: "a",
      lab_b: "b",
      lch_c: "c",
      lch_h: "h",
    }))
      if (!allowed(column)) (m.lab as any)[key] = null;
    try {
      return reply
        .type("text/plain; charset=utf-8")
        .header(
          "Content-Disposition",
          `attachment; filename="${sample.id}.qtx"`,
        )
        .send(buildQtx({ name: sample.id, measurement: m }));
    } catch (e) {
      throw new HttpError(400, e instanceof Error ? e.message : "QTX 生成失败");
    }
  });
}
