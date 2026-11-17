import type { CSSProperties } from 'react';
import type { VisualData } from '../../../shared/types.ts';
import type { VisualFormat } from './defaults.ts';
import type { ChartTheme } from './theme.ts';
import { formatNumber } from './format.ts';
import { trendSummary } from './trend.ts';

export function TrendKpi({ data, fmt, theme }: { data: VisualData; fmt: VisualFormat; theme: ChartTheme }) {
  const s = trendSummary(data.main.rows), field = data.main.fields[1];
  const number = (n: number) => formatNumber(n, field?.format ?? {}, true);
  const change = s.value === null ? '最新期间无有效数值，不计算变化' : s.prior === undefined ? '暂无前一有效期间' : s.delta === null ? '变化超出数值范围' :
    `${s.delta > 0 ? '+' : ''}${number(s.delta)} · ${s.prior === 0 ? '前值为 0，不计算百分比' : s.percent === null ? '百分比超出范围' : `${s.percent > 0 ? '+' : ''}${formatNumber(s.percent, { decimals: 1 })}%`}（对比 ${String(s.previousPeriod)}）`;
  return <div className="trend-kpi" style={{ height: '100%', minWidth: 0, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: 6, padding: '8px 12px', boxSizing: 'border-box', textAlign: fmt.card.align as CSSProperties['textAlign'], color: theme.text }}>
    {fmt.card.labelShow && <div style={{ fontSize: fmt.card.labelSize, color: theme.text2 }}>{field?.label}</div>}
    <div className="card-value" style={{ fontSize: fmt.card.fontSize, color: fmt.card.color ?? theme.text, overflowWrap: 'anywhere' }}>{s.value === null ? '—' : number(s.value)}</div>
    <div style={{ fontSize: 12, color: theme.text2 }}>最新期间 · {String(s.period ?? '—')}</div>
    <div style={{ fontSize: 12, overflowWrap: 'anywhere' }}>{change}</div>
    <svg role="img" aria-label={`${field?.label ?? '指标'}趋势，${data.main.rows.length} 个期间，最新 ${String(s.period)}：${s.value === null ? '无有效数值' : number(s.value)}。${change}`} viewBox="0 0 300 80" preserveAspectRatio="none" style={{ width: '100%', minHeight: 40, flex: '1 0 40px' }}>
      <path d={s.path} fill="none" stroke={theme.accent} strokeWidth="2" vectorEffect="non-scaling-stroke" />
      {s.points.map((p, i) => p && <circle key={i} cx={p.x} cy={p.y} r="2" fill={theme.accent}><title>{`${String(data.main.rows[i]?.[0])}: ${number(data.main.rows[i]![1] as number)}`}</title></circle>)}
    </svg>
    <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, fontSize: 10, color: theme.text2 }}><span>{String(data.main.rows[0]?.[0] ?? '')}</span><span>{String(s.period ?? '')}</span></div>
    {data.main.truncated && <div style={{ fontSize: 11, color: theme.text2 }}>仅显示最近 120 个期间</div>}
  </div>;
}
