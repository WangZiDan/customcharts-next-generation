import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { AccessStore } from "../src/access.ts";
import { SqliteStore } from "../src/store.ts";
import { TextileStore } from "../src/textile/store.ts";
import { createOrderDemo } from "../src/textile/order-demo.ts";
import { datasetModel, textileDataset } from "../src/textile/dataset.ts";
import { HttpError, registerRoutes } from "../src/routes.ts";
import { newToken, sha256 } from "../src/crypto.ts";
import type { BoardPolicy } from "../../shared/access.ts";
import type { ReportFull, Visual } from "../../shared/types.ts";

describe("可设计颜色看板与权限隔离", () => {
  const app = Fastify(),
    accounts = new SqliteStore(":memory:"),
    business = new TextileStore(":memory:"),
    access = new AccessStore(":memory:");
  const admin = newToken(),
    viewer = newToken(),
    other = newToken();
  let userId = "",
    otherId = "",
    board: ReportFull,
    policy: BoardPolicy,
    allowedLine = "",
    sampleId = "",
    flowId = "";
  before(async () => {
    await app.register(cookie);
    app.setErrorHandler((e, _req, reply) =>
      reply
        .status(e instanceof HttpError ? e.status : 500)
        .send({ error: e instanceof Error ? e.message : "error" }),
    );
    for (const [role, token] of [
      ["editor", admin],
      ["viewer", viewer],
      ["viewer", other],
    ] as const) {
      const u = accounts.createUser({
        username: crypto.randomUUID(),
        displayName: "虚构测试账号",
        role,
        passwordHash: "",
      });
      accounts.createSession(
        sha256(token),
        u.id,
        new Date(Date.now() + 300000).toISOString(),
      );
      if (token === viewer) userId = u.id;
      if (token === other) otherId = u.id;
    }
    const order = createOrderDemo(business);
    allowedLine = order.lines[0]!.id;
    const link = business.orders.links().find((l) => l.lineId === allowedLine)!;
    flowId = link.flowId;
    sampleId = business.get(flowId)!.samples[0]!.id;
    registerRoutes(app, {
      allowBusinessWrites: true, // 验证旧记录版本兼容性，不用于正式服务配置。
      store: accounts,
      textileStore: business,
      accessStore: access,
    });
    await app.ready();
  });
  after(async () => {
    await app.close();
    accounts.close();
    business.close();
    access.close();
  });
  const req = (
    method: "GET" | "POST" | "PUT",
    url: string,
    token: string,
    payload?: any,
  ) => app.inject({ method, url, cookies: { cc_session: token }, payload });
  const query = (
    token = viewer,
    pageId = "colors",
    visualId = "sample_cards",
    extra: any[] = [],
  ) =>
    req("POST", "/api/query", token, {
      reportId: board.id,
      mode: "published",
      pageId,
      visualId,
      extra,
    });
  const updatePolicy = async (p: BoardPolicy) => {
    const res = await req("PUT", `/api/reports/${board.id}/access`, admin, p);
    assert.equal(res.statusCode, 200, res.body);
    policy = res.json();
  };
  it("内置数据源是真实确认快照，可查询光谱和配方；订单页面只是可编辑示例", async () => {
    const ds = await textileDataset(business).query(
      'SELECT "lab_l","spectrum","recipe" FROM "textile"."samples" WHERE "id"=?',
      [sampleId],
    );
    assert.equal(ds.rows.length, 1);
    assert.equal(typeof ds.rows[0]![0], "number");
    assert.equal(JSON.parse(String(ds.rows[0]![1])).length, 31);
    const made = await req("POST", "/api/reports", admin, {
      name: "可配置颜色看板",
      datasourceId: "builtin_textile",
      template: "color-flow",
    });
    assert.equal(made.statusCode, 200, made.body);
    board = made.json();
    assert.equal(board.doc.pages.length, 3);
    assert.equal(board.doc.pages[1]!.visuals[0]!.type, "colorCards");
    assert.ok(
      board.doc.pages[1]!.visuals[0]!.cardTemplate!.blocks.some(
        (b) => b.kind === "spectrum",
      ),
    );
    await req("POST", `/api/reports/${board.id}/publish`, admin, {
      visibility: "all",
      viewerIds: [],
      allowExport: true,
    });
    const results = await query(admin);
    assert.equal(results.statusCode, 200, results.body);
    assert.ok(results.json().main.rows.length > 0);
    await assert.rejects(
      textileDataset(business).query("DELETE FROM textile.samples"),
      /只读/,
    );
  });
  it("权限组授权、指定默认看板，页面与字段限制在服务端同时生效", async () => {
    const group = await req("PUT", "/api/access/groups/test_group", admin, {
      name: "测试生产组",
      userIds: [userId],
      homeReportId: board.id,
    });
    assert.equal(group.statusCode, 200);
    policy = {
      reportId: board.id,
      revision: 0,
      enabled: true,
      grants: [
        {
          id: "grant_one",
          subject: "group",
          subjectId: "test_group",
          actions: ["view"],
          pageIds: ["colors", "history"],
          visualIds: null,
          hiddenBlockIds: [],
          deniedFields: [{ table: "samples", column: "recipe" }],
          filters: [
            {
              id: "scope",
              field: { table: "lines", column: "id" },
              op: "in",
              values: [allowedLine],
            },
          ],
        },
      ],
    };
    await updatePolicy(policy);
    const visible = await req(
      "GET",
      `/api/reports/${board.id}/published`,
      viewer,
    );
    assert.equal(visible.statusCode, 200, visible.body);
    const doc = visible.json();
    assert.equal(doc.doc.pages.length, 2);
    assert.ok(!doc.doc.pages.some((p: any) => p.id === "orders"));
    assert.ok(
      !doc.model.tables
        .find((t: any) => t.id === "samples")
        .columns.some((c: any) => c.name === "recipe"),
    );
    assert.ok(
      !doc.model.tables
        .find((t: any) => t.id === "measurements")
        .columns.some((c: any) => c.name === "recipe"),
    );
    const fields = (await query()).json().main.fields;
    assert.ok(!fields.some((f: any) => f.field?.column === "recipe"));
    const actual = await query();
    assert.equal(actual.statusCode, 200, actual.body);
    assert.equal(
      actual.json().main.rows.length,
      business.get(flowId, true)!.samples.length,
    );
    assert.equal(
      (await req("GET", "/api/auth/state", viewer)).json().user.homeReportId,
      board.id,
    );
    assert.equal(
      (await req("GET", `/api/reports/${board.id}/published`, other))
        .statusCode,
      403,
    );
    assert.equal(
      (await req("GET", `/api/textile/flows/${flowId}`, viewer)).statusCode,
      404,
      "旧专用接口不能绕过新看板字段权限",
    );
    assert.equal(
      (await query(viewer, "orders", "order_table")).statusCode,
      404,
    );
    assert.equal(
      (
        await query(viewer, "colors", "sample_cards", [
          {
            id: "probe",
            field: { table: "samples", column: "recipe" },
            op: "notNull",
            values: [],
          },
        ])
      ).statusCode,
      403,
    );
    assert.equal(
      (
        await req("POST", "/api/query", viewer, {
          reportId: board.id,
          mode: "published",
          pageId: "colors",
          visualId: "sample_cards",
          exportRows: true,
          extra: [],
        })
      ).statusCode,
      403,
    );
  });
  it("空授权和不可达的数据范围均拒绝，缓存不把另一个账号的范围带过来", async () => {
    let p = structuredClone(policy);
    p.grants[0]!.filters[0]!.values = [];
    await updatePolicy(p);
    assert.equal((await query()).statusCode, 400);
    p = structuredClone(policy);
    p.grants[0]!.filters[0]!.values = [allowedLine];
    p.grants.push({
      ...structuredClone(p.grants[0]!),
      id: "other_user",
      subject: "user",
      subjectId: otherId,
      filters: [
        {
          id: "other_scope",
          field: { table: "lines", column: "id" },
          op: "in",
          values: ["no_such_line"],
        },
      ],
    });
    await updatePolicy(p);
    const empty = await query(other);
    assert.equal(empty.statusCode, 200, empty.body);
    assert.equal(empty.json().main.rows.length, 0);
    assert.ok((await query()).json().main.rows.length > 0);
    const model = datasetModel();
    model.tables.push({ ...structuredClone(model.tables[0]!), id: "detached" });
    const r = accounts.getReport(board.id)!;
    r.model = model;
    r.published!.model = model;
    accounts.saveReport(r);
    p = structuredClone(policy);
    p.grants[0]!.filters = [
      {
        id: "detached_scope",
        field: { table: "detached", column: "id" },
        op: "in",
        values: ["x"],
      },
    ];
    await updatePolicy(p);
    assert.equal((await query()).statusCode, 400);
    p = structuredClone(policy);
    p.grants = p.grants.slice(0, 1);
    p.grants[0]!.filters = [
      {
        id: "scope",
        field: { table: "lines", column: "id" },
        op: "in",
        values: [allowedLine],
      },
    ];
    await updatePolicy(p);
  });
  it("受限设计者可改可见卡片内容，隐藏配方保留且不能更换模型或发布", async () => {
    const p = structuredClone(policy);
    p.grants[0]!.actions = ["view", "design"];
    await updatePolicy(p);
    const got = await req("GET", `/api/reports/${board.id}`, viewer);
    assert.equal(got.statusCode, 200, got.body);
    const editable: ReportFull = got.json();
    const card = editable.doc.pages.find((p) => p.id === "colors")!.visuals[0]!;
    assert.ok(!card.cardTemplate!.blocks.some((b) => b.kind === "recipe"));
    card.cardTemplate!.blocks.find((b) => b.kind === "text")!.text =
      "权限内修改";
    const saved = await req("PUT", `/api/reports/${board.id}`, viewer, {
      model: editable.model,
      doc: editable.doc,
    });
    assert.equal(saved.statusCode, 200, saved.body);
    assert.ok(
      accounts
        .getReport(board.id)!
        .doc.pages.find((p) => p.id === "colors")!
        .visuals[0]!.cardTemplate!.blocks.some((b) => b.kind === "recipe"),
    );
    assert.equal(
      (
        await req("PUT", `/api/reports/${board.id}`, viewer, {
          model: { tables: [], relationships: [], measures: [] },
        })
      ).statusCode,
      403,
    );
    assert.equal(
      (await req("POST", `/api/reports/${board.id}/publish`, viewer, {}))
        .statusCode,
      403,
    );
    const q = await req("POST", "/api/query", viewer, {
      reportId: board.id,
      mode: "published",
      pageId: "colors",
      visualId: "sample_cards",
      visual: {
        id: "fake",
        type: "table",
        wells: {
          columns: [
            {
              id: "steal",
              kind: "column",
              field: { table: "samples", column: "recipe" },
            },
          ],
        },
      },
      model: {},
      extra: [],
    });
    assert.equal(q.statusCode, 200, q.body);
    assert.ok(
      !q.json().main.fields.some((f: any) => f.field?.column === "recipe"),
    );
  });
  it("维护权限与导出权限独立；新增测量留历史且确认后可立即读取", async () => {
    assert.equal(
      (await req("GET", `/api/reports/${board.id}/records/${sampleId}`, viewer))
        .statusCode,
      403,
    );
    const p = structuredClone(policy);
    p.grants[0]!.actions = ["view", "maintain", "export"];
    await updatePolicy(p);
    const info = await req(
      "GET",
      `/api/reports/${board.id}/records/${sampleId}`,
      viewer,
    );
    assert.equal(info.statusCode, 200, info.body);
    assert.equal(info.json().fields.recipe, undefined);
    assert.equal(
      (
        await req(
          "POST",
          `/api/reports/${board.id}/records/${sampleId}`,
          viewer,
          {
            revision: info.json().revision,
            recipe: { name: "禁止配方", items: [] },
          },
        )
      ).statusCode,
      403,
    );
    const before = business.get(flowId)!.samples.find((s) => s.id === sampleId)!
      .measurements.length;
    const update = await req(
      "POST",
      `/api/reports/${board.id}/records/${sampleId}`,
      viewer,
      {
        revision: info.json().revision,
        measurement: {
          lab_l: 0,
          lab_a: 0,
          lab_b: 0,
          spectrum: [
            { wavelength: 400, reflectance: 0 },
            { wavelength: 410, reflectance: 5 },
          ],
        },
      },
    );
    assert.equal(update.statusCode, 200, update.body);
    assert.equal(
      business.get(flowId, true)!.samples.find((s) => s.id === sampleId)!
        .measurements.length,
      before + 1,
    );
    const qtx = await req(
      "POST",
      `/api/reports/${board.id}/records/${sampleId}/qtx`,
      viewer,
    );
    assert.equal(qtx.statusCode, 200, qtx.body);
    assert.match(qtx.body, /STD_REFLPOINTS=2/);
    const q = await query();
    assert.equal(q.statusCode, 200, q.body);
    const fields = q.json().main.fields,
      index = fields.findIndex((f: any) => f.field?.column === "lab_l");
    assert.ok(q.json().main.rows.some((r: any[]) => r[index] === 0));
    assert.equal(
      (await req("GET", `/api/reports/${board.id}/records/not_allowed`, viewer))
        .statusCode,
      404,
    );
  });
  it("隐藏卡片内容块会同时移除未使用的取数字段，组件限制与组成员变更立即生效", async () => {
    const p = structuredClone(policy),
      recipe = accounts
        .getReport(board.id)!
        .published!.doc.pages.find((p) => p.id === "colors")!
        .visuals[0]!.cardTemplate!.blocks.find((b) => b.kind === "recipe")!;
    p.grants[0]!.actions = ["view"];
    p.grants[0]!.deniedFields = [];
    p.grants[0]!.hiddenBlockIds = [recipe.id];
    p.grants[0]!.visualIds = ["sample_cards"];
    await updatePolicy(p);
    const data = await query();
    assert.equal(data.statusCode, 200, data.body);
    assert.ok(
      !data.json().main.fields.some((f: any) => f.field?.column === "recipe"),
    );
    assert.equal(
      (await query(viewer, "history", "history_cards")).statusCode,
      404,
    );
    access.saveGroup({
      id: "test_group",
      name: "测试生产组",
      userIds: [],
      homeReportId: board.id,
    });
    assert.equal((await query()).statusCode, 403);
    assert.equal(
      (await req("GET", `/api/reports/${board.id}/published`, viewer))
        .statusCode,
      403,
    );
    access.saveGroup({
      id: "test_group",
      name: "测试生产组",
      userIds: [userId],
      homeReportId: board.id,
    });
  });
  it("发布权限不泄露隐藏配置；维护者不能把其他人的未确认草稿一同发布", async () => {
    let p = structuredClone(policy);
    p.grants[0]!.actions = ["view", "publish"];
    p.grants[0]!.deniedFields = [{ table: "samples", column: "recipe" }];
    p.grants[0]!.hiddenBlockIds = [];
    p.grants[0]!.visualIds = null;
    await updatePolicy(p);
    const review = await req("GET", `/api/reports/${board.id}/review`, viewer);
    assert.equal(review.statusCode, 200, review.body);
    assert.equal(
      (await req("GET", `/api/reports/${board.id}`, viewer)).statusCode,
      403,
    );
    const preview = await req("POST", "/api/query", viewer, {
      reportId: board.id,
      mode: "draft",
      pageId: "colors",
      visualId: "sample_cards",
      extra: [],
      model: {},
      visual: {
        id: "sample_cards",
        type: "table",
        wells: {
          columns: [
            {
              id: "bad",
              kind: "column",
              field: { table: "samples", column: "recipe" },
            },
          ],
        },
      },
    });
    assert.equal(preview.statusCode, 200, preview.body);
    assert.ok(
      !preview
        .json()
        .main.fields.some((f: any) => f.field?.column === "recipe"),
    );
    const pub = await req(
      "POST",
      `/api/reports/${board.id}/publish`,
      viewer,
      {},
    );
    assert.equal(pub.statusCode, 200, pub.body);
    assert.ok(
      !pub
        .json()
        .model.tables.find((t: any) => t.id === "samples")
        .columns.some((c: any) => c.name === "recipe"),
    );
    assert.ok(
      !pub
        .json()
        .doc.pages.find((p: any) => p.id === "colors")
        .visuals[0].cardTemplate.blocks.some((b: any) => b.kind === "recipe"),
    );
    p = structuredClone(policy);
    p.grants[0]!.actions = ["view", "maintain"];
    await updatePolicy(p);
    const f = business.get(flowId)!,
      confirmedRevision = f.publishedRevision;
    const draft = business.save({ ...f, name: "未确认草稿（虚构测试）" });
    const update = await req(
      "POST",
      `/api/reports/${board.id}/records/${sampleId}`,
      viewer,
      { revision: draft.revision, name: "尝试确认" },
    );
    assert.equal(update.statusCode, 409);
    assert.equal(business.get(flowId, true)!.revision, confirmedRevision);
    const report = accounts.getReport(board.id)!,
      bad = structuredClone(report.doc);
    bad.pages.find((p) => p.id === "colors")!.visuals[0]!.cardTemplate!.height =
      0;
    assert.equal(
      (await req("PUT", `/api/reports/${board.id}`, admin, { doc: bad }))
        .statusCode,
      400,
    );
  });

  it("发布的纺织看板在草稿切换数据源后仍按发布模型应用字段限制", async () => {
    const original = accounts.getReport(board.id)!;
    const p = structuredClone(policy);
    p.grants[0]!.actions = ["view", "maintain", "export"];
    p.grants[0]!.deniedFields = [{ table: "samples", column: "lab_a" }];
    await updatePolicy(p);
    const legacySnapshot = structuredClone(original);
    delete legacySnapshot.published!.datasourceId;
    accounts.saveReport(legacySnapshot);
    accounts.saveDataSource({
      id: "synthetic_alternate", name: "隔离测试连接", kind: "sqlite",
      mode: "fields", secretEnc: null, createdAt: original.updatedAt, updatedAt: original.updatedAt,
    });
    try {
      const changed = await req("PUT", `/api/reports/${board.id}/datasource`, admin, {
        datasourceId: "synthetic_alternate",
      });
      assert.equal(changed.statusCode, 200, changed.body);
      const draft = accounts.getReport(board.id)!;
      assert.equal(draft.published!.datasourceId, "builtin_textile");
      draft.model = { tables: [], relationships: [], measures: [] };
      accounts.saveReport(draft);

      const published = await req("GET", `/api/reports/${board.id}/published`, viewer);
      assert.equal(published.statusCode, 200, published.body);
      for (const table of ["samples", "measurements"]) {
        const columns = published.json().model.tables.find((t: any) => t.id === table).columns;
        assert.ok(!columns.some((c: any) => ["lab_a", "lch_c", "lch_h", "color"].includes(c.name)));
      }
      for (const exportRows of [false, true]) {
        const result = await req("POST", "/api/query", viewer, {
          reportId: board.id, mode: "published", pageId: "colors", visualId: "sample_cards", exportRows,
        });
        assert.equal(result.statusCode, 200, result.body);
        assert.ok(result.json().main.rows.length > 0);
        assert.ok(!result.json().main.fields.some((f: any) =>
          ["lab_a", "lch_c", "lch_h", "color"].includes(f.field?.column)));
      }
      const record = await req("GET", `/api/reports/${board.id}/records/${sampleId}`, viewer);
      assert.equal(record.statusCode, 200, record.body);
      assert.equal(record.json().fields.lab_a, undefined);
    } finally {
      accounts.saveReport(original);
    }
  });

  it("非纺织发布快照不因纺织草稿获得内置业务记录权限", async () => {
    const original = accounts.getReport(board.id)!;
    try {
      const external = structuredClone(original);
      external.published!.datasourceId = "synthetic_alternate";
      accounts.saveReport(external);
      const viewerAccount = accounts.getUser(userId)!;
      assert.ok(access.effective(viewerAccount, external, "draft").deniedFields
        .some((f) => f.column === "color"));
      assert.ok(!access.effective(viewerAccount, external, "published").deniedFields
        .some((f) => f.column === "color"));
      const record = await req("GET", `/api/reports/${board.id}/records/${sampleId}`, viewer);
      assert.equal(record.statusCode, 403, record.body);
    } finally {
      accounts.saveReport(original);
    }
  });

});
