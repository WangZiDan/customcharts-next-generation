import { test } from "node:test";
import assert from "node:assert/strict";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { SqliteStore } from "../src/store.ts";
import { TextileStore } from "../src/textile/store.ts";
import { AccessStore } from "../src/access.ts";
import { HttpError, registerRoutes } from "../src/routes.ts";
import { hashPassword, newToken, sha256 } from "../src/crypto.ts";
import { closeAllDrivers, type Driver } from "../src/db/drivers.ts";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { ModelDoc, QueryRequest, ReportFull, Visual } from "../../shared/types.ts";

async function setup(useExternal = false) {
  const app = Fastify();
  const store = new SqliteStore(":memory:");
  const textileStore = new TextileStore(":memory:");
  const accessStore = new AccessStore(":memory:");
  const user = store.createUser({ username: "synthetic", displayName: "Synthetic", role: "editor", passwordHash: hashPassword("synthetic-old") });
  const token = newToken(), otherToken = newToken();
  for (const t of [token, otherToken])
    store.createSession(sha256(t), user.id, new Date(Date.now() + 60000).toISOString());
  await app.register(cookie);
  app.setErrorHandler((error, _req, reply) => reply.status(error instanceof HttpError ? error.status : 500).send({ error: (error as Error).message }));
  const used: string[] = [];
  registerRoutes(app, { store, textileStore, accessStore, ...(useExternal ? {} : { driverFor: async ds => ({
    kind: ds.kind,
    query: async () => { used.push(ds.id); return { rows: [[1]], columns: ["m0"] }; },
  } as unknown as Driver) }) });
  await app.ready();
  const request = (method: "GET" | "POST" | "PUT" | "DELETE", url: string, payload?: object, key = token) =>
    app.inject({ method, url, payload, cookies: { cc_session: key } });
  const onClose = async () => { await app.close(); accessStore.close(); textileStore.close(); store.close(); };
  return { store, used, request, otherToken, onClose };
}

test("a password change rotates the current session and revokes older sessions", async t => {
  const { request, onClose, otherToken } = await setup();
  t.after(onClose);
  const changed = await request("POST", "/api/auth/password", { oldPassword: "synthetic-old", newPassword: "synthetic-new" });
  assert.equal(changed.statusCode, 200, changed.body);
  const fresh = changed.cookies.find(x => x.name === "cc_session")?.value;
  assert.ok(fresh);
  assert.equal((await request("GET", "/api/reports")).statusCode, 401);
  assert.equal((await request("GET", "/api/reports", undefined, otherToken)).statusCode, 401);
  assert.equal((await request("GET", "/api/reports", undefined, fresh)).statusCode, 200);
});

test("switching a draft datasource does not switch the published datasource, including legacy snapshots", async t => {
  const { store, request, used, onClose } = await setup();
  t.after(onClose);
  const createSource = async (name: string) => {
    const r = await request("POST", "/api/datasources", { kind: "postgres", mode: "fields", name, host: "localhost" });
    assert.equal(r.statusCode, 200, r.body);
    return r.json().id as string;
  };
  const a = await createSource("Synthetic A"), b = await createSource("Synthetic B");
  const board: ReportFull = (await request("POST", "/api/reports", { datasourceId: a })).json();
  const model: ModelDoc = {
    tables: [{ id: "sample", schema: "public", name: "sample", kind: "table", x: 0, y: 0, columns: [{ name: "amount", dataType: "number", dbType: "int", nullable: false }] }],
    relationships: [], measures: [],
  };
  const visual: Visual = {
    id: "kpi", type: "card", x: 0, y: 0, w: 120, h: 100, z: 0, filters: [], format: {},
    wells: { values: [{ id: "amount", kind: "column", field: { table: "sample", column: "amount" }, agg: "sum" }] },
  };
  const page = board.doc.pages[0]!;
  page.visuals = [visual];
  let r = await request("PUT", `/api/reports/${board.id}`, { model, doc: board.doc });
  assert.equal(r.statusCode, 200, r.body);
  r = await request("POST", `/api/reports/${board.id}/publish`, {});
  assert.equal(r.statusCode, 200, r.body);
  const legacy = store.getReport(board.id)!;
  assert.equal(legacy.published?.datasourceId, a);
  delete legacy.published!.datasourceId;
  store.saveReport(legacy);
  r = await request("PUT", `/api/reports/${board.id}/datasource`, { datasourceId: b });
  assert.equal(r.statusCode, 200, r.body);
  const args = { reportId: board.id, pageId: page.id, visualId: visual.id, extra: [] } satisfies Omit<QueryRequest, "mode">;
  r = await request("POST", "/api/query", { ...args, mode: "published" });
  assert.equal(r.statusCode, 200, r.body);
  r = await request("POST", "/api/query", { ...args, mode: "draft" });
  assert.equal(r.statusCode, 200, r.body);
  assert.deepEqual(used, [a, b]);
  assert.equal((await request("DELETE", `/api/datasources/${a}`)).statusCode, 400);
});

test("external SQLite works through configuration, catalog, saved model and report query", async t => {
  const dir = mkdtempSync(join(tmpdir(), "cc-external-e2e-"));
  const original = process.env.CC_EXTERNAL_SQLITE_DIR;
  process.env.CC_EXTERNAL_SQLITE_DIR = dir;
  const db = new DatabaseSync(join(dir, "sample.sqlite"));
  db.exec("CREATE TABLE sales(amount INTEGER NOT NULL); INSERT INTO sales VALUES (7),(11);");
  db.close();
  const { request, onClose } = await setup(true);
  t.after(async () => {
    await onClose();
    await closeAllDrivers();
    if (original === undefined) delete process.env.CC_EXTERNAL_SQLITE_DIR;
    else process.env.CC_EXTERNAL_SQLITE_DIR = original;
    rmSync(dir, { recursive: true, force: true });
  });
  const input = { kind: "sqlite", mode: "fields", name: "Synthetic local source", database: "sample.sqlite" };
  let r = await request("POST", "/api/datasources/test", { input });
  assert.equal(r.statusCode, 200, r.body);
  r = await request("POST", "/api/datasources", input);
  assert.equal(r.statusCode, 200, r.body);
  const source = r.json().id as string;
  r = await request("GET", `/api/datasources/${source}/tables`);
  assert.equal(r.statusCode, 200, r.body);
  assert.ok(r.json().some((table: { name: string }) => table.name === "sales"));
  r = await request("POST", `/api/datasources/${source}/columns`, { tables: [{ schema: "main", name: "sales" }] });
  assert.equal(r.statusCode, 200, r.body);
  const columns = r.json().columns["main.sales"];
  const board: ReportFull = (await request("POST", "/api/reports", { datasourceId: source })).json();
  const model: ModelDoc = { tables: [{ id: "sales", schema: "main", name: "sales", kind: "table", x: 0, y: 0, columns }], relationships: [], measures: [] };
  const page = board.doc.pages[0]!;
  page.visuals = [{
    id: "total", type: "card", x: 0, y: 0, w: 120, h: 100, z: 0, filters: [], format: {},
    wells: { values: [{ id: "amount", kind: "column", field: { table: "sales", column: "amount" }, agg: "sum" }] },
  }];
  r = await request("PUT", `/api/reports/${board.id}`, { model, doc: board.doc });
  assert.equal(r.statusCode, 200, r.body);
  r = await request("POST", "/api/query", { reportId: board.id, mode: "draft", pageId: page.id, visualId: "total", extra: [] });
  assert.equal(r.statusCode, 200, r.body);
  assert.deepEqual(r.json().main.rows, [[18]]);
});
