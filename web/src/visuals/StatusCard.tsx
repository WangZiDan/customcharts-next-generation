import { Ban, CircleCheck, CircleDashed, CircleMinus, Info, TriangleAlert } from 'lucide-react';
import type { CSSProperties } from 'react';
import type { VisualData } from '../../../shared/types.ts';
import { statusFor } from '../../../shared/status-card.ts';
import type { VisualFormat } from './defaults.ts';
import { formatNumber } from './format.ts';
import type { ChartTheme } from './theme.ts';
import './status-card.css';

const icons = {good: CircleCheck, warning: TriangleAlert, critical: Ban, info: Info, missing: CircleMinus, unmatched: CircleDashed};

export function StatusCard({data, fmt, theme}: {data: VisualData; fmt: VisualFormat; theme: ChartTheme}) {
  const field = data.main.fields[0];
  const state = statusFor(data.main.rows[0]?.[0], fmt.status?.rules);
  const Icon = icons[state.icon];
  return <div className="status-card" data-theme={theme.mode} role="status" aria-atomic="true"
    style={{color: theme.text, textAlign: fmt.card.align as CSSProperties['textAlign']}}>
    <div className="status-card-content">
      {fmt.card.labelShow && <div className="status-metric-name" style={{color: theme.text2, fontSize: fmt.card.labelSize}}>{field?.label}</div>}
      <div className="card-value" style={{fontSize: fmt.card.fontSize, color: fmt.card.color ?? theme.text}}>
        {state.value === null ? '—' : formatNumber(state.value, field?.format)}
      </div>
      <span className="status-badge" data-icon={state.icon}><Icon size={16} aria-hidden="true"/><span>{state.label}</span></span>
    </div>
  </div>;
}
