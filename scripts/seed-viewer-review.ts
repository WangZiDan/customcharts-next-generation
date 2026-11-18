// Run from any directory: node --disable-warning=ExperimentalWarning scripts/seed-viewer-review.ts
// Only this script's marked, isolated fixture directory is writable. No server is started.
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { existsSync, lstatSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import type { Visual } from "../shared/types.ts";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const dashboardPreview = process.argv.includes("--dashboard");
const port = dashboardPreview ? 8798 : 8797;
const fixture = join(root, ".tmp", dashboardPreview ? "textile-dashboard" : "viewer-review");
const dataDir = join(fixture, "data");
const marker = join(fixture, ".seed-viewer-review");
const signature = "customcharts fictional viewer-review fixtures v1\n";
// Reject links/junctions and foreign directories rather than following them into real data.
for (const path of [join(root, ".tmp"), fixture, dataDir]) {
  if (existsSync(path) && (lstatSync(path).isSymbolicLink() || !lstatSync(path).isDirectory()))
    throw new Error(`Unsafe fixture directory: ${path}`);
}
if (existsSync(marker)) {
  assert.ok(!lstatSync(marker).isSymbolicLink(), "Fixture marker must not be a link");
  assert.equal(readFileSync(marker, "utf8"), signature, "Unknown fixture owner");
} else {
  assert.ok(!existsSync(fixture) || readdirSync(fixture).length === 0,
    `Refusing to use an unmarked, nonempty directory: ${fixture}`);
  mkdirSync(fixture, { recursive: true, mode: 0o700 });
  writeFileSync(marker, signature, { flag: "wx" });
}
mkdirSync(dataDir, { recursive: true });
const envFile = join(fixture, ".env");
assert.ok(!existsSync(envFile) || !lstatSync(envFile).isSymbolicLink(), "Fixture env must not be a link");
writeFileSync(envFile, `CC_DATA_DIR="${dataDir.replaceAll("\\", "/")}"\nCC_PORT=${port}\nCC_HOST=127.0.0.1\n`);
for (const name of readdirSync(dataDir)) {
  assert.ok(!lstatSync(join(dataDir, name)).isSymbolicLink(), `Linked fixture file: ${name}`);
}
// Set before dynamic imports: config.ts creates its data directory on import.
// An inherited CC_DATA_DIR can never redirect this script to production data.
process.env.CC_DATA_DIR = dataDir;
process.env.CC_PORT = String(port);
process.env.CC_HOST = "127.0.0.1";
const { config } = await import("../server/src/config.ts");
assert.equal(config.dataDir, dataDir);
const { SqliteStore } = await import("../server/src/store.ts");
const { TextileStore } = await import("../server/src/textile/store.ts");
const { AccessStore } = await import("../server/src/access.ts");
const { hashPassword } = await import("../server/src/crypto.ts");
const { createOrderDemo } = await import("../server/src/textile/order-demo.ts");
const { datasetModel, textileTemplateDoc, TEXTILE_SOURCE } = await import("../server/src/textile/dataset.ts");
const { textileDashboardDoc } = await import("../server/src/textile/dashboard-template.ts");
const { publishedHref } = await import("../shared/publications.ts");
const accounts = new SqliteStore(join(dataDir, "app.db"));
const business = new TextileStore(join(dataDir, "textile.db"));
const access = new AccessStore(join(dataDir, "access.db"));
const credentials = ([
  { username: "review_admin", displayName: "隔离测试管理员", role: "editor" },
  { username: "review_viewer", displayName: "隔离测试查看者", role: "viewer" },
] as const).map(user => ({ ...user, password: randomBytes(32).toString("base64url") }));
const credentialName = "fixture-credentials.json";
const credentialFile = join(fixture, credentialName);
const staging = join(fixture, ".seed-viewer-credentials");
const reports = [
  { id: "r_viewer_review_orders", name: "虚构订单 · 查看端验收", startPageId: "orders" },
  { id: "r_viewer_review_colors", name: "虚构色样 · 长看板验收", startPageId: "colors" },
];
let ownsStaging = false;
try {
  const existing = lstatSync(credentialFile, { throwIfNoEntry: false });
  assert.ok(!existing || existing.isFile(), "Fixture credentials must be a regular file");
  // Keep this rotation exclusive through the real login and publication checks below.
  mkdirSync(staging, { mode: 0o700 });
  ownsStaging = true;
  const pending = join(staging, credentialName);
  const passwords = Object.fromEntries(credentials.map(({ username, password }) => [username, password]));
  writeFileSync(pending, JSON.stringify(passwords, null, 2) + "\n", { flag: "wx", mode: 0o600 });
  const users = credentials.map(({ password, ...user }) => {
    const old = accounts.getUserByName(user.username);
    const passwordHash = hashPassword(password);
    if (!old) return accounts.createUser({ ...user, passwordHash });
    accounts.updateUser(old.id, { displayName: user.displayName, role: user.role, disabled: false, passwordHash });
    accounts.deleteUserSessions(old.id);
    return accounts.getUser(old.id)!;
  });
  renameSync(pending, credentialFile);
  const admin = users[0]!, viewer = users[1]!;
  for (let i = 1; i <= 8; i++) {
    const orderNo = `REVIEW-FICTION-${String(i).padStart(3, "0")}`;
    if (business.orders.all().some((order) => order.orderNo === orderNo)) continue;
    const order = createOrderDemo(business);
    order.orderNo = orderNo;
    order.customer = `虚构客户 ${i % 2 ? "甲" : "乙"}`;
    order.dueDate = `2026-11-${String(16 + i).padStart(2, "0")}`;
    business.orders.save(order);
  }
  for (const [index, definition] of reports.entries()) {
    const doc = textileTemplateDoc();
    for (const page of doc.pages) {
      // Existing table/colorCards plus the existing slicer component; no new chart implementation.
      const table = page.id === "orders" ? "orders" : page.id === "colors" ? "samples" : "measurements";
      const slicer: Visual = {
        id: `${page.id}_order_filter`, type: "slicer", x: 24, y: 16, w: 1232, h: 140, z: 2,
        wells: { axis: [{ id: `${table}_order_no`, kind: "column", field: { table, column: "order_no" }, agg: "none" }] },
        filters: [],
        format: { title: { show: true, text: "按虚构订单筛选" }, slicer: { style: page.id === "colors" ? "dropdown" : "list", orientation: "horizontal", search: true, selectAll: true } },
      };
      for (const visual of page.visuals) visual.y += 160;
      page.height += 160;
      if (page.id !== "orders") {
        page.height = 3200;
        page.visuals[0]!.h = page.height - page.visuals[0]!.y - 24;
      }
      page.visuals.push(slicer);
    }
    const at = new Date().toISOString();
    const model = datasetModel();
    const menu = { name: definition.name, startPageId: definition.startPageId, order: index + 1 };
    const rev = (accounts.getReport(definition.id)?.rev ?? 0) + 1;
    accounts.saveReport({
      id: definition.id, name: definition.name, datasourceId: TEXTILE_SOURCE.id,
      model, doc, rev, updatedAt: at, createdBy: admin.id, navigation: menu,
      published: { name: definition.name, model: structuredClone(model), doc: structuredClone(doc), menu },
      publishedRev: rev, publishedAt: at, visibility: "users", viewerIds: [viewer.id], allowExport: true,
    });
    access.savePolicy({
      reportId: definition.id, revision: access.policy(definition.id)?.revision ?? 0, enabled: true,
      grants: [{ id: "review_view", subject: "user", subjectId: viewer.id, actions: ["view", "export"],
        pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [] }],
    });
  }

  const dashboardId = "r_viewer_review_dashboard";
  const dashboardDoc = textileDashboardDoc(), dashboardModel = datasetModel();
  const dashboardAt = new Date().toISOString();
  const dashboardMenu = { name: "纺织订单与色彩品质 · 演示", startPageId: "overview", order: 3 };
  const dashboardRev = (accounts.getReport(dashboardId)?.rev ?? 0) + 1;
  accounts.saveReport({
    id: dashboardId, name: dashboardMenu.name, datasourceId: TEXTILE_SOURCE.id,
    model: dashboardModel, doc: dashboardDoc, rev: dashboardRev, updatedAt: dashboardAt,
    createdBy: admin.id, navigation: dashboardMenu,
    published: { name: dashboardMenu.name, model: structuredClone(dashboardModel), doc: structuredClone(dashboardDoc), menu: dashboardMenu },
    publishedRev: dashboardRev, publishedAt: dashboardAt, visibility: "users", viewerIds: [viewer.id], allowExport: true,
  });
  access.savePolicy({
    reportId: dashboardId, revision: access.policy(dashboardId)?.revision ?? 0, enabled: true,
    grants: [{ id: "dashboard_review", subject: "user", subjectId: viewer.id, actions: ["view", "export"],
      pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [] }],
  });

  // Exercise real login/publication/query handlers in-process, without app.listen or any TCP port.
  const { default: Fastify } = await import("fastify");
  const { default: cookie } = await import("@fastify/cookie");
  const { registerRoutes, HttpError } = await import("../server/src/routes.ts");
  const app = Fastify();
  await app.register(cookie);
  app.setErrorHandler((error, _req, reply) => {
    reply.status(error instanceof HttpError ? error.status : 500).send({ error: error instanceof Error ? error.message : String(error) });
  });
  registerRoutes(app, { store: accounts, textileStore: business, accessStore: access });
  try {
    for (const { username, password } of credentials) {
      const login = await app.inject({ method: "POST", url: "/api/auth/login", payload: { username, password } });
      assert.equal(login.statusCode, 200, `Login failed for ${username}`);
      const session = login.cookies.find((c) => c.name === "cc_session");
      assert.ok(session, "Login must issue a session cookie");
      const cookies = { cc_session: session.value };
      const menus = await app.inject({ method: "GET", url: "/api/publications", cookies });
      assert.equal(menus.statusCode, 200, menus.body);
      assert.equal(menus.json().menus.length, 3);
      const dashboard = await app.inject({ method: "GET", url: `/api/reports/${dashboardId}/published`, cookies });
      assert.equal(dashboard.statusCode, 200, dashboard.body);
      assert.equal(dashboard.json().doc.pages.length, 4);
      for (const visual of dashboardDoc.pages[0]!.visuals.filter((v) => Object.values(v.wells).some((items) => items.length))) {
        const payload = { reportId: dashboardId, mode: "published", pageId: "overview", visualId: visual.id };
        const queried = await app.inject({ method: "POST", url: "/api/query", cookies, payload });
        assert.equal(queried.statusCode, 200, `${visual.id}: ${queried.body}`);
        if (visual.id === "orders_count") {
          assert.equal(queried.json().main.rows[0][0], 8);
          const filtered = await app.inject({ method: "POST", url: "/api/query", cookies, payload: {
            ...payload, extra: [{ id: "order_filter", field: { table: "samples", column: "order_no" }, op: "in", values: ["REVIEW-FICTION-001"] }],
          } });
          assert.equal(filtered.statusCode, 200, filtered.body);
          assert.equal(filtered.json().main.rows[0][0], 1);
        }
      }
      assert.equal(menus.json().canWork, username === "review_admin");
      for (const report of reports) {
        const published = await app.inject({ method: "GET", url: `/api/reports/${report.id}/published`, cookies });
        assert.equal(published.statusCode, 200, published.body);
        assert.equal(published.json().doc.pages.length, 3);
        if (username !== "review_viewer") continue;
        for (const page of accounts.getReport(report.id)!.doc.pages) {
          for (const visual of page.visuals) {
            const payload = { reportId: report.id, mode: "published", pageId: page.id, visualId: visual.id };
            const result = await app.inject({ method: "POST", url: "/api/query", cookies, payload });
            assert.equal(result.statusCode, 200, result.body);
            assert.ok(result.json().main.rows.length > 0, `${page.id}/${visual.id} returned no rows`);
            if (visual.type === "slicer") continue;
            const table = page.id === "orders" ? "orders" : page.id === "colors" ? "samples" : "measurements";
            const filtered = await app.inject({ method: "POST", url: "/api/query", cookies, payload: {
              ...payload, extra: [{ id: "review_filter", field: { table, column: "order_no" }, op: "in", values: ["REVIEW-FICTION-001"] }],
            } });
            assert.equal(filtered.statusCode, 200, filtered.body);
            assert.ok(filtered.json().main.rows.length > 0, "Filtered result must retain matching rows");
            assert.ok(filtered.json().main.rows.length < result.json().main.rows.length, "Filter must reduce rows");
          }
        }
      }
    }
  } finally {
    await app.close();
  }
  console.log(`Verified isolated data: ${dataDir}`);
  console.log(`Fictional orders: ${business.orders.all().length}; flows: ${business.all().length}; menus: 3; legacy pages: 3 each; dashboard pages: 4`);
  console.log(`Private fixture credentials: ${credentialFile} (do not log or archive)`);
  console.log(`Backend environment: CC_DATA_DIR=${dataDir} CC_PORT=${port} CC_HOST=127.0.0.1`);
  for (const report of reports) console.log(`http://127.0.0.1:${port}${publishedHref(report.id, report.startPageId)}`);
  console.log(`http://127.0.0.1:${port}${publishedHref(dashboardId, "overview")}`);
  console.log("No server started. Serve an up-to-date web/dist build with the above backend environment.");
} finally {
  if (ownsStaging) rmSync(staging, { recursive: true, force: true });
  access.close();
  business.close();
  accounts.close();
}
