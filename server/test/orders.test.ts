import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import Fastify, { type InjectOptions } from "fastify";
import cookie from "@fastify/cookie";
import { TextileStore } from "../src/textile/store.ts";
import { SqliteStore } from "../src/store.ts";
import { HttpError, registerRoutes } from "../src/routes.ts";
import { newToken, sha256 } from "../src/crypto.ts";
import { textileDemo } from "../../shared/textile-demo.ts";
import { textileId } from "../../shared/textile.ts";
import { flowProgress, type TextileOrder } from "../../shared/orders.ts";
import { sourceOrder, sourceOrderList } from "../src/textile/order-source.ts";
import type { Driver } from "../src/db/drivers.ts";

const orderInput = (): TextileOrder => ({
  id: textileId("order"),
  revision: 0,
  kind: "production",
  orderNo: "TEST-ORDER",
  customer: "测试客户（虚构）",
  dueDate: null,
  source: null,
  relatedOrderId: null,
  relatedSourceKey: null,
  demo: true,
  updatedAt: new Date().toISOString(),
  lines: ["棉", "涤"].map((material, i) => ({
    id: textileId("line"),
    sourceKey: null,
    colorNumberId: null,
    lineNo: String(i + 1),
    colorNo: "SAME-COLOR",
    colorName: "同一色号",
    material,
    quantity: i === 0 ? 0 : null,
    unit: i === 0 ? "kg" : "m",
    dueDate: null,
  })),
});
describe("订单归属与历史", () => {
  it("相同色号的不同布种保持独立行，数量零与缺失分开，旧任务不按文本合并", () => {
    const s = new TextileStore(":memory:");
    try {
      const o = s.orders.save(orderInput());
      assert.equal(o.lines.length, 2);
      assert.equal(o.lines[0]!.quantity, 0);
      assert.equal(o.lines[1]!.quantity, null);
      const a = s.save(textileDemo("legacy_a")),
        b = s.save(textileDemo("legacy_b"));
      s.orders.migrateLegacy([a, b]);
      s.orders.migrateLegacy([a, b]);
      assert.equal(s.orders.all().length, 3);
      assert.equal(s.orders.links().length, 2);
      assert.notEqual(s.orders.links()[0]!.lineId, s.orders.links()[1]!.lineId);
      assert.throws(
        () => s.orders.save({ ...o, lines: [o.lines[0]] }),
        /已有明细/,
      );
    } finally {
      s.close();
    }
  });
  it("批次来源限制在同一明细，拒绝回路与同名缸次", () => {
    const s = new TextileStore(":memory:");
    try {
      const o = s.orders.save(orderInput());
      for (const id of ["a", "b", "c"]) s.save(textileDemo(id));
      const link = {
        flowId: "a",
        lineId: o.lines[0]!.id,
        batch: "首缸",
        purpose: "normal" as const,
        parentFlowId: null,
      };
      s.orders.link(link);
      s.orders.link({
        ...link,
        flowId: "b",
        batch: "返修",
        purpose: "repair",
        parentFlowId: "a",
      });
      assert.throws(
        () => s.orders.link({ ...link, parentFlowId: "b" }),
        /回路/,
      );
      assert.throws(() => s.orders.link({ ...link, flowId: "c" }), /同名/);
      assert.throws(
        () =>
          s.orders.link({
            ...link,
            flowId: "c",
            lineId: o.lines[1]!.id,
            parentFlowId: "a",
          }),
        /同一订单明细/,
      );
    } finally {
      s.close();
    }
  });
  it("草稿不影响最新确认看板，确认后进展更新且旧版本可回看", () => {
    const s = new TextileStore(":memory:");
    try {
      let f = s.save(textileDemo("version_flow"));
      const first = f.revision;
      s.publish(f.id, f.revision, true, "all", []);
      f = s.save({ ...f, name: "第二次确认" });
      assert.notEqual(s.get(f.id, true)!.name, f.name);
      s.publish(f.id, f.revision, false, "all", []);
      assert.equal(s.get(f.id, true)!.name, "第二次确认");
      assert.notEqual(s.get(f.id, true, first)!.name, "第二次确认");
      assert.equal(s.publications(f.id).length, 2);
      s.publish(f.id, f.revision, true, "all", []);
      assert.equal(s.publications(f.id).length, 3, "仅改权限也形成新版本");
      const unknown = textileDemo("unknown");
      unknown.tolerance = null;
      assert.notEqual(flowProgress(unknown).quality, "符合限值");
    } finally {
      s.close();
    }
  });
});

describe("订单接口可见范围", () => {
  const app = Fastify(),
    accounts = new SqliteStore(":memory:"),
    business = new TextileStore(":memory:");
  const editor = newToken(),
    viewer = newToken();
  let order: TextileOrder, flowId: string, firstRevision: number;
  before(async () => {
    await app.register(cookie);
    app.setErrorHandler((e, _req, reply) =>
      reply
        .status(e instanceof HttpError ? e.status : 500)
        .send({ error: e instanceof Error ? e.message : "error" }),
    );
    for (const [role, token] of [
      ["editor", editor],
      ["viewer", viewer],
    ] as const) {
      const u = accounts.createUser({
        username: role,
        displayName: role,
        role,
        passwordHash: "",
      });
      accounts.createSession(
        sha256(token),
        u.id,
        new Date(Date.now() + 300000).toISOString(),
      );
    }
    registerRoutes(app, { store: accounts, textileStore: business, allowBusinessWrites: true });
    await app.ready();
  });
  after(async () => {
    await app.close();
    accounts.close();
    business.close();
  });
  const request = (
    method: "GET" | "POST" | "PUT",
    url: string,
    token: string,
    payload?: InjectOptions["payload"],
  ) => app.inject({ method, url, cookies: { cc_session: token }, payload });
  it("创建订单→子订单→独立批次，查看者不能写且不能看到草稿", async () => {
    assert.equal(
      (await app.inject({ method: "GET", url: "/api/textile/orders" }))
        .statusCode,
      401,
    );
    assert.equal(
      (await request("POST", "/api/textile/orders", viewer, orderInput()))
        .statusCode,
      403,
    );
    const created = await request(
      "POST",
      "/api/textile/orders",
      editor,
      orderInput(),
    );
    assert.equal(created.statusCode, 200, created.body);
    order = created.json();
    const flow = await request("POST", "/api/textile/flows", editor, {
      demo: true,
      lineId: order.lines[0]!.id,
      batch: "首缸",
    });
    assert.equal(flow.statusCode, 200, flow.body);
    flowId = flow.json().id;
    firstRevision = flow.json().revision;
    assert.deepEqual(
      (await request("GET", "/api/textile/orders", viewer)).json(),
      [],
    );
    const ctx = await request(
      "GET",
      `/api/textile/flows/${flowId}/context`,
      editor,
    );
    assert.equal(ctx.json().line.id, order.lines[0]!.id);
    const bad = await request("POST", "/api/textile/flows", editor, {
      lineId: order.lines[0]!.id,
      batch: "首缸",
    });
    assert.equal(bad.statusCode, 400);
    assert.equal(business.all().length, 1, "关联校验失败不留下孤立流程");
  });
  it("发布后仅暴露有权限的明细，草稿字段及其他明细保持不可见", async () => {
    await request("POST", `/api/textile/flows/${flowId}/publish`, editor, {
      revision: firstRevision,
      allowExport: true,
      visibility: "all",
      viewerIds: [],
    });
    const visible = (
      await request("GET", "/api/textile/orders", viewer)
    ).json();
    assert.equal(visible.length, 1);
    assert.equal(visible[0].lines.length, 1);
    assert.equal(visible[0].lines[0].id, order.lines[0]!.id);
    const f = business.get(flowId)!;
    await request("PUT", `/api/textile/flows/${flowId}`, editor, {
      ...f,
      name: "秘密草稿标题",
    });
    const boards = (await request("GET", "/api/textile/orders", viewer)).json();
    assert.notEqual(boards[0].lines[0].batches[0].name, "秘密草稿标题");
    const ctx = (
      await request(
        "GET",
        `/api/textile/flows/${flowId}/context?mode=draft`,
        viewer,
      )
    ).json();
    assert.equal(ctx.order.lines.length, 1);
  });
  it("历史导出使用指定版本，并受当前可见权限与当前导出权限约束", async () => {
    let f = business.get(flowId)!;
    await request("POST", `/api/textile/flows/${flowId}/publish`, editor, {
      revision: f.revision,
      allowExport: false,
      visibility: "all",
      viewerIds: [],
    });
    const old = await request(
      "GET",
      `/api/textile/flows/${flowId}?revision=${firstRevision}`,
      viewer,
    );
    assert.equal(old.statusCode, 200);
    assert.notEqual(old.json().name, "秘密草稿标题");
    assert.equal(old.json().allowExport, false);
    assert.equal(
      (
        await request("POST", `/api/textile/flows/${flowId}/qtx`, viewer, {
          revision: firstRevision,
          sampleIds: [f.samples[0]!.id],
        })
      ).statusCode,
      403,
    );
    f = business.get(flowId)!;
    await request("POST", `/api/textile/flows/${flowId}/publish`, editor, {
      revision: f.revision,
      allowExport: true,
      visibility: "users",
      viewerIds: [],
    });
    assert.equal(
      (
        await request(
          "GET",
          `/api/textile/flows/${flowId}?revision=${firstRevision}`,
          viewer,
        )
      ).statusCode,
      404,
    );
    assert.equal(
      (
        await request(
          "GET",
          `/api/textile/flows/${flowId}/publications`,
          viewer,
        )
      ).statusCode,
      404,
    );
    assert.deepEqual(
      (await request("GET", "/api/textile/orders", viewer)).json(),
      [],
    );
    assert.equal(
      (await request("GET", `/api/textile/orders/${order.id}`, viewer))
        .statusCode,
      404,
    );
  });
});

describe("订单来源只读适配", () => {
  it("使用参数化查询、实际字段和明细主键，不按色号合并且保留空单位", async () => {
    const seen: { sql: string; params: unknown[] }[] = [];
    const tables: Record<string, Record<string, unknown>[]> = {
      sales_order: [
        { id: "1", order_no: "FAKE", customer_id: null, delivery_date: null },
      ],
      sales_order_line: [
        {
          id: "11",
          order_id: "1",
          color_number_id: "9",
          color_no_text: "SAME",
          qty_order: 0,
          unit_order: "kg",
        },
        {
          id: "12",
          order_id: "1",
          color_number_id: "9",
          color_no_text: "SAME",
          qty_order: null,
          unit_order: null,
        },
      ],
    };
    const driver = {
      kind: "postgres",
      listTables: async () =>
        Object.keys(tables).map((name) => ({
          schema: "orders",
          name,
          kind: "table",
        })),
      listColumns: async (ts: { name: string }[]) =>
        Object.fromEntries(
          ts.map((t) => [
            `orders.${t.name}`,
            Object.keys(tables[t.name]![0]!).map((name) => ({
              name,
              dataType: "string",
            })),
          ]),
        ),
      query: async (sql: string, params: unknown[] = []) => {
        assert.match(sql, /^SELECT /);
        seen.push({ sql, params });
        const name = sql.match(/FROM "orders"\."(\w+)"/)![1]!,
          columns = sql
            .slice(7, sql.indexOf(" FROM"))
            .split(",")
            .map((s) => s.replaceAll('"', ""));
        return {
          columns,
          rows: tables[name]!.map((r) => columns.map((c) => r[c] ?? null)),
        };
      },
    } as unknown as Driver;
    const probe = "%_' OR 1=1";
    await sourceOrderList(driver, "production", probe);
    assert.ok(!seen[0]!.sql.includes(probe));
    assert.ok(seen[0]!.params.some((p) => String(p).includes("!%")));
    const o = await sourceOrder(driver, "test_source", "production", "1");
    assert.equal(o.lines.length, 2);
    assert.notEqual(o.lines[0]!.id, o.lines[1]!.id);
    assert.equal(o.lines[0]!.sourceKey, "11");
    assert.equal(o.lines[0]!.quantity, 0);
    assert.equal(o.lines[1]!.quantity, null);
    assert.equal(o.lines[1]!.unit, "");
    const app = Fastify(),
      accounts = new SqliteStore(":memory:"),
      business = new TextileStore(":memory:");
    const token = newToken(),
      user = accounts.createUser({
        username: "source_test",
        displayName: "test",
        role: "editor",
        passwordHash: "",
      });
    accounts.createSession(
      sha256(token),
      user.id,
      new Date(Date.now() + 60000).toISOString(),
    );
    const at = new Date().toISOString();
    accounts.saveDataSource({
      id: "test_source",
      name: "虚构来源",
      kind: "postgres",
      mode: "env",
      envVar: "FAKE_SOURCE",
      secretEnc: null,
      createdAt: at,
      updatedAt: at,
    });
    await app.register(cookie);
    app.setErrorHandler((e, _req, reply) =>
      reply
        .status(e instanceof HttpError ? e.status : 500)
        .send({ error: e instanceof Error ? e.message : "error" }),
    );
    registerRoutes(app, {
      allowBusinessWrites: true, // 旧导入适配器的兼容性测试。
      store: accounts,
      textileStore: business,
      driverFor: async () => driver,
    });
    await app.ready();
    try {
      const importOrder = () =>
        app.inject({
          method: "POST",
          url: "/api/textile/sources/test_source/import-order",
          cookies: { cc_session: token },
          payload: { kind: "production", key: "1" },
        });
      const first = await importOrder();
      assert.equal(first.statusCode, 200, first.body);
      const original: TextileOrder = first.json();
      const f = business.save(textileDemo("imported_batch"));
      business.orders.link({
        flowId: f.id,
        lineId: original.lines[1]!.id,
        batch: "已有批次",
        purpose: "normal",
        parentFlowId: null,
      });
      tables.sales_order_line = tables.sales_order_line!.slice(0, 1);
      const refreshed = await importOrder();
      assert.equal(refreshed.statusCode, 200, refreshed.body);
      const current: TextileOrder = refreshed.json();
      assert.equal(current.id, original.id);
      assert.equal(current.lines[0]!.id, original.lines[0]!.id);
      assert.equal(current.lines.length, 2);
      assert.equal(current.lines[1]!.sourceMissing, true);
      assert.equal(business.orders.links()[0]!.lineId, current.lines[1]!.id);
      assert.equal(business.orders.all().length, 1);
    } finally {
      await app.close();
      accounts.close();
      business.close();
    }
  });
});
