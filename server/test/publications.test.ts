import assert from "node:assert/strict";
import { before, after, describe, it } from "node:test";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { SqliteStore } from "../src/store.ts";
import { TextileStore } from "../src/textile/store.ts";
import { AccessStore } from "../src/access.ts";
import { HttpError, registerRoutes } from "../src/routes.ts";
import { newToken, sha256 } from "../src/crypto.ts";
import type { BoardAction } from "../../shared/access.ts";
import type { PublicationIndex } from "../../shared/publications.ts";
import type { ReportFull } from "../../shared/types.ts";

describe("发布菜单与展示工作台分离", () => {
  const app = Fastify(),
    accounts = new SqliteStore(":memory:"),
    business = new TextileStore(":memory:"),
    access = new AccessStore(":memory:");
  const admin = newToken(),
    viewer = newToken(),
    designer = newToken(),
    publisher = newToken(),
    stranger = newToken();
  let viewerId = "",
    publisherId = "",
    board: ReportFull;
  const request = (
    method: "GET" | "POST" | "PUT" | "DELETE",
    url: string,
    token = admin,
    payload?: object,
  ) => app.inject({ method, url, cookies: { cc_session: token }, payload });
  const index = async (token = admin): Promise<PublicationIndex> =>
    (await request("GET", "/api/publications", token)).json();
  before(async () => {
    await app.register(cookie);
    app.setErrorHandler((error, _request, reply) =>
      reply
        .status(error instanceof HttpError ? error.status : 500)
        .send({ error: error instanceof Error ? error.message : "error" }),
    );
    const ids = new Map<string, string>();
    for (const [role, token] of [
      ["editor", admin],
      ["viewer", viewer],
      ["viewer", designer],
      ["viewer", publisher],
      ["viewer", stranger],
    ] as const) {
      const user = accounts.createUser({
        username: crypto.randomUUID(),
        displayName: "虚构菜单验收账号",
        role,
        passwordHash: "",
      });
      accounts.createSession(
        sha256(token),
        user.id,
        new Date(Date.now() + 300000).toISOString(),
      );
      ids.set(token, user.id);
    }
    viewerId = ids.get(viewer)!;
    publisherId = ids.get(publisher)!;
    registerRoutes(app, {
      store: accounts,
      textileStore: business,
      accessStore: access,
    });
    await app.ready();
    const created = await request("POST", "/api/reports", admin, {
      name: "设计中的颜色看板",
      datasourceId: "builtin_textile",
    });
    assert.equal(created.statusCode, 200, created.body);
    board = created.json();
    board.doc.pages = ["orders", "colors", "history"].map((id, i) => ({
      id,
      name: ["订单列表", "颜色详情", "测量历史"][i]!,
      width: 1280,
      height: 720,
      visuals: [],
      filters: [],
    }));
    const saved = await request("PUT", `/api/reports/${board.id}`, admin, {
      doc: board.doc,
    });
    assert.equal(saved.statusCode, 200, saved.body);
    access.savePolicy({
      reportId: board.id,
      revision: 0,
      enabled: true,
      grants: [
        [viewer, ["view"]],
        [designer, ["view", "design"]],
        [publisher, ["publish"]],
      ].map(([token, actions], i) => ({
        id: `grant_${i}`,
        subject: "user",
        subjectId: ids.get(String(token))!,
        actions: actions as BoardAction[],
        pageIds: null,
        visualIds: null,
        hiddenBlockIds: [],
        deniedFields: [],
        filters: [],
      })),
    });
  });
  after(async () => {
    await app.close();
    accounts.close();
    business.close();
    access.close();
  });

  it("未发布内容不进入菜单，纯观看者不具有工作台或草稿访问能力", async () => {
    assert.equal(
      (await app.inject({ method: "GET", url: "/api/publications" }))
        .statusCode,
      401,
    );
    assert.deepEqual((await index()).menus, []);
    assert.equal((await index(viewer)).canWork, false);
    assert.equal((await index(designer)).canWork, true);
    assert.equal((await index(publisher)).canWork, true);
    assert.equal(
      (await request("GET", `/api/reports/${board.id}`, viewer)).statusCode,
      403,
    );
    assert.equal(
      (await request("GET", `/api/reports/${board.id}/review`, viewer))
        .statusCode,
      403,
    );
    assert.equal(
      (await request("GET", `/api/reports/${board.id}/review`, publisher))
        .statusCode,
      200,
    );
  });
  it("发布自动产生有权限的菜单与子页面，默认入口和排序真实保存", async () => {
    const menu = { name: "生产颜色跟踪", startPageId: "colors", order: 20 };
    const published = await request(
      "POST",
      `/api/reports/${board.id}/publish`,
      admin,
      { menu },
    );
    assert.equal(published.statusCode, 200, published.body);
    const result = await index(viewer);
    assert.equal(result.menus.length, 1);
    assert.equal(result.menus[0]!.name, menu.name);
    assert.equal(result.menus[0]!.startPageId, "colors");
    assert.deepEqual(
      result.menus[0]!.pages,
      board.doc.pages.map((page) => ({ id: page.id, name: page.name })),
    );
    assert.deepEqual(accounts.getReport(board.id)!.navigation, menu);
    assert.deepEqual(accounts.getReport(board.id)!.published!.menu, menu);
    assert.equal((await index(stranger)).menus.length, 0);
    assert.equal(
      (await index(publisher)).menus.length,
      0,
      "发布权限不能代替查看权限",
    );
  });
  it("菜单始终使用已发布名称和页面，未发布的修改不会泄露给观看者", async () => {
    const draft = structuredClone(board.doc);
    draft.pages[1]!.name = "尚未发布的页面名称";
    const saved = await request("PUT", `/api/reports/${board.id}`, admin, {
      name: "尚未发布的看板名称",
      doc: draft,
    });
    assert.equal(saved.statusCode, 200, saved.body);
    const before = JSON.stringify(await index(viewer));
    assert.ok(!before.includes("尚未发布"));
    const published = await request(
      "POST",
      `/api/reports/${board.id}/publish`,
      admin,
      {},
    );
    assert.equal(published.statusCode, 200, published.body);
    const after = await index(viewer);
    assert.equal(
      after.menus[0]!.name,
      "生产颜色跟踪",
      "自定义菜单名不能被草稿名称覆盖",
    );
    assert.equal(after.menus[0]!.pages[1]!.name, draft.pages[1]!.name);
  });
  it("子菜单受页面权限过滤，默认页被隐藏时回到有权页面，没有页面时菜单和直链均拒绝", async () => {
    let policy = access.policy(board.id)!;
    policy.grants.find((grant) => grant.subjectId === viewerId)!.pageIds = [
      "history",
    ];
    access.savePolicy(policy);
    let menus = (await index(viewer)).menus;
    assert.deepEqual(menus[0]!.pages, [{ id: "history", name: "测量历史" }]);
    assert.equal(menus[0]!.startPageId, "history");
    const visible = await request(
      "GET",
      `/api/reports/${board.id}/published`,
      viewer,
    );
    assert.equal(visible.statusCode, 200, visible.body);
    assert.equal(visible.json().publicationMenu.startPageId, "history");
    policy = access.policy(board.id)!;
    policy.grants.find((grant) => grant.subjectId === viewerId)!.pageIds = [];
    access.savePolicy(policy);
    menus = (await index(viewer)).menus;
    assert.equal(menus.length, 0);
    assert.equal(
      (await request("GET", `/api/reports/${board.id}/published`, viewer))
        .statusCode,
      403,
    );
    policy = access.policy(board.id)!;
    policy.grants.find((grant) => grant.subjectId === viewerId)!.pageIds = null;
    access.savePolicy(policy);
  });
  it("旧发布快照无需重新发布也有菜单，菜单顺序稳定且不暴露额外工作台信息", async () => {
    const made = (
      await request("POST", "/api/reports", admin, {
        name: "历史发布菜单",
        datasourceId: "builtin_textile",
      })
    ).json();
    await request("POST", `/api/reports/${made.id}/publish`, admin, {
      visibility: "all",
    });
    const old = accounts.getReport(made.id)!;
    delete old.navigation;
    delete old.published!.menu;
    accounts.saveReport(old);
    const result = await index(viewer);
    assert.equal(result.menus.length, 2);
    assert.equal(result.menus[0]!.name, "历史发布菜单");
    assert.equal(result.menus[0]!.order, 0);
    assert.equal(result.canWork, false);
    assert.ok(!("model" in result.menus[0]!));
  });
  it("非法菜单或无权限的发布请求不会改变已有发布内容", async () => {
    const before = accounts.getReport(board.id)!.published;
    for (const menu of [
      { name: "", startPageId: "colors", order: 0 },
      { name: "无效页", startPageId: "missing", order: 0 },
      { name: "排序错误", startPageId: "colors", order: 0.5 },
    ])
      assert.equal(
        (
          await request("POST", `/api/reports/${board.id}/publish`, admin, {
            menu,
          })
        ).statusCode,
        400,
      );
    assert.equal(
      (await request("POST", `/api/reports/${board.id}/publish`, viewer, {}))
        .statusCode,
      403,
    );
    const policy = access.policy(board.id)!;
    policy.grants.find((grant) => grant.subjectId === publisherId)!.pageIds = [
      "history",
    ];
    access.savePolicy(policy);
    assert.equal(
      (
        await request("POST", `/api/reports/${board.id}/publish`, publisher, {
          menu: { name: "越权默认页", startPageId: "colors", order: 0 },
        })
      ).statusCode,
      400,
    );
    assert.deepEqual(accounts.getReport(board.id)!.published, before);
  });
  it("取消发布立即移除菜单，重新发布保留配置，撤权或删除后旧链接不能继续使用", async () => {
    const cancelled = await request(
      "POST",
      `/api/reports/${board.id}/unpublish`,
    );
    assert.equal(cancelled.statusCode, 200, cancelled.body);
    assert.ok(
      !(await index(viewer)).menus.some((menu) => menu.reportId === board.id),
    );
    assert.equal(
      (await request("GET", `/api/reports/${board.id}/published`, viewer))
        .statusCode,
      404,
    );
    await request("POST", `/api/reports/${board.id}/publish`, admin, {});
    assert.equal(
      (await index(viewer)).menus.find((menu) => menu.reportId === board.id)!
        .name,
      "生产颜色跟踪",
    );
    const policy = access.policy(board.id)!;
    policy.grants.find((grant) => grant.subjectId === viewerId)!.actions = [];
    access.savePolicy(policy);
    assert.ok(
      !(await index(viewer)).menus.some((menu) => menu.reportId === board.id),
    );
    assert.equal(
      (await request("GET", `/api/reports/${board.id}/published`, viewer))
        .statusCode,
      403,
    );
    assert.equal(
      (await request("DELETE", `/api/reports/${board.id}`)).statusCode,
      200,
    );
    assert.ok(
      !(await index()).menus.some((menu) => menu.reportId === board.id),
    );
  });
});
