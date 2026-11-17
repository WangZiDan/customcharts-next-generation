import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { DatabaseSync } from "node:sqlite";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import type { Cell, ModelDoc, ReportDoc, Visual } from "../../shared/types.ts";
import { scopedVisual, type EffectiveAccess } from "../../shared/access.ts";
import { VISUAL_WELLS } from "../../shared/visuals.ts";
import { queryVisual } from "../src/engine/visual.ts";
import { clearQueryCache, type RunCtx } from "../src/engine/run.ts";
import { DIALECTS } from "../src/db/dialect.ts";
import type { Driver } from "../src/db/drivers.ts";
import { SqliteStore } from "../src/store.ts";
import { AccessStore } from "../src/access.ts";
import { HttpError, registerRoutes } from "../src/routes.ts";
import { sha256 } from "../src/crypto.ts";

const model: ModelDoc = {
  tables: ["parents", "children"].map((id) => ({
    id, name: id, schema: "main", kind: "table", x: 0, y: 0,
    columns: ["id", "name", ...(id === "children" ? ["parent_id", "secret"] : [])].map((name) => ({
      name, label: name, dataType: name === "id" || name === "parent_id" ? "number" : "string",
      dbType: "text", nullable: true,
    })),
  })),
  relationships: [{ id: "relation", fromTable: "children", fromColumn: "parent_id", fromCard: "many", toTable: "parents", toColumn: "id", toCard: "one", active: true }],
  measures: [],
};
const visual: Visual = {
  id: "v", type: "parentChildTable", x: 0, y: 0, w: 500, h: 300, z: 0,
  parentChild: { relationshipId: "relation" },
  wells: {
    columns: [{ id: "parentName", kind: "column", field: { table: "parents", column: "name" } }],
    children: [{ id: "childName", kind: "column", field: { table: "children", column: "name" } }],
  }, filters: [], format: {},
};
const fullAccess: EffectiveAccess = { actions: ["view"], pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [], managed: true };

describe("通用父子表服务端查询", () => {
  const db = new DatabaseSync(":memory:");
  const driver = {
    kind: "mysql",
    async query(sql: string, params: Cell[] = []) {
      const statement = db.prepare(sql);
      statement.setReturnArrays(true);
      return { columns: [], rows: statement.all(...params.map((v) => typeof v === "boolean" ? Number(v) : v)) as unknown as Cell[][] };
    },
  } as unknown as Driver;
  const ctx = (m = model): RunCtx => ({ dsId: "parent-child-test", model: m, dialect: DIALECTS.mysql, driver, sql: [], warnings: new Set() });
  before(() => db.exec("CREATE TABLE parents(id INTEGER, name TEXT); CREATE TABLE children(id INTEGER, parent_id INTEGER, name TEXT, secret TEXT); INSERT INTO parents VALUES(1,'same'),(2,'same'),(3,'empty'); INSERT INTO children VALUES(10,1,'a','secret-a'),(11,1,'b','secret-b'),(12,2,'c','secret-c'),(13,NULL,'orphan','secret-orphan');"));
  after(() => { clearQueryCache(); db.close(); });

  it("声明独立字段井并返回原始父键，重名父行不合并", async () => {
    assert.deepEqual(VISUAL_WELLS.parentChildTable.map((w) => w.key), ["columns", "children"]);
    const result = await queryVisual(ctx(), visual, []);
    assert.deepEqual(result.parentChild?.parentKeys, [3, 1, 2]);
    assert.equal(result.main.rows.length, 3);
    assert.ok(result.main.fields.some((f) => f.field?.table === "parents" && f.field.column === "id"));
    assert.ok(result.main.fields.every((f) => f.field?.table === "parents"));
    assert.equal(visual.wells.columns!.length, 1, "不修改存储配置");
  });
  it("子查询按服务端关系键过滤，并保留页面和强制数据权限", async () => {
    const result = await queryVisual(ctx(), visual, [], undefined, { childParent: 1 });
    assert.deepEqual(result.main.rows, [["a"], ["b"]]);
    assert.equal(result.parentChild, undefined);
    const restricted = ctx();
    restricted.mandatoryFilters = [{ id: "permission", field: { table: "parents", column: "id" }, op: "eq", values: [2] }];
    assert.deepEqual((await queryVisual(restricted, visual, [], undefined, { childParent: 1 })).main.rows, []);
    assert.deepEqual((await queryVisual(ctx(), visual, [{ id: "page", field: { table: "children", column: "name" }, op: "eq", values: ["b"] }], undefined, { childParent: 1 })).main.rows, [["b"]]);
    assert.deepEqual((await queryVisual(ctx(), visual, [], undefined, { childParent: 999 })).main.rows, []);
    for (const value of [0, false, "1 OR 1=1"]) {
      const result = await queryVisual(ctx(), visual, [], undefined, { childParent: value });
      assert.equal(result.parentChild, undefined, "零和 false 也是子查询父键");
      assert.deepEqual(result.main.rows, []);
    }
    await assert.rejects(queryVisual(ctx(), visual, [], undefined, { childParent: "" }), /不能为空字符串/);
    const nullCtx = ctx();
    assert.deepEqual((await queryVisual(nullCtx, visual, [], undefined, { childParent: null })).main.rows, []);
    assert.equal(nullCtx.sql.length, 0, "空父键不查询未关联子行");
  });
  it("日期父键按原始值匹配，不扩展成整日范围", async () => {
    const dated = structuredClone(model);
    dated.tables.find((t) => t.id === "children")!.columns.find((c) => c.name === "parent_id")!.dataType = "datetime";
    const context = ctx(dated);
    await queryVisual(context, visual, [], undefined, { childParent: "2025-01-01" });
    assert.match(context.sql[0]!, / IN \(/);
    assert.doesNotMatch(context.sql[0]!, />=| < /);
  });
  it("本表度量与父键分组兼容，子合计只统计当前父行", async () => {
    const aggregated = structuredClone(visual);
    aggregated.wells.columns = [{ id: "parentCount", kind: "column", field: { table: "parents", column: "id" }, agg: "count" }];
    aggregated.wells.children!.push({ id: "childCount", kind: "column", field: { table: "children", column: "id" }, agg: "count" });
    const parents = await queryVisual(ctx(), aggregated, []);
    assert.deepEqual(parents.parentChild?.parentKeys, [1, 2, 3]);
    assert.deepEqual(parents.main.rows, [[1, 1], [2, 1], [3, 1]]);
    const children = await queryVisual(ctx(), aggregated, [], undefined, { childParent: 1 });
    assert.deepEqual(children.main.rows, [["a", 1], ["b", 1]]);
    assert.deepEqual(children.totals, [2]);
    const crossTable = structuredClone(model);
    crossTable.measures.push({ id: "cross", name: "cross", table: "parents", expr: { t: "agg", agg: "count", field: { table: "children", column: "id" } } });
    aggregated.wells.columns = [{ id: "cross", kind: "measure", measureId: "cross" }];
    await assert.rejects(queryVisual(ctx(crossTable), aggregated, []), /分别来自/);
  });
  it("支持反向存储关系并拒绝无效关系、跨端字段和非标量父键", async () => {
    const reversed = structuredClone(model), r = reversed.relationships[0]!;
    Object.assign(r, { fromTable: "parents", fromColumn: "id", fromCard: "one", toTable: "children", toColumn: "parent_id", toCard: "many" });
    assert.deepEqual((await queryVisual(ctx(reversed), visual, [], undefined, { childParent: 2 })).main.rows, [["c"]]);
    for (const change of [{ active: false }, { fromCard: "many", toCard: "many" }, { id: "missing" }, { toColumn: "missing" }]) {
      const invalid = structuredClone(model);
      Object.assign(invalid.relationships[0]!, change);
      await assert.rejects(queryVisual(ctx(invalid), visual, []), /直接一对多/);
    }
    const bad = structuredClone(visual);
    bad.wells.children = structuredClone(bad.wells.columns!);
    await assert.rejects(queryVisual(ctx(), bad, [], undefined, { childParent: 1 }), /分别来自/);
    await assert.rejects(queryVisual(ctx(), visual, [], undefined, { childParent: {} as Cell }), /父键格式/);
    await assert.rejects(queryVisual(ctx(), { ...visual, type: "table" }, [], undefined, { childParent: 1 }), /不支持展开/);
  });
  it("字段权限覆盖自动补回的父键、子关系键和普通列", () => {
    for (const field of [{ table: "parents", column: "id" }, { table: "children", column: "parent_id" }, { table: "children", column: "name" }]) {
      assert.equal(scopedVisual(visual, model, { ...fullAccess, deniedFields: [field] }), null);
    }
    assert.ok(scopedVisual(visual, model, fullAccess));
  });

  it("发布接口忽略客户端模型和视觉配置，权限不能绕过", async () => {
    const app = Fastify(), store = new SqliteStore(":memory:"), access = new AccessStore(":memory:");
    await app.register(cookie);
    app.setErrorHandler((e, _req, reply) => reply.status(e instanceof HttpError ? e.status : 500).send({ error: e instanceof Error ? e.message : "error" }));
    const user = store.createUser({ username: "viewer", displayName: "viewer", role: "viewer", passwordHash: "" });
    store.createSession(sha256("token"), user.id, new Date(Date.now() + 300000).toISOString());
    const doc: ReportDoc = { theme: { mode: "light", palette: "default" }, pages: [{ id: "p", name: "p", width: 1000, height: 800, visuals: [visual], filters: [] }], filters: [] };
    const date = new Date().toISOString();
    store.saveDataSource({ id: "ds", name: "ds", kind: "mysql", secretEnc: null, createdAt: date, updatedAt: date, mode: "env", envVar: "UNUSED" } as any);
    store.saveReport({ id: "report", name: "report", datasourceId: "ds", model, doc, rev: 1, updatedAt: date, createdBy: null, published: { name: "report", model, doc }, publishedRev: 1, publishedAt: date, visibility: "all", viewerIds: [], allowExport: false });
    const grant = { id: "g", subject: "user" as const, subjectId: user.id, actions: ["view" as const], pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [{ id: "permission", field: { table: "parents", column: "id" }, op: "eq" as const, values: [1] }] };
    let policy = access.savePolicy({ reportId: "report", revision: 0, enabled: true, grants: [grant] });
    registerRoutes(app, { store, accessStore: access, driverFor: async () => driver });
    await app.ready();
    const query = (payload: Record<string, unknown>) => app.inject({ method: "POST", url: "/api/query", cookies: { cc_session: "token" }, payload: { reportId: "report", mode: "published", pageId: "p", visualId: "v", extra: [], ...payload } });
    try {
      const forged = structuredClone(visual);
      forged.wells.children = [{ id: "secret", kind: "column", field: { table: "children", column: "secret" } }];
      const result = await query({ childParent: 1, visual: forged, model: { tables: [], relationships: [], measures: [] } });
      assert.equal(result.statusCode, 200, result.body);
      assert.deepEqual(result.json().main.rows, [["a"], ["b"]]);
      assert.ok(!result.body.includes("secret"));
      assert.deepEqual((await query({ childParent: 2 })).json().main.rows, []);
      assert.equal((await query({ childParent: {} })).statusCode, 400);
      assert.equal((await query({ childParent: 1, exportRows: true })).statusCode, 403);
      policy.grants[0]!.deniedFields = [{ table: "parents", column: "id" }];
      policy = access.savePolicy(policy);
      assert.equal((await query({})).statusCode, 404);
      assert.equal((await query({ childParent: 1 })).statusCode, 404);
      const publicDoc = await app.inject({ method: "GET", url: "/api/reports/report/published", cookies: { cc_session: "token" } });
      assert.ok(!publicDoc.body.includes('"parentChild"'));
    } finally {
      await app.close(); store.close(); access.close();
    }
  });
});
