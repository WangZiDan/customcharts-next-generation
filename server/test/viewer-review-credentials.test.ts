import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, cpSync, existsSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { join, resolve } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { test } from "node:test";
import { verifyPassword } from "../src/crypto.ts";

test("textile review rotates private per-account passwords and revokes prior sessions on reseed", (t) => {
  // Exercise the real CLI at its usual relative paths without touching either manual preview.
  const repo = resolve(import.meta.dirname, "../..");
  const scratch = join(repo, ".tmp");
  mkdirSync(scratch, { recursive: true });
  const root = mkdtempSync(join(scratch, "viewer-credentials-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  mkdirSync(join(root, "scripts"));
  copyFileSync(join(repo, "scripts/seed-viewer-review.ts"), join(root, "scripts/seed-viewer-review.ts"));
  for (const dir of ["server/src", "shared"]) {
    cpSync(join(repo, dir), join(root, dir), { recursive: true });
  }
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith("CC_")));
  const foreign = join(root, "unused-data");
  function seed(dashboard: boolean) {
    return spawnSync(process.execPath, ["--disable-warning=ExperimentalWarning", "scripts/seed-viewer-review.ts", ...(dashboard ? ["--dashboard"] : [])], {
      cwd: root, env: { ...env, CC_DATA_DIR: foreign }, encoding: "utf8", timeout: 60_000,
    });
  }

  const seen = new Set<string>();
  for (const dashboard of [false, true]) {
    const fixture = join(root, ".tmp", dashboard ? "textile-dashboard" : "viewer-review");
    const file = join(fixture, "fixture-credentials.json");
    const staging = join(fixture, ".seed-viewer-credentials");
    let priorSessions: string[] = [];
    let priorPasswords: Record<string, string> = {};
    let priorIds: string[] = [];
    for (let run = 0; run < 2; run++) {
      if (run) {
        const previousFile = readFileSync(file);
        mkdirSync(staging, { mode: 0o700 });
        const busy = seed(dashboard);
        assert.notEqual(busy.status, 0, "An in-progress rotation must be left alone");
        assert.ok(busy.stderr.includes("EEXIST"));
        assert.ok(lstatSync(staging).isDirectory());
        assert.ok(readFileSync(file).equals(previousFile), "Keep the previous private file intact");
        rmSync(staging, { recursive: true });
        // Legacy previews already have account hashes and sessions but no retrieval file.
        if (!dashboard) rmSync(file);
      }
      const result = seed(dashboard);
      assert.equal(result.status, 0, "Real seed login, publication and query checks must pass");
      assert.ok(result.stdout.includes(file), "Print the manual retrieval path");
      assert.ok(lstatSync(file).isFile());
      assert.ok(!existsSync(staging), "Release the rotation directory after a successful seed");
      if (process.platform !== "win32") assert.equal(lstatSync(file).mode & 0o777, 0o600);
      const passwords: Record<string, string> = JSON.parse(readFileSync(file, "utf8"));
      assert.deepEqual(Object.keys(passwords).sort(), ["review_admin", "review_viewer"]);
      const dbPath = join(fixture, "data/app.db");
      const db = new DatabaseSync(dbPath, { readOnly: true });
      try {
        const users = db.prepare("SELECT id, username, role, password_hash FROM users ORDER BY username").all();
        assert.deepEqual(users.map(u => [u.username, u.role]), [["review_admin", "editor"], ["review_viewer", "viewer"]]);
        const ids = users.map(u => String(u.id));
        if (run) assert.deepEqual(ids, priorIds, "Retain the accounts used by the existing grants");
        priorIds = ids;
        for (const user of users) {
          const username = String(user.username), password = passwords[username]!;
          assert.ok(/^[A-Za-z0-9_-]{43}$/.test(password), "Expected a 32-byte base64url credential");
          assert.ok(!seen.has(password), "Every run, account and mode needs its own password");
          seen.add(password);
          assert.ok(verifyPassword(password, String(user.password_hash)), "File matches the saved password hash");
          if (run) assert.ok(!verifyPassword(priorPasswords[username]!, String(user.password_hash)), "Old password expired");
        }
        const serviceEnv = readFileSync(join(fixture, ".env"));
        const database = readFileSync(dbPath);
        for (const password of seen) {
          assert.ok(!(result.stdout + result.stderr).includes(password), "No password in CLI output");
          assert.ok(!serviceEnv.includes(password) && !database.includes(password), "No password in service environment or database");
        }
        const sessions = db.prepare("SELECT token_hash FROM sessions").all().map(s => String(s.token_hash));
        assert.equal(sessions.length, 2, "One real login per seeded account");
        assert.ok(priorSessions.every(hash => !sessions.includes(hash)), "Previous login sessions expired");
        priorSessions = sessions;
        priorPasswords = passwords;
      } finally {
        db.close();
      }
    }

    // A directory in place of the credential file must fail before account rotation.
    rmSync(file);
    mkdirSync(file);
    const rejected = seed(dashboard);
    assert.notEqual(rejected.status, 0);
    assert.ok(rejected.stderr.includes("Fixture credentials must be a regular file"));
    const db = new DatabaseSync(join(fixture, "data/app.db"), { readOnly: true });
    try {
      for (const row of db.prepare("SELECT username, password_hash FROM users").all()) {
        assert.ok(verifyPassword(priorPasswords[String(row.username)]!, String(row.password_hash)));
      }
    } finally {
      db.close();
    }
  }
  assert.ok(!existsSync(foreign), "Ignore an inherited CC_DATA_DIR");
});
