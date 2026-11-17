/** Local, deterministic analysis assistance. This is NOT a remote LLM.
 * Callers must pass an ACL-scoped model and already authorized query results.
 * This module never obtains data, compiles SQL or grants permission. */
import type { Agg, DateGrain, ModelDoc, ResultField, Visual, VisualData, WellItem } from './types.ts';

export interface AnalysisPlan {
  method: 'local-rules' | 'local-model-assisted';
  status: 'ready' | 'clarify' | 'unsupported';
  message: string;
  assumptions: string[];
  visual?: Visual;
}
export interface AnalysisResponse { plan: AnalysisPlan; report?: AnalysisReport; }
export interface AnalysisMetric {
  label: string;
  count: number;
  missing: number;
  min: number;
  max: number;
  average: number;
  trend?: { first: number; last: number; change: number; percent: number | null };
  anomalies: { row: number; label: string; value: number }[];
}
export interface AnalysisReport {
  method: 'local-rules';
  rowsAnalyzed: number;
  partial: boolean;
  metrics: AnalysisMetric[];
  warnings: string[];
  text: string;
}
const result = (status: AnalysisPlan['status'], message: string): AnalysisPlan => ({ method: 'local-rules', status, message, assumptions: [] });
const norm = (s: string) => s.normalize('NFKC').trim().toLowerCase();
const hasName = (s: string, name: string) => {
  const n = norm(name);
  if (!n) return false;
  if (/^[a-z0-9_ ]+$/.test(n)) return new RegExp(`(^|[^a-z0-9_])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z0-9_])`).test(s);
  return s.includes(n);
};
const grainOf = (s: string): DateGrain | undefined => /季度|quarter/.test(s) ? 'quarter' : /月份|每月|按月|monthly|month/.test(s) ? 'month' : /每年|按年|年度|year/.test(s) ? 'year' : /每天|按日|每日|daily|day/.test(s) ? 'day' : undefined;

/** Deliberately small grammar: named metric, optional named group/date grain,
 * aggregation and chart type. Filters, joins and arbitrary SQL are not inferred. */
export function planAnalysis(prompt: string, authorizedModel: ModelDoc): AnalysisPlan {
  if (typeof prompt !== 'string' || !prompt.trim() || prompt.length > 500) return result('unsupported', '请输入 1–500 字的分析需求。');
  const s = norm(prompt);
  const grain = grainOf(s);
  const numeric: { item: WellItem; names: string[] }[] = [];
  const dimensions: { item: WellItem; names: string[]; date: boolean }[] = [];
  const dates: { item: WellItem; names: string[]; date: boolean }[] = [];
  let command = s;
  const fieldNames = authorizedModel.tables.flatMap(t => t.columns.flatMap(c => [c.name, c.label ?? ''])).concat(authorizedModel.measures.map(m => m.name)).filter(Boolean).map(norm).sort((a, b) => b.length - a.length);
  for (const name of fieldNames) command = command.split(name).join(' ');
  const agg: Agg = /平均|average|\bavg\b/.test(command) ? 'avg' : /最大|maximum|\bmax\b/.test(command) ? 'max' : /最小|minimum|\bmin\b/.test(command) ? 'min' : /去重|distinct/.test(command) ? 'countDistinct' : /计数|count/.test(command) ? 'count' : 'sum';
  for (const table of authorizedModel.tables) {
    for (const column of table.columns.filter(c => !c.hidden)) {
      const names = [...new Set([column.name, column.label].filter((x): x is string => !!x))];
      const item: WellItem = { id: `analysis:${table.id}:${column.name}`, kind: 'column', field: { table: table.id, column: column.name }, label: column.label || column.name };
      const date = column.dataType === 'date' || column.dataType === 'datetime';
      const entry = { item: { ...item, agg: 'none' as const, ...(date && grain ? { grain } : {}) }, names, date };
      if (date) dates.push(entry);
      if (!names.some(n => hasName(s, n))) continue;
      if (column.dataType === 'number') numeric.push({ item: { ...item, agg }, names });
      else dimensions.push(entry);
    }
  }
  for (const measure of authorizedModel.measures) {
    if (hasName(s, measure.name)) numeric.push({ item: { id: `analysis:measure:${measure.id}`, kind: 'measure', measureId: measure.id, label: measure.name }, names: [measure.name] });
  }
  if (numeric.length !== 1) return result('clarify', numeric.length ? '匹配到多个指标或重名字段，请只指定一个唯一的指标名称。' : '请明确输入一个有权使用的数值字段或已定义指标名称。');
  const assumptions: string[] = [];
  if (grain && !dimensions.some(d => d.date)) {
    const sameTable = dates.filter(d => d.item.field?.table === numeric[0]!.item.field?.table);
    const eligible = sameTable.length ? sameTable : dates;
    if (eligible.length !== 1) return result('clarify', '存在多个日期字段或没有可用日期字段，请明确日期口径。');
    dimensions.push(eligible[0]!);
    assumptions.push(`日期口径：${eligible[0]!.item.label}。`);
  }
  if (dimensions.length > 1) return result('clarify', '当前本地助手支持一个分组维度，请只指定一个。');
  // Remove recognized names before checking grammar. Unknown tokens never become SQL.
  let remaining = s;
  const names = [...numeric.flatMap(n => n.names), ...dimensions.flatMap(d => d.names)].map(norm).sort((a, b) => b.length - a.length);
  for (const name of names) remaining = remaining.split(name).join(' ');
  remaining = remaining.replace(/请|帮我|给我|展示|显示|查看|生成|分析|统计|趋势|异常|报告|图表|柱状图|柱形图|条形图|折线图|饼图|总和|总计|合计|求和|平均|最大|最小|去重|计数|数量|按|以|的|和|每月|月份|每年|年度|季度|每天|每日|月|年|日|比较|汇总|分组/g, ' ')
    .replace(/\b(show|display|create|generate|analyze|analyse|analysis|report|trend|anomalies|chart|bar|column|line|pie|sum|total|average|avg|maximum|max|minimum|min|distinct|count|group|grouped|by|per|of|and|the|please|monthly|month|yearly|year|quarterly|quarter|daily|day)\b/g, ' ')
    .replace(/[\s，。！？、,:;.!?"'“”‘’()（）]+/g, '');
  if (remaining) return result('unsupported', '该需求超出本地规则范围。请使用“按〔维度名称〕统计〔指标名称〕”或“按月统计〔指标名称〕”；筛选条件请使用现有筛选器。');
  const metric = numeric[0]!.item;
  const dim = dimensions[0];
  if (metric.kind === 'column') assumptions.push(`汇总方式：${agg}；空值沿用现有查询引擎规则。`);
  else if (/平均|average|\bavg\b|最大|maximum|\bmax\b|最小|minimum|\bmin\b|去重|distinct|计数|count/.test(s)) return result('clarify', '已定义指标使用自身统计口径，不能在自然语言中再次改变其聚合方式。');
  const type = !dim ? 'card' : /饼图|\bpie\b/.test(s) ? 'pie' : dim.date || /折线|趋势|\bline\b|\btrend\b/.test(s) ? 'line' : /条形|\bbar\b/.test(s) ? 'barClustered' : 'columnClustered';
  const wells: Visual['wells'] = { values: [metric] };
  if (dim) wells.axis = [dim.item];
  if (!dim && /趋势|trend/.test(s)) return result('clarify', '趋势分析需要明确日期字段或“按月”等日期粒度。');
  return { method: 'local-rules', status: 'ready', message: '已生成本地规则建议，请确认指标与分组口径后使用。', assumptions, visual: { id: 'analysis-suggestion', type, x: 24, y: 24, w: 640, h: 360, z: 1, wells, filters: [], format: {} } };
}

const median = (xs: number[]) => { const a = [...xs].sort((x, y) => x - y); const i = Math.floor(a.length / 2); return a.length % 2 ? a[i]! : (a[i - 1]! + a[i]!) / 2; };
function timeKey(value: unknown, field: ResultField): number | null {
  if (typeof value !== 'string' && typeof value !== 'number') return null;
  const s = String(value);
  if (field.grain === 'year' && /^\d{4}$/.test(s)) return Number(s) * 12;
  if (field.grain === 'quarter') { const m = /^(\d{4})[- ]?Q([1-4])$/i.exec(s); return m ? Number(m[1]) * 12 + Number(m[2]) * 3 : null; }
  if (field.grain === 'month') { const m = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(s); return m ? Number(m[1]) * 12 + Number(m[2]) : null; }
  if (!/^\d{4}-\d{2}-\d{2}(T| |$)/.test(s)) return null;
  const n = Date.parse(s); return Number.isFinite(n) ? n : null;
}
const boundedLabel = (s: unknown) => String(s ?? '').slice(0, 200);
const numberText = (n: number) => new Intl.NumberFormat('zh-CN', { maximumSignificantDigits: 8 }).format(n);
/** Descriptive statistics of returned rows, not population totals, forecasts or causality.
 * Numeric strings are excluded rather than losing decimal/bigint precision. */
export function summarizeAnalysis(data: VisualData): AnalysisReport {
  const cap = 5000;
  const rows = data.main.rows.slice(0, cap);
  const partial = data.main.truncated || data.main.rows.length > cap;
  const warnings = ['本地规则分析，不调用外部 AI。统计仅针对当前权限、筛选与返回行，不代表总体、因果关系或预测。'];
  if (partial) warnings.push('结果已截断或超过 5,000 行分析上限，不计算趋势或异常。');
  if (data.warnings.length) warnings.push('上游查询含警告，请先检查原始查询提示；本报告不替代查询正确性验证。');
  const dims = data.main.fields.map((f, i) => ({ f, i })).filter(x => x.f.role === 'dim');
  const temporal = dims.length === 1 && (dims[0]!.f.dataType === 'date' || dims[0]!.f.dataType === 'datetime' || ['year', 'quarter', 'month', 'day'].includes(dims[0]!.f.grain ?? '')) ? dims[0] : undefined;
  const metrics: AnalysisMetric[] = [];
  for (const [i, field] of data.main.fields.entries()) {
    if (field.role !== 'measure' || metrics.length >= 20) continue;
    const values = rows.flatMap((r, row) => typeof r[i] === 'number' && Number.isFinite(r[i]) && Math.abs(r[i] as number) <= Number.MAX_SAFE_INTEGER ? [{ value: r[i] as number, row }] : []);
    if (!values.length) continue;
    const nums = values.map(v => v.value);
    const average = nums.reduce((n, v) => n + v / nums.length, 0);
    const m: AnalysisMetric = { label: boundedLabel(field.label), count: nums.length, missing: rows.length - nums.length, min: Math.min(...nums), max: Math.max(...nums), average, anomalies: [] };
    if (!partial && !data.warnings.length && temporal && values.length === rows.length && values.length >= 2) {
      const timed = values.map(v => ({ ...v, time: timeKey(rows[v.row]![temporal.i], temporal.f) }));
      if (timed.every(v => v.time !== null) && new Set(timed.map(v => v.time)).size === timed.length) {
        timed.sort((a, b) => a.time! - b.time!);
        const first = timed[0]!.value, last = timed.at(-1)!.value, change = last - first;
        m.trend = { first, last, change, percent: first === 0 ? null : change / Math.abs(first) * 100 };
      }
    }
    if (!partial && !data.warnings.length && nums.length >= 8) {
      const mid = median(nums), mad = median(nums.map(v => Math.abs(v - mid)));
      // Zero dispersion cannot support a reliable robust score: do not invent one.
      if (mad > 0) m.anomalies = values.filter(v => .67448975 * Math.abs(v.value - mid) / mad > 3.5).slice(0, 20).map(v => ({ row: v.row + 1, label: dims.slice(0, 4).map(d => boundedLabel(rows[v.row]![d.i])).join(' / ') || `第 ${v.row + 1} 行`, value: v.value }));
    }
    metrics.push(m);
  }
  const lines = [`当前返回结果分析：${rows.length} 行${partial ? '（部分结果）' : ''}。`];
  for (const m of metrics) {
    lines.push(`${m.label}：${m.count} 个可分析数值，范围 ${numberText(m.min)}–${numberText(m.max)}，返回行均值 ${numberText(m.average)}${m.missing ? `；${m.missing} 行为空或非安全数值，未参与计算` : ''}。`);
    if (m.trend) lines.push(`按日期排序的首末变化：${numberText(m.trend.change)}${m.trend.percent === null ? '（起点为零，不计算百分比）' : `（${numberText(m.trend.percent)}%）`}；这不是预测。`);
    if (m.anomalies.length) lines.push(`发现 ${m.anomalies.length} 个需复核的异常候选（MAD 稳健统计，阈值 3.5），不能据此判定业务错误。`);
  }
  if (!metrics.length) lines.push('当前没有可分析的安全数值指标；字符串精确小数和大整数不会自动转成浮点数。');
  return { method: 'local-rules', rowsAnalyzed: rows.length, partial, metrics, warnings, text: [...lines, ...warnings].join('\n') };
}
