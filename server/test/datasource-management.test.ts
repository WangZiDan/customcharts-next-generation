import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { SqliteStore } from "../src/store.ts";
import { TextileStore } from "../src/textile/store.ts";
import { AccessStore } from "../src/access.ts";
import { HttpError, registerRoutes } from "../src/routes.ts";
import { newToken, sha256 } from "../src/crypto.ts";
import type { ReportFull, SystemDataset } from "../../shared/types.ts";

describe("管理员的数据源管理与系统数据集配置", () => {
  const app = Fastify(),
    accounts = new SqliteStore(":memory:"),
    business = new TextileStore(":memory:"),
    access = new AccessStore(":memory:");
  const admin = newToken(),
    designer = newToken();
  let administratorId = "",
    designerId = "",
    board: ReportFull;
  const request = (
    method: "GET" | "POST" | "PUT" | "DELETE",
    url: string,
    token = admin,
    payload?: object,
  ) => app.inject({ method, url, cookies: { cc_session: token }, payload });
  before(async () => {
    await app.register(cookie);
    app.setErrorHandler((error, _request, reply) =>
      reply
        .status(error instanceof HttpError ? error.status : 500)
        .send({ error: error instanceof Error ? error.message : "error" }),
    );
    for (const [role, token] of [
      ["editor", admin],
      ["viewer", designer],
    ] as const) {
      const user = accounts.createUser({
        username: crypto.randomUUID(),
        displayName: "虚构验收账号",
        role,
        passwordHash: "",
      });
      accounts.createSession(
        sha256(token),
        user.id,
        new Date(Date.now() + 300000).toISOString(),
      );
      if (role === "editor") administratorId = user.id;
      else designerId = user.id;
    }
    registerRoutes(app, {
      store: accounts,
      textileStore: business,
      accessStore: access,
    });
    await app.ready();
    const made = await request("POST", "/api/reports", admin, {
      name: "权限测试看板",
      datasourceId: "builtin_textile",
    });
    assert.equal(made.statusCode, 200, made.body);
    board = made.json();
    const group = await request("PUT", "/api/access/groups/restricted", admin, {
      name: "受限测试组",
      userIds: [administratorId, designerId],
      homeReportId: null,
    });
    assert.equal(group.statusCode, 200, group.body);
    const policy = await request(
      "PUT",
      `/api/reports/${board.id}/access`,
      admin,
      {
        revision: 0,
        enabled: true,
        grants: [
          {
            id: "limited",
            subject: "group",
            subjectId: "restricted",
            actions: ["view", "design"],
            pageIds: [],
            visualIds: [],
            hiddenBlockIds: [],
            deniedFields: [{ table: "samples", column: "recipe" }],
            filters: [],
          },
        ],
      },
    );
    assert.equal(policy.statusCode, 200, policy.body);
  });
  after(async () => {
    await app.close();
    accounts.close();
    business.close();
    access.close();
  });

  it("管理员即使加入受限看板组，也可新建、编辑、删除普通数据库连接及访问完整模型", async () => {
    const input = {
      name: "虚构连接",
      kind: "postgres",
      mode: "fields",
      host: "localhost",
      port: 5432,
      database: "synthetic",
    };
    const made = await request("POST", "/api/datasources", admin, input);
    assert.equal(made.statusCode, 200, made.body);
    assert.equal(made.json().category, "database");
    const id = made.json().id;
    const saved = await request("PUT", `/api/datasources/${id}`, admin, {
      ...input,
      name: "连接配置已修改",
      port: 5433,
    });
    assert.equal(saved.statusCode, 200, saved.body);
    assert.equal(saved.json().port, 5433);
    const report = (await request("GET", `/api/reports/${board.id}`)).json();
    assert.ok(report.permissions.includes("design"));
    assert.ok(
      report.model.tables
        .find((t: any) => t.id === "samples")
        .columns.some((c: any) => c.name === "recipe"),
    );
    const model = structuredClone(board.model);
    model.tables[0]!.label = "管理员可维护的模型";
    const changedModel = await request(
      "PUT",
      `/api/reports/${board.id}`,
      admin,
      { model },
    );
    assert.equal(changedModel.statusCode, 200, changedModel.body);
    board.model = model;
    assert.equal(
      (await request("DELETE", `/api/datasources/${id}`)).statusCode,
      200,
    );
    assert.equal(accounts.getDataSource(id), null);
  });

  it("具有看板设计权的普通账号仍不能管理连接、系统数据集或系统权限", async () => {
    const state = (await request("GET", "/api/auth/state", designer)).json();
    assert.equal(state.user.canDesign, true);
    for (const [method, url, payload] of [
      ["GET", "/api/datasources", undefined],
      ["POST", "/api/datasources", { name: "越权测试" }],
      ["PUT", "/api/datasources/builtin_textile", { name: "越权测试" }],
      ["DELETE", "/api/datasources/builtin_textile", undefined],
      ["GET", "/api/system-datasets/builtin_textile", undefined],
      ["PUT", "/api/system-datasets/builtin_textile", {}],
      ["POST", "/api/system-datasets/builtin_textile/check", {}],
      ["GET", "/api/access/groups", undefined],
    ] as const)
      assert.equal(
        (await request(method, url, designer, payload)).statusCode,
        403,
        `${method} ${url}`,
      );
    assert.equal(
      (
        await app.inject({
          method: "GET",
          url: "/api/system-datasets/builtin_textile",
        })
      ).statusCode,
      401,
    );
  });

  it("系统数据集配置保存后默认模型与元数据一致，已有看板及已发布模型不被覆盖", async () => {
    await request("POST", `/api/reports/${board.id}/publish`, admin, {
      visibility: "all",
      viewerIds: [],
      allowExport: true,
    });
    const dataset: SystemDataset = (
      await request("GET", "/api/system-datasets/builtin_textile")
    ).json();
    assert.equal(dataset.source.category, "system");
    dataset.name = "可配置纺织数据集";
    const samples = dataset.model.tables.find((t) => t.id === "samples")!;
    samples.label = "颜色样本";
    samples.description = "虚构字段说明";
    const field = samples.columns.find((c) => c.name === "recipe")!;
    field.label = "染色配方";
    field.description = "配方的默认说明";
    field.hidden = true;
    const saved = await request(
      "PUT",
      "/api/system-datasets/builtin_textile",
      admin,
      dataset,
    );
    assert.equal(saved.statusCode, 200, saved.body);
    assert.equal(saved.json().revision, dataset.revision + 1);
    const sources = (await request("GET", "/api/datasources")).json();
    assert.equal(
      sources.find((s: any) => s.id === "builtin_textile").name,
      dataset.name,
    );
    assert.equal(
      sources.filter((s: any) => s.id === "builtin_textile").length,
      1,
    );
    const tables = (
      await request("GET", "/api/datasources/builtin_textile/tables")
    ).json();
    assert.equal(
      tables.find((t: any) => t.name === "samples").label,
      samples.label,
    );
    const columns = await request(
      "POST",
      "/api/datasources/builtin_textile/columns",
      admin,
      { tables: [{ schema: "textile", name: "samples" }] },
    );
    assert.equal(
      columns
        .json()
        .columns["textile.samples"].find((c: any) => c.name === "recipe")
        .hidden,
      true,
    );
    const next = (
      await request("POST", "/api/reports", admin, {
        name: "默认模型验收",
        datasourceId: "builtin_textile",
      })
    ).json();
    assert.equal(
      next.model.tables
        .find((t: any) => t.id === "samples")
        .columns.find((c: any) => c.name === "recipe").label,
      field.label,
    );
    const existing = (await request("GET", `/api/reports/${board.id}`)).json();
    assert.deepEqual(existing.model, board.model);
    assert.equal(existing.datasourceName, dataset.name);
    const published = (
      await request("GET", `/api/reports/${board.id}/published`)
    ).json();
    assert.deepEqual(published.model, board.model);
    assert.equal(
      (
        await request(
          "PUT",
          "/api/system-datasets/builtin_textile",
          admin,
          dataset,
        )
      ).statusCode,
      409,
    );
  });

  it("非法字段配置不能改变物理结构；名称校验、未知数据集及可用性检查行为明确", async () => {
    const url = "/api/system-datasets/builtin_textile";
    const current = (await request("GET", url)).json();
    const original = structuredClone(current);
    current.model.tables[0].columns[0].name = "unknown_column";
    assert.equal((await request("PUT", url, admin, current)).statusCode, 400);
    assert.equal(
      (await request("PUT", url, admin, { ...original, name: " " })).statusCode,
      400,
    );
    assert.deepEqual((await request("GET", url)).json(), original);
    assert.equal(
      (await request("GET", "/api/system-datasets/unknown")).statusCode,
      404,
    );
    const health = await request("POST", `${url}/check`);
    assert.equal(health.statusCode, 200, health.body);
    assert.equal(health.json().tableCount, 5);
    const legacyTest = await request("POST", "/api/datasources/test", admin, {
      id: "builtin_textile",
    });
    assert.equal(legacyTest.statusCode, 200, legacyTest.body);
  });
});

it("系统数据集显示配置在存储关闭、重新打开后仍然存在", () => {
  const directory = mkdtempSync(join(tmpdir(), "customcharts-dataset-"));
  let store = new SqliteStore(join(directory, "app.db"));
  try {
    const config = {
      name: "持久配置",
      model: { tables: [], relationships: [], measures: [] },
      revision: 1,
      updatedAt: new Date().toISOString(),
    };
    store.saveSystemDataset("builtin_textile", config);
    store.close();
    store = new SqliteStore(join(directory, "app.db"));
    assert.deepEqual(store.getSystemDataset("builtin_textile"), config);
  } finally {
    store.close();
    assert.ok(directory.startsWith(join(tmpdir(), "customcharts-dataset-")));
    rmSync(directory, { recursive: true, force: true });
  }
});
