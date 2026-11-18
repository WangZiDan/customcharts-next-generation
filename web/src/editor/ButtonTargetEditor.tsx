import { useEffect, useId, useMemo, useState } from 'react';
import { api, ApiError } from '../api.ts';
import { isButtonAction } from '../../../shared/button-action.ts';
import type { ModelDoc, Page } from '../../../shared/types.ts';
import { buttonTargetSetup, receiverKey, type Directory, type TargetAction } from './button-target-setup.ts';

const headings = {loading:'正在核对', denied:'无法读取', error:'读取失败', empty:'暂无可选项', stale:'需重新核对', missing:'待配置', ready:'配置已齐'};

// Native focus reveals the select, but its wrapped receiver name lives below it.
// Scroll only the phone inspector and leave an inset for fractional scrollport edges.
function revealReceiverGroup(select:HTMLSelectElement) {
  if (document.activeElement !== select || !window.matchMedia('(max-width: 620px)').matches) return;
  const label = select.closest('label'), pane = label?.closest<HTMLElement>('.pane-scroll');
  if (!label || !pane) return;
  const top = pane.getBoundingClientRect().top + pane.clientTop;
  const group = label.getBoundingClientRect(), inset = 8;
  if (group.height + 2*inset > pane.clientHeight) return;
  const below = group.bottom - (top + pane.clientHeight - inset), above = top + inset - group.top;
  if (below > 0) pane.scrollTop += Math.ceil(below);
  else if (above > 0) pane.scrollTop -= Math.ceil(above);
}

export function ButtonTargetEditor({action, model, pages, pageId, reportId, invalidStored, onChange}: {
  action:TargetAction; model: ModelDoc; pages:Page[]; pageId:string; reportId:string; invalidStored:boolean;
  onChange:(action:TargetAction) => void;
}) {
  const [directory,setDirectory] = useState<Directory>({state:'loading'});
  const [attempt,setAttempt] = useState(0);
  const kind = action.kind, remote = kind === 'reportLink' || kind === 'reportParameter';
  const detailId = useId();

  // The parent keys this panel by report/page/button/kind context. Do not retain a
  // previous target name while another lookup is pending, denied, failed or obsolete.
  useEffect(() => {
    if (!remote) return;
    let current = true;
    const request = kind === 'reportLink'
      ? api.publications().then(index => index.menus.filter(item => item.reportId !== reportId)
        .map(item => ({value:item.reportId,label:item.name})))
      : api.parameterTargets(reportId).then(rows => rows.map(t => ({
        value:receiverKey(t.reportId,t.pageId),label:`${t.name} / ${t.field.column} (${t.type})`,type:t.type,
      })));
    request.then(items => {if (current) setDirectory({state:'ready',items});})
      .catch(error => {if (current) setDirectory({state:error instanceof ApiError && error.status === 403 ? 'denied' : 'error'});});
    return () => {current = false;};
  }, [kind,remote,reportId,attempt]);

  const setup = useMemo(() => buttonTargetSetup(action,model,pages,pageId,directory),[action,model,pages,pageId,directory]);
  const state = invalidStored ? 'stale' : setup.state;
  return <>
    <div className="button-target-check">
      <p role="status" aria-label="按钮配置检查" aria-atomic="true" data-state={state}>
        <strong>{headings[state]}</strong>{invalidStored ? '原动作格式无法识别。请明确选择动作或目标；原配置不会自动覆盖。' : setup.text}
      </p>
      {remote && <button type="button" aria-label="重新读取目标列表" aria-disabled={directory.state === 'loading'}
        onClick={() => {
          if (directory.state === 'loading') return;
          setDirectory({state:'loading'});
          setAttempt(n => n+1);
        }}>重新读取</button>}
    </div>
    {setup.pickers.map(picker => {
      const empty = picker.empty ?? '';
      const unlisted = picker.value !== empty && !picker.options.some(o => o.value === picker.value);
      return <label key={picker.name}>{picker.label}
        <select aria-label={picker.name} value={picker.value} disabled={picker.disabled} aria-describedby={picker.detail ? detailId : undefined}
          onFocus={picker.detail ? e => {
            const select = e.currentTarget;
            requestAnimationFrame(() => revealReceiverGroup(select));
          } : undefined}
          onChange={e => {
            const value = e.target.value;
            if (value !== empty && !picker.options.some(o => o.value === value)) return;
            const next = picker.choose(value);
            if (next && isButtonAction(next)) onChange(next);
          }}>
          <option value={empty} disabled={picker.placeholderDisabled}>{picker.placeholder}</option>
          {unlisted && <option disabled value={picker.value}>{picker.pending ? '已存选择（待核对）' : '已存选择（当前不可用）'}</option>}
          {picker.options.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
        {picker.detail && <small className="button-action-receiver" id={detailId}>{picker.detail}</small>}
      </label>;
    })}
  </>;
}
