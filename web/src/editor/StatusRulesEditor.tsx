import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { readStatusRules, STATUS_ICONS, STATUS_LABEL_LIMIT, STATUS_OPERATORS, STATUS_RULE_LIMIT, statusRuleIssue, type StatusRule } from '../../../shared/status-card.ts';
import { CommitInput, IconButton, NumberInput } from '../ui.tsx';
import { uid } from './store.ts';

export function StatusRulesEditor({ value, onChange }: { value: unknown; onChange(rules: StatusRule[]): void }) {
  const rules = readStatusRules(value);
  function patch(index: number, change: Partial<StatusRule>) {
    onChange(rules.map((r, i) => i === index ? {...r, ...change} : r));
  }
  function move(index: number, offset: number) {
    const next = [...rules];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    onChange(next);
  }
  return <div className="rule-list status-rules">
    <div className="fmt-note">从上到下采用首条匹配规则。阈值使用原始数值，80% 填 0.8。</div>
    {rules.map((r, i) => {
      const name = '规则 ' + (i + 1);
      const issue = statusRuleIssue(r);
      return <fieldset className="rule-row" key={r.id}><legend>{name}</legend>
        <div className="status-rule-fields">
          <label>条件<select className="input" value={r.op ?? ''} onChange={e => patch(i, {op: e.target.value as StatusRule['op']})}>
            {!r.op && <option value="">请选择</option>}
            {Object.entries(STATUS_OPERATORS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
          </select></label>
          <label>{r.op === 'between' ? '下限' : '阈值'}<NumberInput value={r.value} step={0.01} onChange={v => patch(i, {value: v})} /></label>
          {r.op === 'between' && <label>上限<NumberInput value={r.value2} step={0.01} onChange={v => patch(i, {value2: v})} /></label>}
        </div>
        <label>状态文字<CommitInput value={r.label} maxLength={STATUS_LABEL_LIMIT} onCommit={v => patch(i, {label: v.trim()})} /></label>
        <label>图标<select className="input" value={r.icon ?? ''} onChange={e => patch(i, {icon: e.target.value as StatusRule['icon']})}>
          {!r.icon && <option value="">请选择</option>}
          {Object.entries(STATUS_ICONS).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
        </select></label>
        <div className="rule-line">
          <IconButton label={'上移' + name} size="sm" disabled={i === 0} onClick={() => move(i, -1)}><ArrowUp size={15}/></IconButton>
          <IconButton label={'下移' + name} size="sm" disabled={i === rules.length - 1} onClick={() => move(i, 1)}><ArrowDown size={15}/></IconButton>
          <IconButton label={'删除' + name} size="sm" onClick={() => onChange(rules.filter((_, index) => index !== i))}><Trash2 size={15}/></IconButton>
        </div>
        {issue && <span className="fmt-note">{issue} 此规则暂不参与判断。</span>}
      </fieldset>;
    })}
    <button type="button" className="fmt-add" disabled={rules.length >= STATUS_RULE_LIMIT}
      onClick={() => onChange([...rules, {id: uid('r'), op: 'gte', value: null, label: '', icon: 'good'}])}>
      <Plus size={14}/>添加状态规则
    </button>
    {rules.length === STATUS_RULE_LIMIT && <span className="fmt-note">最多 {STATUS_RULE_LIMIT} 条规则</span>}
  </div>;
}
