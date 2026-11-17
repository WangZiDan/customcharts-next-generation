import type { CSSProperties } from 'react';
import type { VisualData } from '../../../shared/types.ts';
import type { VisualFormat } from './defaults.ts';
import type { ChartTheme } from './theme.ts';
import { formatNumber } from './format.ts';
import { progressSummary } from './progress.ts';

export function ProgressCard({ data, fmt, theme }: { data: VisualData; fmt: VisualFormat; theme: ChartTheme }) {
  const s = progressSummary(data.main.rows[0]?.[0], data.main.rows[0]?.[1]);
  const actualField = data.main.fields[0], targetField = data.main.fields[1];
  const value = (n: number | null, target = false) => n === null ? '—' : formatNumber(n, (target ? targetField : actualField)?.format ?? {}, true);
  const ratio = s.percent === null ? '—' : `${formatNumber(s.percent, { decimals: 1 })}%`;
  return <div className="progress-card" style={{ height: '100%', boxSizing: 'border-box', overflow: 'auto', display: 'flex', flexDirection: 'column', justifyContent: 'center', gap: 10, padding: '12px 16px', color: theme.text, textAlign: fmt.card.align as CSSProperties['textAlign'] }}>
    {fmt.card.labelShow && <div style={{ color: theme.text2, fontSize: fmt.card.labelSize }}>实际 · {actualField?.label}</div>}
    <div className="card-value" style={{ fontSize: fmt.card.fontSize, color: fmt.card.color ?? theme.text, overflowWrap: 'anywhere' }}>{value(s.actual)}</div>
    <div style={{ fontSize: 13, overflowWrap: 'anywhere' }}>目标 · {targetField?.label}：{value(s.target, true)}</div>
    <div style={{ fontSize: 13 }}>完成率 <strong>{ratio}</strong> · 差额 {s.delta !== null && s.delta > 0 ? '+' : ''}{value(s.delta)}</div>
    {s.bar === null ? <div role="status" style={{ color: theme.text2, fontSize: 12 }}>{s.reason}</div> :
      <div role="progressbar" aria-label="目标完成率" aria-valuemin={0} aria-valuemax={100} aria-valuenow={s.bar} aria-valuetext={`实际 ${value(s.actual)}，目标 ${value(s.target, true)}，完成率 ${ratio}`} style={{ height: 12, flexShrink: 0, borderRadius: 6, overflow: 'hidden', background: theme.mode === 'dark' ? '#374151' : '#e5e7eb' }}>
        <div style={{ width: `${s.bar}%`, height: '100%', background: theme.accent }} />
      </div>}
    {s.percent !== null && (s.percent > 100 || s.percent < 0) && <div style={{ fontSize: 12, color: theme.text2 }}>进度条限于 0–100%，实际完成率保留原值</div>}
  </div>;
}
