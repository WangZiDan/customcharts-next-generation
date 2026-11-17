import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { planAnalysis, summarizeAnalysis } from '../../shared/analysis.ts';
import type { ModelDoc, VisualData } from '../../shared/types.ts';
const model: ModelDoc = { tables: [{ id: 'sales', name: 'sales', schema: 'test', kind: 'table', x: 0, y: 0, columns: [
  { name: 'amount', label: '销售额', dataType: 'number', dbType: 'decimal', nullable: true },
  { name: 'quantity', label: '数量', dataType: 'number', dbType: 'int', nullable: true },
  { name: 'region', label: '地区', dataType: 'string', dbType: 'varchar', nullable: true },
  { name: 'created', label: '日期', dataType: 'date', dbType: 'date', nullable: true },
  { name: 'secret', label: '秘密收入', hidden: true, dataType: 'number', dbType: 'decimal', nullable: true },
] }], relationships: [], measures: [] };
const data = (rows: (string | number | null)[][]): VisualData => ({ main: { fields: [
  { key: 'd', itemId: 'd', well: 'axis', role: 'dim', dataType: 'string', label: '月份', grain: 'month' },
  { key: 'm', itemId: 'm', well: 'values', role: 'measure', dataType: 'number', label: '销售额' },
], rows, truncated: false }, warnings: [], ms: 1 });
describe('local analysis planner: no SQL, scoped inputs only', () => {
  it('plans named metric/group using existing visual fields', () => {
    const p = planAnalysis('按地区统计销售额', model);
    assert.equal(p.status, 'ready'); assert.equal(p.method, 'local-rules');
    assert.equal(p.visual?.type, 'columnClustered');
    assert.deepEqual(p.visual?.wells.axis?.[0]?.field, { table: 'sales', column: 'region' });
    assert.equal(p.visual?.wells.values?.[0]?.agg, 'sum');
    assert.deepEqual(p.visual?.filters, []);
    const pie = planAnalysis('按地区统计销售额饼图', model);
    assert.equal(pie.visual?.type, 'pie'); assert.equal(pie.visual?.wells.axis?.length, 1);
  });
  it('supports English, explicit aggregation, and a single date-grain inference', () => {
    assert.equal(planAnalysis('show average amount by region', model).visual?.wells.values?.[0]?.agg, 'avg');
    const p = planAnalysis('按月统计销售额趋势', model);
    assert.equal(p.status, 'ready'); assert.equal(p.visual?.type, 'line');
    assert.equal(p.visual?.wells.axis?.[0]?.grain, 'month');
    assert.equal(planAnalysis('show sum quantity', model).visual?.wells.values?.[0]?.agg, 'sum');
    assert.equal(planAnalysis('统计数量', model).visual?.wells.values?.[0]?.agg, 'sum');
  });
  it('does not invent unavailable or hidden fields, filters, or multiple metric semantics', () => {
    assert.equal(planAnalysis('统计秘密收入', model).status, 'clarify');
    assert.equal(planAnalysis('统计不存在字段', model).status, 'clarify');
    assert.equal(planAnalysis('销售额大于100', model).status, 'unsupported');
    assert.equal(planAnalysis('销售额和数量', model).status, 'clarify');
    assert.equal(planAnalysis('趋势销售额', model).status, 'clarify');
    assert.equal(planAnalysis(' ', model).status, 'unsupported');
    assert.equal(planAnalysis('a'.repeat(501), model).status, 'unsupported');
  });
  it('asks instead of resolving duplicate names or date roles silently', () => {
    const duplicate = structuredClone(model); duplicate.tables.push({ ...structuredClone(model.tables[0]!), id: 'other' });
    assert.equal(planAnalysis('统计销售额', duplicate).status, 'clarify');
    const twoDates = structuredClone(model);
    twoDates.tables[0]!.columns.push({ name: 'shipped', dataType: 'date', dbType: 'date', nullable: false });
    assert.equal(planAnalysis('按月统计销售额', twoDates).status, 'clarify');
    assert.equal(planAnalysis('按日期每月统计销售额', twoDates).status, 'ready');
  });
  it('uses existing measure semantics, not implicit reaggregation', () => {
    const m = structuredClone(model); m.measures.push({ id: 'revenue', table: 'sales', name: '净收入', expr: { t: 'agg', agg: 'sum', field: { table: 'sales', column: 'amount' } } });
    assert.equal(planAnalysis('按地区统计净收入', m).visual?.wells.values?.[0]?.measureId, 'revenue');
    assert.equal(planAnalysis('平均净收入', m).status, 'clarify');
  });
});
describe('bounded result-only descriptive reports', () => {
  it('sorts temporal rows before trend and describes returned-row mean, not total', () => {
    const report = summarizeAnalysis(data([['2026-03', 40], ['2026-01', 10], ['2026-02', 10]]));
    assert.equal(report.metrics[0]?.average, 20);
    assert.deepEqual(report.metrics[0]?.trend, { first: 10, last: 40, change: 30, percent: 300 });
    assert.match(report.text, /不是预测/); assert.equal(report.method, 'local-rules');
  });
  it('does not infer trend from category order, duplicate dates, missing values or precision strings', () => {
    const categorical = data([['East', 1], ['West', 3]]); delete categorical.main.fields[0]!.grain;
    assert.equal(summarizeAnalysis(categorical).metrics[0]?.trend, undefined);
    assert.equal(summarizeAnalysis(data([['2026-01', 1], ['2026-01', 3]])).metrics[0]?.trend, undefined);
    assert.equal(summarizeAnalysis(data([['2026-01', 1], ['2026-02', null]])).metrics[0]?.trend, undefined);
    const precise = summarizeAnalysis(data([['2026-01', '999999999999999999.99'], ['2026-02', 2]]));
    assert.equal(precise.metrics[0]?.count, 1); assert.equal(precise.metrics[0]?.missing, 1);
    assert.equal(summarizeAnalysis(data([])).metrics.length, 0);
  });
  it('does not produce misleading percent for zero baseline', () => {
    assert.equal(summarizeAnalysis(data([['2026-01', 0], ['2026-02', 10]])).metrics[0]?.trend?.percent, null);
  });
  it('marks truncated and capped input, suppressing confidence-dependent analysis', () => {
    const d = data([['2026-01', 1], ['2026-02', 3]]); d.main.truncated = true;
    const r = summarizeAnalysis(d); assert.equal(r.partial, true); assert.equal(r.metrics[0]?.trend, undefined);
    const cap = summarizeAnalysis(data(Array.from({ length: 5001 }, (_, n) => ['2026-01', n])));
    assert.equal(cap.rowsAnalyzed, 5000); assert.equal(cap.partial, true);
    d.main.truncated = false; d.warnings = ['incomplete'];
    assert.equal(summarizeAnalysis(d).metrics[0]?.trend, undefined);
  });
  it('reports bounded MAD candidates, not causal claims; zero dispersion is not evidence', () => {
    const r = summarizeAnalysis(data([1, 2, 3, 4, 5, 6, 7, 100].map((n, i) => [`row-${i}`, n])));
    assert.equal(r.metrics[0]?.anomalies.length, 1); assert.equal(r.metrics[0]?.anomalies[0]?.value, 100);
    assert.equal(summarizeAnalysis(data([1, 1, 1, 1, 1, 1, 1, 100].map(n => ['x', n]))).metrics[0]?.anomalies.length, 0);
  });
});
