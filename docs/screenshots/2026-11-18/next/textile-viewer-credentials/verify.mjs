import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { createRequire } from "node:module";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { setTimeout as delay } from "node:timers/promises";

const evidence = import.meta.dirname;
const repo = resolve(evidence, "../../../../..");
const require = createRequire(join(repo, "package.json"));
const { chromium, request } = require("playwright");
const { expect } = require("@playwright/test");
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("CC_")));
const privateValues = new Set();
const captures = [];
const backendOnly = process.argv.includes("--backend-only");
const names = ["review_admin", "review_viewer"];
const roles = ["editor", "viewer"];
const expectedMenus = [["r_viewer_review_orders", 3], ["r_viewer_review_colors", 3], ["r_viewer_review_dashboard", 4]];
assert.ok(existsSync(join(repo, "web/dist/index.html")), "Build the checkout first");
mkdirSync(join(repo, ".tmp"), { recursive: true });
const root = mkdtempSync(join(repo, ".tmp/textile-browser-"));
let browser;

function seed(dashboard) {
  const folder = join(root, ".tmp", dashboard ? "textile-dashboard" : "viewer-review");
  const child = spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "scripts/seed-viewer-review.ts", ...(dashboard ? ["--dashboard"] : [])],
    { cwd: root, env, encoding: "utf8", timeout: 60_000 });
  assert.equal(child.status, 0, "Seed and its backend assertions must pass");
  const credentials = JSON.parse(readFileSync(join(folder, "fixture-credentials.json"), "utf8"));
  for (const value of Object.values(credentials)) {
    assert.ok(!privateValues.has(value), "Each fixture account and run needs a fresh password");
    privateValues.add(value);
    assert.ok(!(child.stdout + child.stderr).includes(value), "Credential in seeder output");
  }
  return { folder, credentials };
}

async function withServer(folder, check) {
  const reservation = createServer().listen(0, "127.0.0.1");
  await once(reservation, "listening");
  const port = reservation.address().port;
  await new Promise((resolve, reject) => reservation.close(error => error ? reject(error) : resolve()));
  const server = spawn(process.execPath, ["--disable-warning=ExperimentalWarning", "--env-file=" + join(folder, ".env"), "server/src/index.ts"], {
    cwd: repo, env: { ...env, CC_PORT: String(port), CC_LOG_LEVEL: "silent" }, stdio: ["ignore", "pipe", "pipe"],
  });
  const done = once(server, "exit");
  let output = "";
  server.stdout.on("data", data => { output += data; });
  server.stderr.on("data", () => {});
  const base = "http://127.0.0.1:" + port;
  try {
    for (let n = 0; n < 150 && !output.includes("localhost:" + port); n++) {
      assert.equal(server.exitCode, null, "Owned backend exited before startup");
      await delay(100);
    }
    assert.ok(output.includes("localhost:" + port), "The owned backend must report its own port");
    assert.equal((await (await fetch(base + "/api/health/ready")).json()).status, "ready");
    await check(base);
  } finally {
    if (server.exitCode === null) server.kill("SIGTERM");
    const kill = setTimeout(() => server.kill("SIGKILL"), 5000);
    try { await done; } finally { clearTimeout(kill); }
  }
}

async function verifyLogin(client, username, password, role) {
  const login = await client.post("/api/auth/login", { data: { username, password } });
  assert.equal(login.status(), 200);
  const user = await login.json();
  assert.equal(user.username, username);
  assert.equal(user.role, role);
  const publications = await client.get("/api/publications");
  assert.equal(publications.status(), 200);
  const index = await publications.json();
  assert.equal(index.canWork, role === "editor");
  assert.deepEqual(index.menus.map(m => [m.reportId, m.pages.length]), expectedMenus);
}

async function capture(page, name) {
  await page.evaluate(() => document.fonts.ready);
  await page.screenshot({ path: join(root, name), type: "jpeg", quality: 87, animations: "disabled" });
  captures.push(name);
}

try {
  mkdirSync(join(root, "scripts"));
  copyFileSync(join(repo, "scripts/seed-viewer-review.ts"), join(root, "scripts/seed-viewer-review.ts"));
  for (const dir of ["server/src", "shared"]) cpSync(join(repo, dir), join(root, dir), { recursive: true });
  for (const dashboard of [false, true]) {
    const first = seed(dashboard);
    await withServer(first.folder, async base => {
      const clients = await Promise.all(names.map(() => request.newContext({baseURL: base})));
      let credentials = first.credentials;
      try {
        for (const [i, name] of names.entries()) await verifyLogin(clients[i], name, credentials[name], roles[i]);
        credentials = seed(dashboard).credentials;
        for (const [i, name] of names.entries()) {
          assert.equal((await clients[i].get("/api/publications")).status(), 401, "Rotated session still valid");
          assert.equal((await clients[i].post("/api/auth/login", {data: { username:name, password:first.credentials[name] }})).status(), 401);
          await verifyLogin(clients[i], name, credentials[name], roles[i]);
        }
        const reportId = dashboard ? "r_viewer_review_dashboard" : "r_viewer_review_orders";
        const pageId = dashboard ? "overview" : "orders";
        const visualId = dashboard ? "order_overview" : "order_table";
        const field = { table: dashboard ? "samples" : "orders", column: "order_no" };
        for (const filtered of [false, true]) {
          const extra = filtered ? [{ id: "order", field, op: "in", values: ["REVIEW-FICTION-001"] }] : [];
          const payload = { reportId, pageId, visualId, mode: "published", extra };
          const data = await clients[1].post("/api/query", { data: payload });
          assert.equal(data.status(), 200);
          const rows = (await data.json()).main.rows;
          assert.equal(rows.length, dashboard ? (filtered ? 1 : 8) : (filtered ? 2 : 16));
          if (dashboard) {
            const count = await clients[1].post("/api/query", { data: { ...payload, visualId: "orders_count" } });
            assert.equal(count.status(), 200);
            assert.equal((await count.json()).main.rows[0][0], filtered ? 1 : 8);
          }
        }
        console.log((dashboard ? "dashboard" : "viewer") + ": both roles signed in, old passwords and cookies rejected, 3/3/4 published pages and actual filtered queries passed over HTTP");
      } finally {
        await Promise.all(clients.map(client => client.dispose()));
      }
      if (backendOnly) return;
      browser ??= await chromium.launch({ executablePath: process.env.CC_BROWSER_CHROMIUM || "/usr/bin/chromium", headless: true });
      const ctx = await browser.newContext({ viewport:{ width:1440, height:1000 }, deviceScaleFactor:1, locale:"zh-CN" });
      const page = await ctx.newPage();
      const errors = [], failed = [];
      page.on("pageerror", error => errors.push(error.name));
      page.on("response", r => { if (r.url().startsWith(base + "/api/") && r.status() >= 400) failed.push(r.status()); });
      try {
        await page.goto(base + "/");
        await page.getByLabel("用户名", {exact:true}).fill("review_viewer");
        await page.getByLabel("密码", {exact:true}).fill(credentials.review_viewer);
        await page.getByRole("button", {name:"登录",exact:true}).click();
        const nav = page.getByRole("navigation", { name:"已发布看板", exact:true });
        await expect(nav.getByRole("link")).toHaveCount(3);
        const account = await (await page.request.get(base + "/api/auth/state")).json();
        assert.equal(account.user.username, "review_viewer");
        assert.equal(account.user.role, "viewer");
        if (dashboard) {
          await nav.getByRole("link", {name:"纺织订单与色彩品质 · 演示"}).click();
          const kpi = page.locator('[data-visual="orders_count"] .flow-main');
          const rows = page.locator('[data-visual="order_overview"] tbody tr');
          await expect(kpi).toHaveText("8");
          await expect(rows).toHaveCount(8);
          await expect(page.locator('[data-visual="quality_distribution"] canvas').first()).toBeVisible();
          await page.waitForLoadState("networkidle");
          await capture(page, "textile-dashboard-1440.jpg");
          await page.locator('[data-visual="order_filter"] .slicer-dropdown').click();
          await page.locator(".slicer-pop").getByText("REVIEW-FICTION-001", {exact:true}).click();
          await page.keyboard.press("Escape");
          await expect(kpi).toHaveText("1");
          await expect(rows).toHaveCount(1);
          await expect(rows.first()).toContainText("REVIEW-FICTION-001");
          await page.waitForLoadState("networkidle");
          await capture(page, "textile-dashboard-filtered-1440.jpg");
          console.log("Chromium: dashboard order count 8 -> 1, table 8 -> 1");
        } else {
          await nav.getByRole("link", {name:"虚构订单 · 查看端验收"}).click();
          const rows = page.locator('[data-visual="order_table"] tbody tr');
          await expect(rows).toHaveCount(16);
          await page.locator('[data-visual="orders_order_filter"]').getByRole("button", {name:"REVIEW-FICTION-001",exact:true}).click();
          await expect(rows).toHaveCount(2);
          for (const row of await rows.all()) await expect(row).toContainText("REVIEW-FICTION-001");
          await page.waitForLoadState("networkidle");
          await capture(page, "viewer-orders-filtered-1440.jpg");
          console.log("Chromium: legacy published order rows 16 -> 2");
        }
        assert.deepEqual(errors, [], "Browser page errors");
        assert.deepEqual(failed, [], "Published viewer API failures");
      } finally {
        await ctx.close();
      }
    });
  }
  if (backendOnly) {
    console.log("PASS real backend with both modes and roles");
  } else {
    mkdirSync(evidence, { recursive: true });
    for (const name of captures) copyFileSync(join(root, name), join(evidence, name));
    console.log("PASS Chromium " + browser.version() + " at 1440x1000; screenshots: " + evidence);
  }
} catch (error) {
  let message = String(error?.stack ?? error);
  for (const value of privateValues) message = message.replaceAll(value, "[redacted]");
  console.error(message);
  process.exitCode = 1;
} finally {
  await browser?.close();
  rmSync(root, { recursive: true, force: true });
}
