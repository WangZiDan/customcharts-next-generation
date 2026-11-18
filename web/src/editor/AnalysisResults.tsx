import { useId, type ReactNode } from 'react';
import type { AnalysisMetric, AnalysisReport } from '../../../shared/analysis.ts';

const numbers = new Intl.NumberFormat('zh-CN', { maximumSignificantDigits: 21 });

function ResultNumber({ value, digits }: { value: number; digits?: number }) {
  const display = digits && !Number.isInteger(value) ? Number(value.toPrecision(digits)) : value;
  const label = String(display).includes('e') ? String(display) : numbers.format(display);
  return <data value={value} title={String(value)}>{label}</data>;
}

function Stat({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

function MetricResult({ metric, partial }: { metric: AnalysisMetric; partial: boolean }) {
  const heading = useId();
  const { trend, anomalies } = metric;
  return <section className="analysis-metric" aria-labelledby={heading}>
    <h4 id={heading}>{metric.label}</h4>
    <p className="analysis-counts">参与计算 {metric.count} 行 · 未计入 {metric.missing} 行{metric.missing > 0 && '（空值或非安全数值）'}</p>
    <dl className="analysis-stats">
      <Stat label="最小值"><ResultNumber value={metric.min} /></Stat>
      <Stat label="最大值"><ResultNumber value={metric.max} /></Stat>
      <Stat label="返回行均值"><ResultNumber value={metric.average} digits={9} /></Stat>
    </dl>
    {trend ? <>
      <h5>按日期排序的首末变化</h5>
      <dl className="analysis-stats analysis-trend">
        <Stat label="首期值"><ResultNumber value={trend.first} /></Stat>
        <Stat label="末期值"><ResultNumber value={trend.last} /></Stat>
        <Stat label="变化量"><ResultNumber value={trend.change} digits={12} /></Stat>
        <Stat label="变化率">{trend.percent === null
          ? (trend.first === 0 ? '起点为零，不计算百分比' : '未返回有限百分比')
          : <><ResultNumber value={trend.percent} digits={4} />%</>}</Stat>
      </dl>
    </> : !partial && <p className="analysis-note">本次未返回可比较的日期首末值。</p>}
    {anomalies.length > 0 ? <>
      <table className="analysis-candidates">
        <caption>异常候选 · 已返回 {anomalies.length} 条</caption>
        <thead><tr><th scope="col">分组标签</th><th scope="col">返回行</th><th scope="col">数值</th></tr></thead>
        <tbody>{anomalies.map(candidate => <tr key={candidate.row}>
          <th scope="row">{candidate.label}</th><td>{candidate.row}</td><td><ResultNumber value={candidate.value} /></td>
        </tr>)}</tbody>
      </table>
      <p className="analysis-note">按中位数绝对偏差（MAD）筛选，请结合业务记录复核。</p>
    </> : !partial && <p className="analysis-note">本次未返回异常候选。</p>}
  </section>;
}

export function AnalysisResults({ report }: { report: AnalysisReport }) {
  const heading = useId();
  return <section className="analysis-results" aria-labelledby={heading}>
    <header className="analysis-result-head">
      <h3 id={heading}>当前返回结果</h3>
      <span>已分析 {numbers.format(report.rowsAnalyzed)} 行{report.partial && <strong> · 部分结果</strong>}</span>
    </header>
    {report.warnings.length > 0 && <ul className="analysis-warnings" aria-label="统计说明">
      {report.warnings.map((warning, i) => <li key={i}>{warning}</li>)}
    </ul>}
    {report.metrics.map((metric, i) => <MetricResult key={i} metric={metric} partial={report.partial} />)}
    {report.metrics.length === 0 && <p className="analysis-empty">
      {report.rowsAnalyzed === 0 && '当前筛选未返回数据行。'}当前没有可分析的安全数值指标。精确小数和大整数字符串保留原始类型。
    </p>}
    <details className="analysis-text">
      <summary tabIndex={0}>查看原始文本报告</summary>
      <pre>{report.text}</pre>
    </details>
  </section>;
}
