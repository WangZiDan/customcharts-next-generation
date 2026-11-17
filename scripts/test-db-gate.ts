// Dedicated disposable Docker instances only. Never reads application database env vars.
// Run: node scripts/test-db-gate.ts --docker
import { execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import assert from 'node:assert/strict';
import pg from 'pg';
import mysql from 'mysql2/promise';
import mssql from 'mssql';
import { openDriver, type Driver } from '../server/src/db/drivers.ts';
import { DIALECTS } from '../server/src/db/dialect.ts';
import { runSpec, clearQueryCache } from '../server/src/engine/run.ts';
import type { DbKind, ModelDoc } from '../shared/types.ts';

if (process.argv.length !== 3 || process.argv[2] !== '--docker') {
  console.error('Explicit opt-in required: node scripts/test-db-gate.ts --docker');
  process.exit(1);
}
const kinds: Exclude<DbKind, 'sqlite'>[] = ['postgres', 'mysql', 'mssql'];
const password = `Cc7!${randomBytes(24).toString('hex')}`;
const prefix = `cc-gate-${randomBytes(6).toString('hex')}`;
const owned: string[] = [];
const docker = (...args: string[]) => execFileSync('docker', args, { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const pause = () => new Promise((resolve) => setTimeout(resolve, 2000));
const images = { postgres: 'postgres:17', mysql: 'mysql:8.4', mssql: 'mcr.microsoft.com/mssql/server:2022-latest' };
const ports = { postgres: 5432, mysql: 3306, mssql: 1433 };
let passed = 0;
try {
  docker('info'); // Strict gate: Docker absence is an error, never a skipped green matrix.
  for (const kind of kinds) {
    const name = `${prefix}-${kind}`;
    const env = kind === 'postgres' ? ['POSTGRES_PASSWORD', 'POSTGRES_DB'] :
      kind === 'mysql' ? ['MYSQL_ROOT_PASSWORD', 'MYSQL_DATABASE'] : ['MSSQL_SA_PASSWORD', 'ACCEPT_EULA'];
    // Secrets inherited via env names, not command-line values or checked-in files.
    Object.assign(process.env, kind === 'postgres' ? { POSTGRES_PASSWORD: password, POSTGRES_DB: 'customcharts_test' } :
      kind === 'mysql' ? { MYSQL_ROOT_PASSWORD: password, MYSQL_DATABASE: 'customcharts_test' } :
      { MSSQL_SA_PASSWORD: password, ACCEPT_EULA: 'Y' });
    docker('run', '-d', '--name', name, '--label', 'customcharts.disposable-test=true',
      '-p', `127.0.0.1::${ports[kind]}`, ...env.flatMap((e) => ['-e', e]), images[kind]);
    owned.push(name);
    const port = Number(docker('port', name, `${ports[kind]}/tcp`).split(':').pop());
    assert.ok(Number.isInteger(port) && port > 0);
    let admin: { query(sql: string): Promise<unknown>; close(): Promise<unknown> } | undefined;
    for (let attempt = 0; attempt < 90 && !admin; attempt++) {
      try {
        if (kind === 'postgres') {
          const c = new pg.Client({ host: '127.0.0.1', port, user: 'postgres', password, database: 'customcharts_test', connectionTimeoutMillis: 2000 });
          try { await c.connect(); } catch (error) { await c.end().catch(() => {}); throw error; }
          admin = { query: (s) => c.query(s), close: () => c.end() };
        } else if (kind === 'mysql') {
          const c = await mysql.createConnection({ host: '127.0.0.1', port, user: 'root', password, database: 'customcharts_test', connectTimeout: 2000 });
          admin = { query: (s) => c.query(s), close: () => c.end() };
        } else {
          const c = new mssql.ConnectionPool({ server: '127.0.0.1', port, user: 'sa', password, connectionTimeout: 2000, options: { encrypt: true, trustServerCertificate: true } });
          try { await c.connect(); } catch (error) { await c.close().catch(() => {}); throw error; }
          await c.request().query("IF DB_ID('customcharts_test') IS NULL CREATE DATABASE customcharts_test");
          // Use a single acquired connection's database through pool configuration instead of session USE.
          await c.close();
          const pool = new mssql.ConnectionPool({ server: '127.0.0.1', port, user: 'sa', password, database: 'customcharts_test', options: { encrypt: true, trustServerCertificate: true } });
          await pool.connect();
          admin = { query: (s) => pool.request().query(s), close: () => pool.close() };
        }
      } catch { if (attempt === 89) throw new Error(`${kind}: readiness timeout`); await pause(); }
    }
    assert.ok(admin);
    let reader: Driver | undefined;
    try {
      const textType = kind === 'mssql' ? 'nvarchar(40)' : 'varchar(40)';
      await admin.query(`CREATE TABLE cc_categories (id int PRIMARY KEY, label ${textType} NOT NULL)`);
      await admin.query('CREATE TABLE cc_orders (id int PRIMARY KEY, category_id int REFERENCES cc_categories(id), amount decimal(12,2), order_day date NOT NULL)');
      const lit = (s: string) => `${kind === 'mssql' ? 'N' : ''}'${s}'`;
      await admin.query(`INSERT INTO cc_categories VALUES (1,${lit('华东')}),(2,${lit('华南')})`);
      // Deterministically generated, identical data and independent integer-cents oracle.
      const rows = Array.from({ length: 24 }, (_, i) => ({ id: i + 1, cat: i % 2 + 1, cents: i % 5 === 0 ? null : (i + 1) * 125, day: `2026-${i < 12 ? '01' : '02'}-15` }));
      await admin.query(`INSERT INTO cc_orders VALUES ${rows.map(r => `(${r.id},${r.cat},${r.cents === null ? 'NULL' : (r.cents / 100).toFixed(2)},'${r.day}')`).join(',')}`);
      if (kind === 'postgres') {
        await admin.query(`CREATE ROLE cc_reader LOGIN PASSWORD '${password}'`);
        await admin.query('GRANT CONNECT ON DATABASE customcharts_test TO cc_reader');
        await admin.query('GRANT USAGE ON SCHEMA public TO cc_reader');
        await admin.query('GRANT SELECT ON ALL TABLES IN SCHEMA public TO cc_reader');
      } else if (kind === 'mysql') {
        await admin.query(`CREATE USER 'cc_reader'@'%' IDENTIFIED BY '${password}'`);
        await admin.query("GRANT SELECT ON customcharts_test.* TO 'cc_reader'@'%'");
      } else {
        await admin.query(`CREATE LOGIN cc_reader WITH PASSWORD = '${password}'`);
        await admin.query('CREATE USER cc_reader FOR LOGIN cc_reader');
        await admin.query('ALTER ROLE db_datareader ADD MEMBER cc_reader');
      }
      reader = await openDriver({ kind, host: '127.0.0.1', port, database: 'customcharts_test', user: 'cc_reader', password, ssl: kind === 'mssql', trustServerCertificate: kind === 'mssql' });
      const tables = (await reader.listTables()).filter(t => ['cc_categories', 'cc_orders'].includes(t.name));
      assert.equal(tables.length, 2);
      const columns = await reader.listColumns(tables);
      const model: ModelDoc = { tables: tables.map(t => ({ ...t, id: t.name, columns: columns[`${t.schema}.${t.name}`]!, x: 0, y: 0 })), relationships: [{ id: 'r', fromTable: 'cc_orders', fromColumn: 'category_id', fromCard: 'many', toTable: 'cc_categories', toColumn: 'id', toCard: 'one', active: true }], measures: [] };
      const ctx = { dsId: prefix + kind, model, driver: reader, dialect: DIALECTS[kind], sql: [], warnings: new Set<string>() };
      const amount = { table: 'cc_orders', column: 'amount' };
      const base = { dims: [], measures: [{ key: 'total', expr: { t: 'agg' as const, agg: 'sum' as const, field: amount } }], filters: [], order: [], limit: 100 };
      assert.equal(Number((await runSpec(ctx, base)).rows[0]![0]), rows.reduce((s,r) => s + (r.cents ?? 0), 0) / 100);
      const grouped = await runSpec(ctx, { ...base, dims: [{ key: 'category', field: { table: 'cc_categories', column: 'label' } }], order: [{ dim: 0, dir: 'asc' }] });
      const expected = [1,2].map(cat => [cat === 1 ? '华东' : '华南', rows.filter(r => r.cat === cat).reduce((s,r) => s+(r.cents ?? 0),0)/100]);
      assert.deepEqual(grouped.rows.map(r => [r[0], Number(r[1])]), expected);
      const dates = await runSpec(ctx, { ...base, dims: [{ key: 'month', field: { table: 'cc_orders', column: 'order_day' }, grain: 'month' }], order: [{ dim: 0, dir: 'asc' }] });
      assert.deepEqual(dates.rows.map(r => [r[0], Number(r[1])]), ['01','02'].map(month => [`2026-${month}`, rows.filter(r => r.day.startsWith(`2026-${month}`)).reduce((s,r) => s+(r.cents ?? 0),0)/100]));
      const nulls = await runSpec(ctx, { ...base, measures: [{ key: 'count', expr: { t: 'agg', agg: 'count', field: { table: 'cc_orders', column: 'id' } } }], filters: [{ id: 'nulls', field: amount, op: 'isNull', values: [] }] });
      assert.equal(Number(nulls.rows[0]![0]), rows.filter(r => r.cents === null).length);
      // Only freshly owned dedicated containers; no write-denial probes touch external services.
      const t = tables.find(t => t.name === 'cc_orders')!;
      await assert.rejects(reader.query(`DELETE FROM ${DIALECTS[kind].table(t.schema, t.name)} WHERE id = -1`));
      passed++;
      console.log(`${kind}: PASS metadata, sum, join/Chinese, month, NULL, read-only`);
    } finally { await reader?.close(); await admin.close(); clearQueryCache(); }
    docker('rm', '-f', name); owned.splice(owned.indexOf(name), 1);
  }
  assert.equal(passed, 3);
  console.log('PASS: 3/3 external database compatibility gate (not external SQLite)');
} catch {
  console.error(`FAIL: compatibility gate incomplete (${passed}/3 passed). Check Docker availability, image/platform compatibility and test initialization. Credentials suppressed.`);
  process.exitCode = 1;
} finally {
  for (const name of owned) { try { docker('rm', '-f', name); } catch { console.error(`Cleanup required for disposable container ${name}`); process.exitCode = 1; } }
}
