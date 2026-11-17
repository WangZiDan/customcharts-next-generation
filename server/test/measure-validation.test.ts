import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { MeasureExpr, ModelDoc } from '../../shared/types.ts';
import { DIALECTS } from '../src/db/dialect.ts';
import { runSpec, type RunCtx } from '../src/engine/run.ts';
import { buildSql, MEASURE_EXPR_LIMITS, QueryError, validateMeasureExpr } from '../src/engine/sql.ts';

const num = (v = 1): MeasureExpr => ({ t: 'num', v });
const field = { table: 'items', column: 'amount' };
const model: ModelDoc = {
  tables: [{ id: 'items', schema: 's', name: 'items', kind: 'table', x: 0, y: 0,
    columns: [{ name: 'amount', dataType: 'number', dbType: 'int', nullable: false }] }],
  relationships: [], measures: [],
};
const invalid = (value: unknown) => assert.throws(() => validateMeasureExpr(value),
  (e: unknown) => e instanceof QueryError && e.code === 'invalid_measure');

describe('computed measure runtime validation (synthetic, no database)', () => {
  it('accepts all supported aggregates/operators and existing metadata', () => {
    for (const agg of ['sum', 'avg', 'min', 'max', 'count', 'countDistinct'])
      validateMeasureExpr({ t: 'agg', agg, field });
    for (const op of ['+', '-', '*', '/'])
      validateMeasureExpr({ t: 'op', op, a: num(), b: num(2), label: 'optional metadata' });
  });
  it('rejects unsupported enums, malformed nodes and nonfinite constants', () => {
    for (const value of [null, [], {}, { t: 'text', v: 'one' },
      { t: 'num', v: '1' }, num(NaN), num(Infinity), num(-Infinity),
      { t: 'op', op: 'power', a: num(), b: num() },
      { t: 'op', op: '+', a: num() },
      { t: 'agg', agg: 'median', field },
      { t: 'agg', agg: 'sum', field: null },
      { t: 'agg', agg: 'sum', field: { table: 'items', column: '' } }]) invalid(value);
  });
  it('bounds depth, node count and cyclic in-process inputs without recursion', () => {
    let deep = num();
    for (let i = 1; i < MEASURE_EXPR_LIMITS.depth; i++) deep = { t: 'op', op: '+', a: deep, b: num() };
    validateMeasureExpr(deep);
    invalid({ t: 'op', op: '+', a: deep, b: num() });
    let wide = num();
    for (let i = 0; i < 10; i++) wide = { t: 'op', op: '+', a: wide, b: wide };
    invalid(wide);
    const cyclic: any = { t: 'op', op: '+', b: num() };
    cyclic.a = cyclic;
    invalid(cyclic);
  });
  it('rejects invalid ordering and leaf aggregates at direct SQL boundary', () => {
    const base = { root: 'items', dims: [{ key: 'd', field }],
      leaves: [{ agg: 'sum' as const, field }], filters: [], order: [], limit: 10 };
    assert.throws(() => buildSql(model, DIALECTS.postgres, { ...base,
      order: [{ kind: 'measure', expr: { t: 'op', op: 'power', a: num(), b: num() } as any, dir: 'asc' }] }), QueryError);
    assert.throws(() => buildSql(model, DIALECTS.postgres, { ...base,
      leaves: [{ agg: 'median' as any, field }] }), QueryError);
    for (const dialect of Object.values(DIALECTS)) {
      const result = buildSql(model, dialect, { ...base, order: [{ kind: 'measure',
        expr: { t: 'op', op: '+', a: { t: 'agg', agg: 'sum', field }, b: num(2) }, dir: 'asc' }] });
      assert.match(result.sql, /\+ \(2\)/);
      assert.deepEqual(result.params, []);
    }
  });
  it('rejects invalid runtime expressions before the driver and preserves arithmetic', async () => {
    let calls = 0;
    const ctx: RunCtx = { dsId: 'synthetic-validation', model, dialect: DIALECTS.postgres,
      sql: [], warnings: new Set(), driver: { query: async () => { calls++; return { columns: [], rows: [] }; } } as any };
    const spec = { dims: [], measures: [{ key: 'm', expr: { t: 'num', v: 'one' } as any }], filters: [], order: [], limit: 1 };
    await assert.rejects(runSpec(ctx, spec), QueryError);
    assert.equal(calls, 0);
    const result = await runSpec(ctx, { ...spec, measures: [{ key: 'm', expr: { t: 'op', op: '/', a: num(9), b: num(3) } }] });
    assert.deepEqual(result, { rows: [[3]], truncated: false });
    assert.equal(calls, 0);
  });
});
