import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { SqliteStore } from "../src/store.ts";
import { TextileStore } from "../src/textile/store.ts";
import { AccessStore } from "../src/access.ts";
import { HttpError, registerRoutes } from "../src/routes.ts";
import { createOrderDemo } from "../src/textile/order-demo.ts";
import { newToken, sha256 } from "../src/crypto.ts";
import { cardBlock } from "../../shared/card-template.ts";
import type { AccountAccess } from "../../shared/account-access.ts";
import type { ReportFull } from "../../shared/types.ts";

describe("自定义展示模式与集中账号授权", () => {
  const app = Fastify(),
    accounts = new SqliteStore(":memory:"),
    business = new TextileStore(":memory:"),
    access = new AccessStore(":memory:");
  const admin = newToken(),
    user = newToken(),
    other = newToken();
  let userId = "",
    adminId = "",
    sampleId = "",
    flowId = "",
    lineId = "";
  let board: ReportFull, second: ReportFull;
  const request = (
    method: "GET" | "POST" | "PUT",
    url: string,
    token = admin,
    payload?: object,
  ) => app.inject({ method, url, cookies: { cc_session: token }, payload });
  const read = async (): Promise<AccountAccess> =>
    (await request("GET", `/api/access/accounts/${userId}`)).json();
  before(async () => {
    await app.register(cookie);
    app.setErrorHandler((error, _request, reply) =>
      reply
        .status(error instanceof HttpError ? error.status : 500)
        .send({ error: error instanceof Error ? error.message : "error" }),
    );
    for (const [role, token] of [
      ["editor", admin],
      ["viewer", user],
      ["viewer", other],
    ] as const) {
      const account = accounts.createUser({
        username: crypto.randomUUID(),
        displayName: "虚构验收账号",
        role,
        passwordHash: "never-return-this",
      });
      accounts.createSession(
        sha256(token),
        account.id,
        new Date(Date.now() + 300000).toISOString(),
      );
      if (token === user) userId = account.id;
      if (token === admin) adminId = account.id;
    }
    const order = createOrderDemo(business);
    lineId = order.lines[0]!.id;
    flowId = business.orders
      .links()
      .find((link) => link.lineId === lineId)!.flowId;
    sampleId = business.get(flowId, true)!.samples[0]!.id;
    registerRoutes(app, {
      store: accounts,
      textileStore: business,
      accessStore: access,
    });
    await app.ready();
    board = (
      await request("POST", "/api/reports", admin, {
        name: "只读颜色展示",
        datasourceId: "builtin_textile",
        template: "color-flow",
      })
    ).json();
    second = (
      await request("POST", "/api/reports", admin, {
        name: "第二份展示",
        datasourceId: "builtin_textile",
        template: "color-flow",
      })
    ).json();
    // 模拟历史发布名单，以验证集中授权转换不会改变其他账号权限。
    for (const report of [board, second]) {
      const response = await request(
        "POST",
        `/api/reports/${report.id}/publish`,
        admin,
        { visibility: "all", viewerIds: [], allowExport: true },
      );
      assert.equal(response.statusCode, 200, response.body);
    }
  });
  after(async () => {
    await app.close();
    accounts.close();
    business.close();
    access.close();
  });

  it("正式默认模式下，即使管理员也不能通过九个旧接口写入业务数据", async () => {
    const before = {
      flows: business.all(),
      orders: business.orders.all(),
      confirmed: business.get(flowId, true),
    };
    const endpoints: ["POST" | "PUT", string][] = [
      ["POST", "/api/textile/flows"],
      ["PUT", `/api/textile/flows/${flowId}`],
      ["POST", `/api/textile/flows/${flowId}/publish`],
      ["POST", "/api/textile/orders"],
      ["PUT", `/api/textile/orders/${business.orders.all()[0]!.id}`],
      ["PUT", `/api/textile/flows/${flowId}/order-link`],
      ["POST", "/api/textile/order-demo"],
      ["POST", "/api/textile/sources/fake/import-order"],
      ["POST", `/api/reports/${board.id}/records/${sampleId}`],
    ];
    for (const [method, path] of endpoints)
      for (const token of [admin, user]) {
        const response = await request(
          method,
          `${path}?ignored=true`,
          token,
          {},
        );
        assert.equal(
          response.statusCode,
          405,
          `${method} ${path}: ${response.body}`,
        );
      }
    assert.deepEqual(
      {
        flows: business.all(),
        orders: business.orders.all(),
        confirmed: business.get(flowId, true),
      },
      before,
    );
  });

  it("业务只读不影响自定义查询、已有数据读取和 QTX 导出", async () => {
    const query = await request("POST", "/api/query", admin, {
      reportId: board.id,
      mode: "published",
      pageId: "colors",
      visualId: "sample_cards",
      extra: [],
    });
    assert.equal(query.statusCode, 200, query.body);
    assert.ok(query.json().main.rows.length > 0);
    const qtx = await request(
      "POST",
      `/api/reports/${board.id}/records/${sampleId}/qtx`,
    );
    assert.equal(qtx.statusCode, 200, qtx.body);
    assert.match(qtx.body, /REFLPOINTS=/);
    const oldExport = await request(
      "POST",
      `/api/textile/flows/${flowId}/qtx`,
      admin,
      { sampleIds: [sampleId], mode: "published" },
    );
    assert.equal(oldExport.statusCode, 200, oldExport.body);
  });

  it("旧模板中的维护按钮不再返回或显示，存储中的业务记录和原设计仍保留", async () => {
    const stored = accounts.getReport(board.id)!;
    const legacy = cardBlock("button");
    legacy.action = "maintain";
    stored.doc.pages[1]!.visuals[0]!.cardTemplate!.blocks.push(legacy);
    stored.published!.doc = structuredClone(stored.doc);
    accounts.saveReport(stored);
    for (const suffix of ["", "/published", "/review"]) {
      const response = await request(
        "GET",
        `/api/reports/${board.id}${suffix}`,
      );
      assert.equal(response.statusCode, 200, response.body);
      assert.ok(
        !response
          .json()
          .doc.pages.some((page: any) =>
            page.visuals.some((visual: any) =>
              visual.cardTemplate?.blocks.some(
                (block: any) => block.action === "maintain",
              ),
            ),
          ),
      );
    }
    assert.ok(
      accounts
        .getReport(board.id)!
        .doc.pages[1]!.visuals[0]!.cardTemplate!.blocks.some(
          (block) => block.action === "maintain",
        ),
    );
  });

  it("一份账号清单可同时授予查看、设计、发布、导出，其他账号原有权限保持不变", async () => {
    const initial = await read();
    const explicit = await request(
      "GET",
      `/api/reports/${board.id}/access?explicit=true`,
    );
    assert.equal(explicit.statusCode, 200, explicit.body);
    assert.equal(explicit.json().enabled, true);
    assert.ok(
      explicit.json().grants.some((grant: any) => grant.subjectId === userId),
    );
    assert.equal(
      access.policy(board.id),
      null,
      "打开高级设置不能自行保存或改变旧授权",
    );
    assert.ok(!JSON.stringify(initial).includes("never-return-this"));
    assert.ok(!("passwordHash" in initial.user));
    const firstRow = initial.boards.find((row) => row.reportId === board.id)!;
    const secondRow = initial.boards.find((row) => row.reportId === second.id)!;
    assert.deepEqual(firstRow.direct, ["view", "export"]);
    const saved = await request(
      "PUT",
      `/api/access/accounts/${userId}`,
      admin,
      {
        changes: [
          {
            reportId: board.id,
            revision: firstRow.revision,
            actions: ["view", "design", "publish", "export"],
          },
          {
            reportId: second.id,
            revision: secondRow.revision,
            actions: ["view"],
          },
        ],
        homeReportId: board.id,
      },
    );
    assert.equal(saved.statusCode, 200, saved.body);
    assert.deepEqual(
      saved.json().boards.find((row: any) => row.reportId === board.id)
        .effective,
      ["view", "design", "publish", "export"],
    );
    assert.equal(
      (await request("GET", "/api/auth/state", user)).json().user.canDesign,
      true,
    );
    assert.equal(
      (await request("GET", "/api/auth/state", user)).json().user.homeReportId,
      board.id,
    );
    assert.equal(
      (await request("GET", `/api/reports/${board.id}`, user)).statusCode,
      200,
    );
    assert.equal(
      (await request("POST", `/api/reports/${board.id}/publish`, user, {}))
        .statusCode,
      200,
    );
    assert.equal(
      (await request("GET", `/api/reports/${board.id}/published`, other))
        .statusCode,
      200,
    );
    assert.equal(
      (await request("GET", "/api/datasources", user)).statusCode,
      403,
    );
  });

  it("批量授权和已配置的字段、页面、数据范围不会被账号操作清单清除", async () => {
    const current = access.policy(second.id)!;
    access.saveGroup({
      id: "scope_group",
      name: "可选批量设置",
      userIds: [userId],
      homeReportId: null,
    });
    current.grants.push({
      id: "scope",
      subject: "group",
      subjectId: "scope_group",
      actions: ["view"],
      pageIds: ["colors"],
      visualIds: null,
      hiddenBlockIds: [],
      deniedFields: [{ table: "samples", column: "recipe" }],
      filters: [
        {
          id: "scope_filter",
          field: { table: "lines", column: "id" },
          op: "eq",
          values: [lineId],
        },
      ],
    });
    const preserved = structuredClone(
      access.savePolicy(current).grants.find((grant) => grant.id === "scope"),
    );
    const row = (await read()).boards.find(
      (row) => row.reportId === second.id,
    )!;
    assert.deepEqual(row.inherited, ["view"]);
    assert.equal(row.limited, true);
    const response = await request(
      "PUT",
      `/api/access/accounts/${userId}`,
      admin,
      {
        changes: [
          {
            reportId: second.id,
            revision: row.revision,
            actions: ["view", "design", "export"],
          },
        ],
      },
    );
    assert.equal(response.statusCode, 200, response.body);
    const scoped = (
      await request("GET", `/api/reports/${second.id}`, user)
    ).json();
    assert.equal(scoped.doc.pages.length, 1);
    assert.ok(
      !scoped.model.tables
        .find((table: any) => table.id === "samples")
        .columns.some((column: any) => column.name === "recipe"),
    );
    assert.deepEqual(
      access.policy(second.id)!.grants.find((grant) => grant.id === "scope"),
      preserved,
    );
  });

  it("过期版本、非法默认看板或非法操作会整批拒绝，不会留下半份授权", async () => {
    const rows = (await read()).boards;
    const first = rows.find((row) => row.reportId === board.id)!,
      last = rows.find((row) => row.reportId === second.id)!;
    const before = [access.policy(board.id), access.policy(second.id)];
    const conflict = await request(
      "PUT",
      `/api/access/accounts/${userId}`,
      admin,
      {
        changes: [
          { reportId: board.id, revision: first.revision, actions: ["view"] },
          {
            reportId: second.id,
            revision: last.revision - 1,
            actions: ["view"],
          },
        ],
      },
    );
    assert.equal(conflict.statusCode, 409, conflict.body);
    const invalidHome = await request(
      "PUT",
      `/api/access/accounts/${userId}`,
      admin,
      {
        changes: [
          { reportId: board.id, revision: first.revision, actions: ["view"] },
        ],
        homeReportId: "unknown",
      },
    );
    assert.equal(invalidHome.statusCode, 400, invalidHome.body);
    const retired = await request(
      "PUT",
      `/api/access/accounts/${userId}`,
      admin,
      {
        changes: [
          {
            reportId: board.id,
            revision: first.revision,
            actions: ["view", "maintain"],
          },
        ],
      },
    );
    assert.equal(retired.statusCode, 400, retired.body);
    assert.deepEqual(
      [access.policy(board.id), access.policy(second.id)],
      before,
    );
  });

  it("普通账号不能读取或修改授权清单，管理员始终全权，撤回查看会阻断旧链接", async () => {
    assert.equal(
      (await request("GET", `/api/access/accounts/${userId}`, user)).statusCode,
      403,
    );
    assert.equal(
      (
        await request("PUT", `/api/access/accounts/${userId}`, user, {
          changes: [],
        })
      ).statusCode,
      403,
    );
    const administrator = (
      await request("GET", `/api/access/accounts/${adminId}`)
    ).json();
    assert.deepEqual(administrator.boards[0].effective, [
      "view",
      "design",
      "publish",
      "export",
    ]);
    assert.equal(
      (
        await request("PUT", `/api/access/accounts/${adminId}`, admin, {
          changes: [{ reportId: board.id, revision: 0, actions: [] }],
        })
      ).statusCode,
      400,
    );
    const row = (await read()).boards.find((row) => row.reportId === board.id)!;
    const revoked = await request(
      "PUT",
      `/api/access/accounts/${userId}`,
      admin,
      {
        changes: [{ reportId: board.id, revision: row.revision, actions: [] }],
        homeReportId: null,
      },
    );
    assert.equal(revoked.statusCode, 200, revoked.body);
    assert.equal(
      (await request("GET", `/api/reports/${board.id}/published`, user))
        .statusCode,
      403,
    );
    assert.equal(
      (await request("GET", `/api/reports/${board.id}`, user)).statusCode,
      403,
    );
    assert.equal(
      (
        await request(
          "POST",
          `/api/reports/${board.id}/records/${sampleId}/qtx`,
          user,
        )
      ).statusCode,
      403,
    );
  });
  it("新建看板默认不共享，发布时未提供授权参数也不会扩大可见范围", async () => {
    const created = await request("POST", "/api/reports", admin, {
      name: "默认私有设计",
      datasourceId: "builtin_textile",
    });
    assert.equal(created.statusCode, 200, created.body);
    const report = created.json();
    assert.equal(report.visibility, "users");
    const published = await request(
      "POST",
      `/api/reports/${report.id}/publish`,
      admin,
      {},
    );
    assert.equal(published.statusCode, 200, published.body);
    assert.equal(published.json().visibility, "users");
    assert.equal(
      (await request("GET", `/api/reports/${report.id}/published`, other))
        .statusCode,
      403,
    );
  });
});
