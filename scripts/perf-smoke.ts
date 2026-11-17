/** Local synthetic benchmark. Not a production load test. */
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { performance } from 'node:perf_hooks';
import { DatabaseSync } from 'node:sqlite';
import assert from 'node:assert/strict';
import { DIALECTS } from '../server/src/db/dialect.ts';
import { parseConnString } from '../server/src/db/connstring.ts';
import { openDriver, type Driver } from '../server/src/db/drivers.ts';
import { runSpec, type RunSpec } from '../server/src/engine/run.ts';
import type { ModelDoc } from '../shared/types.ts';

const root = mkdtempSync(join(tmpdir(), 'cc-perf-synthetic-'));
let driver: Driver | undefined;
try {
  process.env.CC_EXTERNAL_SQLITE_DIR = root;
  const name = 'perf.sqlite';
  const sqlite = new DatabaseSync(join(root, name));
  try {
    sqlite.exec('CREATE TABLE sales(id INTEGER PRIMARY KEY, region INTEGER NOT NULL, amount INTEGER NOT NULL);');
    sqlite.exec('BEGIN');
    const row = sqlite.prepare('INSERT INTO sales VALUES(?,?,?)');
    for (let i = 1; i <= 20000; i++) row.run(i, i % 10, i % 1000);
    sqlite.exec('COMMIT');
  } finally { sqlite.close(); }
  driver = await openDriver(parseConnString('sqlite', name));
  const columns = (await driver.listColumns([{ schema: 'main', name: 'sales' }]))['main.sales']!;
  const model: ModelDoc = { tables: [{ id: 'sales', schema: 'main', name: 'sales', kind: 'table', columns, x: 0, y: 0 }], relationships: [], measures: [] };
  const spec: RunSpec = {
    dims: [{ key: 'region', field: { table: 'sales', column: 'region' } }],
    measures: [{ key: 'amount', expr: { t: 'agg', field: { table: 'sales', column: 'amount' }, agg: 'sum' } }],
    order: [{ dim: 0, dir: 'asc' }], filters: [], limit: 10,
  };
  const run = async (index: number) => {
    const start = performance.now();
    const result = await runSpec({ dsId: `perf-synthetic-${index}`, model, driver: driver!, dialect: DIALECTS.sqlite, sql: [], warnings: new Set() }, spec);
    const duration = performance.now() - start;
    assert.equal(result.rows.length, 10);
    assert.equal(result.rows.reduce((n, row) => n + Number(row[1]), 0), 9_990_000);
    return duration;
  };
  const cold = [], warm = [];
  for (let i = 0; i < 5; i++) { cold.push(await run(i)); warm.push(await run(i)); }
  const median = (v: number[]) => v.sort((a, b) => a - b)[2]!.toFixed(2);
  console.log(JSON.stringify({ fixtureRows: 20000, groups: 10, iterations: 5, coldMedianMs: +median(cold), warmMedianMs: +median(warm) }));
} finally {
  await driver?.close();
  rmSync(root, { recursive: true, force: true });
}
