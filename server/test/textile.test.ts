import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";
import { DatabaseSync } from "node:sqlite";
import { mkdtempSync, rmSync, existsSync, rmdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { textileDemo } from "../../shared/textile-demo.ts";
import {
  comparable,
  emptyMeasurement,
  lch,
  parseSpectralTable,
  textileId,
} from "../../shared/textile.ts";
import { deltaE00 } from "../../shared/textile-color.ts";
import { buildQtx } from "../../shared/textile-qtx.ts";
import { TextileStore } from "../src/textile/store.ts";
import { readFlow } from "../src/textile/model.ts";
import { newToken, sha256 } from "../src/crypto.ts";
import { SqliteStore } from "../src/store.ts";
import { HttpError, registerRoutes } from "../src/routes.ts";

describe("纺织：测量和光谱", () => {
  it("空值与真实零分开，C/h不覆盖原值，零彩度不制造色相", () => {
    const m = emptyMeasurement();
    assert.equal(m.lab.l, null);
    assert.equal(m.device.model, null);
    assert.deepEqual(lch({ l: 0, a: 0, b: 0, c: null, h: null }), {
      l: 0,
      a: 0,
      b: 0,
      c: 0,
      h: null,
    });
    assert.equal(lch({ l: 50, a: 3, b: 4, c: 8, h: null }).c, 8);
  });
  it("表格按明确单位读取、保留大于100%的反射率，拒绝重复波长与畸形行", () => {
    assert.deepEqual(
      parseSpectralTable("wavelength,reflectance\n400,0\n410,1.05", "fraction"),
      [
        { wavelength: 400, reflectance: 0 },
        { wavelength: 410, reflectance: 105 },
      ],
    );
    assert.throws(() => parseSpectralTable("400,3\n400,4"), /重复/);
    assert.throws(() => parseSpectralTable("400,,3"), /两列/);
  });
  it("未知条件不视为相同，明确不同的设备条件不能直接比较", () => {
    const a = emptyMeasurement();
    const b = emptyMeasurement();
    assert.equal(comparable(a, b), false);
    a.conditions = {
      ...a.conditions,
      illuminant: "D65",
      observer: "10°",
      geometry: "d/8",
      specular: "SCI",
      uv: "UV包含",
    };
    b.conditions = { ...a.conditions };
    assert.equal(comparable(a, b), true);
    b.conditions.specular = "SCE";
    assert.equal(comparable(a, b), false);
  });
  it("独立CIEDE2000实现通过原作者的色相边界、零彩度和典型测试对", () => {
    // Sharma/Wu/Dalal 原始测试数据：https://hajim.rochester.edu/ece/sites/gsharma/ciede2000/dataNprograms/ciede2000testdata.txt
    const pairs = [
      [50, 2.6772, -79.7751, 50, 0, -82.7485, 2.0425],
      [50, 3.1571, -77.2803, 50, 0, -82.7485, 2.8615],
      [50, 2.8361, -74.02, 50, 0, -82.7485, 3.4412],
      [50, -1.3802, -84.2814, 50, 0, -82.7485, 1],
      [50, 0, 0, 50, -1, 2, 2.3669],
      [50, 2.49, -0.001, 50, -2.49, 0.0011, 7.2195],
      [50, 2.49, -0.001, 50, -2.49, 0.0009, 7.1792],
      [50, -0.001, 2.49, 50, 0.0011, -2.49, 4.7461],
      [50, 2.5, 0, 50, 0, -2.5, 4.3065],
    ];
    for (const [l, a, b, ll, aa, bb, want] of pairs) {
      const x = { l: l!, a: a!, b: b!, c: null, h: null };
      const y = { l: ll!, a: aa!, b: bb!, c: null, h: null };
      assert.ok(
        Math.abs(deltaE00(x, y)! - want!) < 0.00006,
        `${deltaE00(x, y)} != ${want}`,
      );
      assert.ok(Math.abs(deltaE00(y, x)! - want!) < 0.00006);
    }
  });
  it("来源回路和悬空的测量版本在保存前拒绝", () => {
    const f = textileDemo("test_flow");
    f.samples[0]!.parentId = f.samples[1]!.id;
    assert.throws(() => readFlow(f));
    const next = textileDemo("next_flow");
    next.samples[0]!.activeMeasurementId = "missing";
    assert.throws(() => readFlow(next), /不存在/);
  });
});

describe("纺织：QTX", () => {
  it("标准和批次的点数、波长、数值完整一致；文件为ASCII且不伪造未知条件", () => {
    const f = textileDemo("test_qtx");
    const m = f.standards[0]!;
    m.device = { brand: null, model: null, serial: null };
    m.conditions = { ...emptyMeasurement().conditions };
    const content = buildQtx({ name: "目标色", measurement: m }, [
      { name: "中文样本", measurement: f.samples[0]!.measurements[0]! },
    ]);
    assert.match(content, /\[STANDARD_DATA 0\]/);
    assert.match(content, /\[BATCH_DATA 0\]/);
    assert.match(content, /STD_REFLPOINTS=31,/);
    assert.match(content, /STD_REFLLOW=400,/);
    assert.match(content, /STD_REFLINTERVAL=10,/);
    assert.equal(
      content
        .split("\r\n")
        .find((s) => s.startsWith("STD_R="))!
        .slice(6, -1)
        .split(",").length,
      31,
    );
    assert.ok(!/[^\x00-\x7f]/.test(content));
    assert.doesNotMatch(content, /STD_INST_TYPE|STD_VIEWING|CORD_ILLUM/);
    assert.equal(
      content.match(/STD_NAME=([^\r]+)/)![1],
      content.match(/\[BATCH_DATA 0\]\r\nSTD_NAME=([^\r]+)/)![1],
    );
  });
  it("缺失光谱、不等距波长拒绝导出，不插值、不从Lab造光谱", () => {
    assert.throws(
      () => buildQtx({ name: "none", measurement: emptyMeasurement() }),
      /真实波长/,
    );
    const m = emptyMeasurement();
    m.spectrum = [
      { wavelength: 400, reflectance: 0 },
      { wavelength: 410, reflectance: 1 },
      { wavelength: 425, reflectance: 2 },
    ];
    assert.throws(() => buildQtx({ name: "uneven", measurement: m }), /等间距/);
  });
  it("未知测量时间保持为空，QTX日期明确使用真实的记录创建时间", () => {
    const m = emptyMeasurement();
    m.recordedAt = "2026-01-01T00:00:00Z";
    m.spectrum = [
      { wavelength: 400, reflectance: 0 },
      { wavelength: 410, reflectance: 1 },
    ];
    assert.match(
      buildQtx({ name: "sample", measurement: m }),
      new RegExp(`STD_DATETIME=${Date.parse(m.recordedAt) / 1000},`),
    );
    assert.equal(m.measuredAt, null);
  });
});

describe("纺织：持久化", () => {
  it("逐波长点和设备条件真实落表，刷新读取、追加历史和发布快照互不覆盖", () => {
    const dir = mkdtempSync(join(tmpdir(), "customcharts-textile-"));
    const file = join(dir, "textile.db");
    const store = new TextileStore(file);
    try {
      const f = store.save(textileDemo("saved_flow"));
      const next = structuredClone(f);
      const m = emptyMeasurement("后测");
      m.lab.l = 0;
      m.spectrum = [
        { wavelength: 400, reflectance: 0 },
        { wavelength: 410, reflectance: 5 },
      ];
      m.rawSpectralData = {
        reflectance: [0, 0.5],
        wavelengthStart: null,
        wavelengthInterval: null,
        unit: null,
      };
      next.samples[0]!.measurements.push(m);
      next.samples[0]!.activeMeasurementId = m.id;
      store.publish(f.id, f.revision, true, "all", []);
      const saved = store.save(next);
      assert.equal(store.get(f.id)!.samples[0]!.measurements.length, 2);
      assert.equal(store.get(f.id, true)!.samples[0]!.measurements.length, 1);
      assert.throws(() => store.save(next), /已被更新/);
      const changed = structuredClone(saved);
      changed.samples[0]!.measurements[0]!.lab.l = 20;
      assert.throws(() => store.save(changed), /不能覆盖/);
      const inspect = new DatabaseSync(file, { readOnly: true });
      try {
        const row = inspect
          .prepare(
            "SELECT lab_l,device_model,measured_at FROM textile_measurements WHERE id=?",
          )
          .get(m.id) as any;
        assert.equal(row.lab_l, 0);
        assert.equal(row.device_model, null);
        assert.equal(row.measured_at, null);
        assert.equal(
          (
            inspect
              .prepare(
                "SELECT COUNT(*) AS n FROM textile_spectrum_points WHERE measurement_id=?",
              )
              .get(m.id) as any
          ).n,
          2,
        );
        assert.equal(
          (
            inspect
              .prepare(
                "SELECT wavelength_nm FROM textile_raw_spectrum_values WHERE measurement_id=? LIMIT 1",
              )
              .get(m.id) as any
          ).wavelength_nm,
          null,
        );
      } finally {
        inspect.close();
      }
    } finally {
      store.close();
      for (const suffix of ["", "-wal", "-shm"])
        if (existsSync(file + suffix)) rmSync(file + suffix);
      rmdirSync(dir);
    }
  });
});

describe("纺织：权限与导出接口", () => {
  const app = Fastify();
  const accounts = new SqliteStore(":memory:");
  const business = new TextileStore(":memory:");
  const editor = newToken();
  const viewer = newToken();
  let flowId = "";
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
        new Date(Date.now() + 60000).toISOString(),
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
    payload?: any,
  ) => app.inject({ method, url, cookies: { cc_session: token }, payload });
  it("未登录者和查看者不能创建，未发布的草稿对查看者不可见", async () => {
    assert.equal(
      (await app.inject({ method: "GET", url: "/api/textile/flows" }))
        .statusCode,
      401,
    );
    assert.equal(
      (await request("POST", "/api/textile/flows", viewer, { demo: true }))
        .statusCode,
      403,
    );
    const created = await request("POST", "/api/textile/flows", editor, {
      demo: true,
    });
    assert.equal(created.statusCode, 200, created.body);
    flowId = created.json().id;
    assert.equal(
      (await request("GET", `/api/textile/flows/${flowId}`, viewer)).statusCode,
      404,
    );
  });
  it("查看者即使指定draft仍只读取发布快照；无导出权限时服务端拒绝QTX", async () => {
    const flow = (
      await request("GET", `/api/textile/flows/${flowId}`, editor)
    ).json();
    assert.equal(
      (
        await request("POST", `/api/textile/flows/${flowId}/publish`, editor, {
          revision: flow.revision,
          allowExport: false,
          visibility: "all",
          viewerIds: [],
        })
      ).statusCode,
      200,
    );
    const changed = structuredClone(flow);
    changed.samples[0].name = "仅草稿修改";
    assert.equal(
      (await request("PUT", `/api/textile/flows/${flowId}`, editor, changed))
        .statusCode,
      200,
    );
    const visible = (
      await request("GET", `/api/textile/flows/${flowId}?mode=draft`, viewer)
    ).json();
    assert.notEqual(visible.samples[0].name, "仅草稿修改");
    assert.equal(
      (
        await request("POST", `/api/textile/flows/${flowId}/qtx`, viewer, {
          mode: "draft",
          sampleIds: [flow.samples[0].id],
        })
      ).statusCode,
      403,
    );
    const download = await request(
      "POST",
      `/api/textile/flows/${flowId}/qtx`,
      editor,
      { sampleIds: [flow.samples[0].id] },
    );
    assert.equal(download.statusCode, 200, download.body);
    assert.match(download.body, /BAT_REFLPOINTS=31/);
  });
  it("指定账号发布限制与客户端伪造样本标识不能绕过", async () => {
    const flow = (
      await request("GET", `/api/textile/flows/${flowId}`, editor)
    ).json();
    await request("POST", `/api/textile/flows/${flowId}/publish`, editor, {
      revision: flow.revision,
      allowExport: true,
      visibility: "users",
      viewerIds: [],
    });
    assert.equal(
      (await request("GET", `/api/textile/flows/${flowId}`, viewer)).statusCode,
      404,
    );
    assert.equal(
      (
        await request("POST", `/api/textile/flows/${flowId}/qtx`, editor, {
          sampleIds: ["not_a_sample"],
        })
      ).statusCode,
      400,
    );
    assert.equal(
      (await request("PUT", `/api/textile/flows/${flowId}`, viewer, flow))
        .statusCode,
      403,
    );
  });
});
