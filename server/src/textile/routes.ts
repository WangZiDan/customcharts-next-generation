import type {
  FastifyInstance,
  FastifyRequest,
  RouteHandlerMethod,
} from "fastify";
import {
  activeMeasurement,
  activeStandard,
  textileId,
  type TextileFlow,
} from "../../../shared/textile.ts";
import { textileDemo } from "../../../shared/textile-demo.ts";
import { buildQtx } from "../../../shared/textile-qtx.ts";
import { HttpError } from "../routes.ts";
import type { Store, StoredUser } from "../store.ts";
import type { driverFor as DriverFor } from "../db/drivers.ts";
import { dbErrorMessage } from "../db/drivers.ts";
import { getTextileStore, type TextileStore } from "./store.ts";
import { readFlow, TextileError } from "./model.ts";
import { sourceColors, sourceRecipes } from "./source.ts";
import {
  flowProgress,
  type BatchSummary,
  type OrderView,
  type TextileOrder,
} from "../../../shared/orders.ts";
import { sourceOrder, sourceOrderList } from "./order-source.ts";
import { readOrder } from "./orders.ts";
import { createOrderDemo } from "./order-demo.ts";

interface Dependencies {
  restrictLegacyUser?(user: StoredUser): boolean;
  accountStore: Store;
  driverFor: typeof DriverFor;
  requireUser(req: FastifyRequest): StoredUser;
  requireEditor(req: FastifyRequest): StoredUser;
  textileStore?: TextileStore;
}
export function registerTextileRoutes(
  app: FastifyInstance,
  deps: Dependencies,
): void {
  const store = () => deps.textileStore ?? getTextileStore();
  const handler =
    (
      fn: (req: FastifyRequest) => unknown | Promise<unknown>,
    ): RouteHandlerMethod =>
    async (req) => {
      try {
        return await fn(req);
      } catch (e) {
        if (e instanceof TextileError) throw new HttpError(e.status, e.message);
        throw e;
      }
    };
  const visible = (u: StoredUser, f: TextileFlow) =>
    u.role === "editor" ||
    (!deps.restrictLegacyUser?.(u) &&
      (f.visibility === "all" || f.viewerIds.includes(u.id)));
  const load = (
    req: FastifyRequest,
    mode?: string,
    requestedRevision?: unknown,
  ) => {
    const user = deps.requireUser(req);
    const published =
      user.role === "viewer" ||
      mode === "published" ||
      requestedRevision !== undefined;
    const id = (req.params as { id: string }).id;
    const flow = store().get(id, published);
    if (!flow || (published && !visible(user, flow)))
      throw new TextileError("流程不存在或尚未发布给你", 404);
    if (requestedRevision !== undefined) {
      const revision = Number(requestedRevision);
      if (!Number.isInteger(revision) || revision < 1)
        throw new TextileError("历史版本号不对");
      const historical = store().get(id, true, revision);
      if (!historical || !visible(user, historical))
        throw new TextileError("历史版本不可见", 404);
      // 当前权限收回后，旧版本也不能绕过限制。
      historical.allowExport = historical.allowExport && flow.allowExport;
      return { flow: historical, user, published };
    }
    return { flow, user, published };
  };
  app.get(
    "/api/textile/flows",
    handler((req) => {
      const user = deps.requireUser(req);
      return store()
        .all()
        .flatMap((draft) => {
          const f =
            user.role === "editor" ? draft : store().get(draft.id, true);
          return f && visible(user, f)
            ? [
                {
                  id: f.id,
                  name: f.name,
                  colorNumber: f.colorNumber,
                  orderNo: f.orderNo,
                  revision: f.revision,
                  updatedAt: f.updatedAt,
                  publishedAt: f.publishedAt,
                  publishedRevision: f.publishedRevision,
                  demo: f.demo,
                  sampleCount: f.samples.length,
                },
              ]
            : [];
        });
    }),
  );
  app.post(
    "/api/textile/flows",
    handler((req) => {
      deps.requireEditor(req);
      const b = req.body as any;
      const id = textileId("flow");
      const f =
        b?.demo === true
          ? textileDemo(id)
          : {
              id,
              name: typeof b?.name === "string" ? b.name : "未命名颜色流程",
              colorNumber: b?.colorNumber ?? "",
              orderNo: b?.orderNo ?? "",
              standards: [],
              activeStandardId: null,
              samples: [],
              tolerance: null,
              revision: 0,
              updatedAt: new Date().toISOString(),
              publishedAt: null,
              publishedRevision: null,
              allowExport: true,
              visibility: "all",
              viewerIds: [],
              demo: false,
            };
      const link = b?.lineId
        ? {
            flowId: id,
            lineId: b.lineId,
            batch: b.batch,
            purpose: b.purpose ?? "normal",
            parentFlowId: b.parentFlowId ?? null,
          }
        : null;
      if (link) store().orders.link(link, true);
      const saved = store().save(readFlow(f));
      if (link) store().orders.link(link);
      else store().orders.migrateLegacy([saved]);
      return saved;
    }),
  );
  app.get(
    "/api/textile/flows/:id",
    handler(
      (req) =>
        load(req, (req.query as any)?.mode, (req.query as any)?.revision).flow,
    ),
  );
  app.put(
    "/api/textile/flows/:id",
    handler((req) => {
      deps.requireEditor(req);
      const { flow: before } = load(req);
      const flow = readFlow(req.body);
      if (flow.id !== before.id) throw new TextileError("流程标识不一致");
      return store().save(flow);
    }),
  );
  app.post(
    "/api/textile/flows/:id/publish",
    handler((req) => {
      deps.requireEditor(req);
      const { flow } = load(req);
      const b = req.body as any;
      if (
        !Number.isInteger(b?.revision) ||
        !["all", "users"].includes(b?.visibility) ||
        !Array.isArray(b?.viewerIds) ||
        b.viewerIds.length > 1000 ||
        b.viewerIds.some((x: unknown) => typeof x !== "string") ||
        typeof b?.allowExport !== "boolean"
      )
        throw new TextileError("发布设置格式不对");
      return store().publish(
        flow.id,
        b.revision,
        b.allowExport,
        b.visibility,
        b.viewerIds,
      );
    }),
  );
  app.post("/api/textile/flows/:id/qtx", async (req, reply) => {
    try {
      const b = req.body as any;
      const { flow, user } = load(req, b?.mode, b?.revision);
      if (user.role !== "editor" && !flow.allowExport)
        throw new TextileError("作者没有允许导出这份流程", 403);
      if (
        !Array.isArray(b?.sampleIds) ||
        !b.sampleIds.length ||
        b.sampleIds.length > 200 ||
        new Set(b.sampleIds).size !== b.sampleIds.length
      )
        throw new TextileError("请选择要导出的样本");
      const samples = b.sampleIds.map((id: string) => {
        const sample = flow.samples.find((s) => s.id === id);
        const measurement = sample && activeMeasurement(sample);
        if (!sample || !measurement?.spectrum.length)
          throw new TextileError("选中的样本尚无实测光谱，不能生成 QTX");
        return { name: sample.name, measurement };
      });
      const standard = activeStandard(flow);
      if (!standard?.spectrum.length && samples.length > 1)
        throw new TextileError("多样本导出需要一个带光谱的目标标准样");
      const content = standard?.spectrum.length
        ? buildQtx({ name: standard.name, measurement: standard }, samples)
        : buildQtx(samples[0]!);
      return reply
        .header(
          "Content-Disposition",
          `attachment; filename="color-flow.qtx"; filename*=UTF-8''${encodeURIComponent(flow.name + ".qtx")}`,
        )
        .type("text/plain; charset=utf-8")
        .send(content);
    } catch (e) {
      if (e instanceof TextileError) throw new HttpError(e.status, e.message);
      if (e instanceof HttpError) throw e;
      throw new HttpError(400, e instanceof Error ? e.message : "QTX 导出失败");
    }
  });
  app.get(
    "/api/textile/flows/:id/publications",
    handler((req) => {
      const { flow, user } = load(req, "published");
      return store()
        .publications(flow.id)
        .filter((v) => {
          const version = store().get(flow.id, true, v.revision);
          return version && visible(user, version);
        });
    }),
  );
  const batchViews = (req: FastifyRequest): BatchSummary[] => {
    const user = deps.requireUser(req);
    const links = store().orders.links();
    return links.flatMap((link) => {
      const draft = user.role === "editor" ? store().get(link.flowId) : null;
      const confirmed = store().get(link.flowId, true);
      const f = confirmed && visible(user, confirmed) ? confirmed : draft;
      if (!f || !visible(user, f)) return [];
      return [
        {
          ...link,
          name: f.name,
          confirmed: !!confirmed,
          dirty: !!draft && draft.revision !== draft.publishedRevision,
          updatedAt: confirmed?.publishedAt ?? f.updatedAt,
          revision: f.revision,
          ...flowProgress(f),
        },
      ];
    });
  };
  const orderViews = (req: FastifyRequest): OrderView[] => {
    const editor = deps.requireUser(req).role === "editor";
    const batches = batchViews(req),
      orders = store().orders.all();
    return orders.flatMap((order) => {
      const lines = order.lines
        .map((line) => ({
          ...line,
          batches: batches.filter((b) => b.lineId === line.id),
        }))
        .filter((line) => editor || line.batches.length > 0);
      // 迁移后被明确关联走的旧容器不再出现在订单中心。
      if (
        !lines.length ||
        (order.kind === "unlinked" && lines.every((l) => !l.batches.length))
      )
        return [];
      const related =
        order.relatedOrderId ??
        (order.source && order.relatedSourceKey
          ? (orders.find(
              (o) =>
                o.source?.datasourceId === order.source!.datasourceId &&
                o.source.kind === "production" &&
                o.source.key === order.relatedSourceKey,
            )?.id ?? null)
          : null);
      const accessibleRelated =
        related &&
        (editor ||
          orders
            .find((o) => o.id === related)
            ?.lines.some((l) => batches.some((b) => b.lineId === l.id)))
          ? related
          : null;
      return [{ ...order, relatedOrderId: accessibleRelated, lines }];
    });
  };
  app.get(
    "/api/textile/orders",
    handler((req) => orderViews(req)),
  );
  app.get(
    "/api/textile/orders/:id",
    handler((req) => {
      const found = orderViews(req).find(
        (o) => o.id === (req.params as any).id,
      );
      if (!found) throw new TextileError("订单不存在或暂无可见看板", 404);
      return found;
    }),
  );
  app.post(
    "/api/textile/orders",
    handler((req) => {
      deps.requireEditor(req);
      const input = readOrder(req.body);
      if (input.source || input.kind === "unlinked")
        throw new TextileError("来源订单请通过业务库导入");
      if (store().orders.get(input.id))
        throw new TextileError("订单标识已存在", 409);
      if (input.relatedOrderId && !store().orders.get(input.relatedOrderId))
        throw new TextileError("关联订单不存在");
      return store().orders.save(input);
    }),
  );
  app.put(
    "/api/textile/orders/:id",
    handler((req) => {
      deps.requireEditor(req);
      const before = store().orders.get((req.params as any).id);
      if (!before) throw new TextileError("订单不存在", 404);
      const input = readOrder(req.body);
      if (
        input.id !== before.id ||
        JSON.stringify(input.source) !== JSON.stringify(before.source)
      )
        throw new TextileError("订单标识或来源不一致");
      if (
        input.relatedOrderId &&
        (input.relatedOrderId === input.id ||
          !store().orders.get(input.relatedOrderId))
      )
        throw new TextileError("关联订单不存在或指向自身");
      return store().orders.save(input);
    }),
  );
  app.put(
    "/api/textile/flows/:id/order-link",
    handler((req) => {
      deps.requireEditor(req);
      const { flow } = load(req);
      store().orders.link({ ...(req.body as any), flowId: flow.id });
      return { ok: true };
    }),
  );
  app.get(
    "/api/textile/flows/:id/context",
    handler((req) => {
      const { flow } = load(req, (req.query as any)?.mode);
      const link = store()
        .orders.links()
        .find((l) => l.flowId === flow.id);
      const order = orderViews(req).find((o) =>
        o.lines.some((l) => l.id === link?.lineId),
      );
      const line = order?.lines.find((l) => l.id === link?.lineId);
      if (!link || !order || !line) return null;
      return { order, line, link, batches: line.batches };
    }),
  );
  app.post(
    "/api/textile/order-demo",
    handler((req) => {
      deps.requireEditor(req);
      return createOrderDemo(store());
    }),
  );
  const sourceAccess = async (req: FastifyRequest) => {
    deps.requireEditor(req);
    const ds = deps.accountStore.getDataSource((req.params as any).id);
    if (!ds) throw new TextileError("数据源不存在", 404);
    const b = req.method === "GET" ? (req.query as any) : (req.body as any);
    if (!["sample", "production"].includes(b?.kind))
      throw new TextileError("请选择订单类型");
    return { ds, driver: await deps.driverFor(ds), b };
  };
  app.get(
    "/api/textile/sources/:id/orders",
    handler(async (req) => {
      const { driver, b } = await sourceAccess(req);
      try {
        return await sourceOrderList(
          driver,
          b.kind,
          String(b.q ?? "").slice(0, 100),
          String(b.after ?? "").slice(0, 500),
        );
      } catch (e) {
        if (e instanceof TextileError) throw e;
        throw new TextileError(dbErrorMessage(e));
      }
    }),
  );
  app.post(
    "/api/textile/sources/:id/import-order",
    handler(async (req) => {
      const { ds, driver, b } = await sourceAccess(req);
      if (typeof b.key !== "string" || !b.key || b.key.length > 500)
        throw new TextileError("来源订单标识不对");
      let imported: TextileOrder;
      try {
        imported = await sourceOrder(driver, ds.id, b.kind, b.key);
      } catch (e) {
        if (e instanceof TextileError) throw e;
        throw new TextileError(dbErrorMessage(e));
      }
      const old = store().orders.bySource(ds.id, b.kind, b.key);
      if (old) {
        imported = {
          ...imported,
          id: old.id,
          revision: old.revision,
          relatedOrderId: old.relatedOrderId,
          lines: imported.lines.map((l) => ({
            ...l,
            id: old.lines.find((o) => o.sourceKey === l.sourceKey)?.id ?? l.id,
          })),
        };
        // 不删除本地已有行及历史批次，缺失来源行继续保留以便核对。
        imported.lines.push(
          ...old.lines
            .filter((l) => !imported.lines.some((n) => n.id === l.id))
            .map((l) => ({ ...l, sourceMissing: true })),
        );
      }
      return store().orders.save(imported);
    }),
  );
  app.get(
    "/api/textile/sources/:id/colors",
    handler(async (req) => {
      deps.requireEditor(req);
      const ds = deps.accountStore.getDataSource((req.params as any).id);
      if (!ds) throw new TextileError("数据源不存在", 404);
      const q =
        typeof (req.query as any)?.q === "string"
          ? (req.query as any).q.trim().slice(0, 100)
          : "";
      try {
        return await sourceColors(await deps.driverFor(ds), ds.id, q);
      } catch (e) {
        if (e instanceof TextileError) throw e;
        throw new TextileError(dbErrorMessage(e));
      }
    }),
  );
  app.get(
    "/api/textile/sources/:id/colors/:key/recipes",
    handler(async (req) => {
      deps.requireEditor(req);
      const p = req.params as { id: string; key: string };
      if (p.key.length > 500) throw new TextileError("色样标识过长");
      const ds = deps.accountStore.getDataSource(p.id);
      if (!ds) throw new TextileError("数据源不存在", 404);
      try {
        return await sourceRecipes(await deps.driverFor(ds), p.key);
      } catch (e) {
        if (e instanceof TextileError) throw e;
        throw new TextileError(dbErrorMessage(e));
      }
    }),
  );
}
