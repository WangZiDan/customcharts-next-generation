import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { SqliteStore } from "../src/store.ts";
import { AccessStore } from "../src/access.ts";
import { TextileStore } from "../src/textile/store.ts";
import { createOrderDemo } from "../src/textile/order-demo.ts";
import { textileDataset } from "../src/textile/dataset.ts";
import { textileDashboardDoc } from "../src/textile/dashboard-template.ts";
import { validateCardTemplates } from "../../shared/card-template.ts";
import { HttpError, registerRoutes } from "../src/routes.ts";
import { newToken, sha256 } from "../src/crypto.ts";
import type { ReportFull } from "../../shared/types.ts";

describe("纺织驾驶舱模板", () => {
  const app = Fastify(), store = new SqliteStore(":memory:"), access = new AccessStore(":memory:"), business = new TextileStore(":memory:");
  const admin = newToken(), viewer = newToken();
  let board: ReportFull;
  before(async () => {
    await app.register(cookie);
    app.setErrorHandler((e, _req, reply) => reply.status(e instanceof HttpError ? e.status : 500).send({ error: e instanceof Error ? e.message : String(e) }));
    for (const [role, token] of [["editor", admin], ["viewer", viewer]] as const) {
      const u = store.createUser({ username: role, displayName: role, role, passwordHash: "" });
      store.createSession(sha256(token), u.id, new Date(Date.now() + 300000).toISOString());
    }
    for (let i = 1; i <= 2; i++) {
      const order = createOrderDemo(business);
      order.orderNo = `DASHBOARD-TEST-${i}`;
      business.orders.save(order);
    }
    registerRoutes(app, { store, accessStore: access, textileStore: business });
    await app.ready();
    const r = await app.inject({ method: "POST", url: "/api/reports", cookies: { cc_session: admin }, payload: {
      name: "纺织驾驶舱测试", datasourceId: "builtin_textile", template: "textile-operations",
    } });
    assert.equal(r.statusCode, 200, r.body);
    board = r.json();
  });
  after(async () => { await app.close(); store.close(); access.close(); business.close(); });

  it("创建独立可编辑文档，保留原模板，并且普通查看者不能创建", async () => {
    assert.deepEqual(board.doc.pages.map((p) => p.id), ["overview", "orders", "colors", "history"]);
    assert.equal(board.doc.theme.palette, "textile");
    validateCardTemplates(board.doc);
    const independent = textileDashboardDoc();
    independent.pages[0]!.visuals[0]!.format.text.content = "修改后的标题";
    assert.notEqual(textileDashboardDoc().pages[0]!.visuals[0]!.format.text.content, "修改后的标题");
    for (const template of [undefined, "color-flow"]) {
      const r = await app.inject({ method: "POST", url: "/api/reports", cookies: { cc_session: admin }, payload: {
        name: "旧入口", datasourceId: "builtin_textile", template,
      } });
      assert.equal(r.statusCode, 200, r.body);
      assert.equal(r.json().doc.pages.length, template ? 3 : 1);
    }
    const denied = await app.inject({ method: "POST", url: "/api/reports", cookies: { cc_session: viewer }, payload: {
      name: "不允许", datasourceId: "builtin_textile", template: "textile-operations",
    } });
    assert.equal(denied.statusCode, 403);
  });

  it("全部总览查询可执行，工序与质量计数对应真实留样而非生产完成率", async () => {
    const expected = await textileDataset(business).query('SELECT COUNT(DISTINCT id) FROM textile.samples');
    let stageTotal = 0, qualityTotal = 0;
    for (const v of board.doc.pages[0]!.visuals.filter((v) => Object.values(v.wells).some((items) => items.length))) {
      const r = await app.inject({ method: "POST", url: "/api/query", cookies: { cc_session: admin }, payload: {
        reportId: board.id, mode: "draft", pageId: "overview", visualId: v.id,
      } });
      assert.equal(r.statusCode, 200, `${v.id}: ${r.body}`);
      const result = r.json();
      if (v.id.startsWith("stage_")) stageTotal += result.main.rows[0][0];
      if (v.id === "quality_distribution") qualityTotal = result.main.rows.reduce((sum: number, row: [string, number]) => sum + row[1], 0);
      if (v.id === "orders_count") assert.equal(result.main.rows[0][0], 2);
    }
    assert.equal(stageTotal, expected.rows[0]![0]);
    assert.equal(qualityTotal, stageTotal);
  });

  it("筛选后指标精确更新，无匹配记录时计数为零", async () => {
    const order = business.orders.all()[0]!;
    for (const [orderNo, expected] of [[order.orderNo, 1], ["不存在的订单", 0]] as const) {
      const r = await app.inject({ method: "POST", url: "/api/query", cookies: { cc_session: admin }, payload: {
        reportId: board.id, mode: "draft", pageId: "overview", visualId: "orders_count",
        extra: [{ id: "order", field: { table: "samples", column: "order_no" }, op: "in", values: [orderNo] }],
      } });
      assert.equal(r.statusCode, 200, r.body);
      assert.equal(r.json().main.rows[0][0], expected);
    }
  });
});
