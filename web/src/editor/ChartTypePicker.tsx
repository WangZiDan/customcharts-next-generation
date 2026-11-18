import { useEffect, useState } from 'react';
import type { ModelDoc, Visual, VisualType, WellItem } from '../../../shared/types.ts';
import { AGG_LABELS, GRAIN_LABELS, VISUAL_LABELS, VISUAL_WELLS, defaultAgg, isDimItem } from '../../../shared/visuals.ts';
import { Button, Modal } from '../ui.tsx';
import { needsConversionReview } from './chart-conversion.ts';
import { COMPONENT_TYPES } from './component-library.ts';
import { applyChartTypeChange, chartTypeReviewCurrent, columnOf, prepareChartTypeChange, useEditor, type ChartTypeReview } from './store.ts';
import '../styles/chart-type-picker.css';

function bindingText(model: ModelDoc, source: VisualType, key: string, item: WellItem) {
  const well = VISUAL_WELLS[source].find(w => w.key === key);
  const hit = item.kind === 'column' ? columnOf(model, item.field) : undefined;
  const measure = item.kind === 'measure' ? model.measures.find(m => m.id === item.measureId) : undefined;
  const name = item.label || measure?.name || hit?.column.label || item.field?.column || '已失效的绑定';
  const aggregation = item.agg && item.agg !== 'none' ? item.agg : hit ? defaultAgg(hit.column) : undefined;
  const mode = item.kind === 'measure' ? '模型指标' : well && isDimItem(item, well) ?
    (item.grain && item.grain !== 'raw' ? GRAIN_LABELS[item.grain] : '分组') : aggregation ? AGG_LABELS[aggregation] : '';
  const raw = item.field ? `${item.field.table}.${item.field.column}` : item.measureId && (measure?.name !== name ? measure?.name || item.measureId : item.measureId);
  return {name, detail: [well?.label ?? key, mode, raw].filter(Boolean).join(' · ')};
}

const staleMessage = '当前对象、字段或关联按钮已更改。此次切换未应用，请重新选择目标类型。';

export function ChartTypePicker({visual, model}: {visual: Visual; model: ModelDoc}) {
  const [pending, setPending] = useState<ChartTypeReview | null>(null);
  const [notice, setNotice] = useState('');
  const [invalidated, setInvalidated] = useState(false);
  // Invalidate promptly if a reviewed button disappears from the authorized page; never keep showing its old name.
  const changed = useEditor(s => !!pending && (pending.source !== visual || pending.model !== model || !chartTypeReviewCurrent(pending, s)));
  const stale = invalidated || changed;
  const hintId = 'chart-type-hint-' + visual.id;
  // Once the reviewed state changed, undoing back to the same object must not revive the old dialog.
  useEffect(() => { if (changed) setInvalidated(true); }, [changed]);
  function choose(target: VisualType) {
    setNotice('');
    setInvalidated(false);
    const review = prepareChartTypeChange(visual.id, target);
    if (!review) return;
    if (needsConversionReview(review.plan)) setPending(review);
    else if (!applyChartTypeChange(review)) setNotice(staleMessage);
  }
  function finish(apply: boolean) {
    if (pending && (stale || (apply && !applyChartTypeChange(pending)))) setNotice(staleMessage);
    setPending(null);
  }
  const lost = pending?.plan.dropped.map(({wellKey, item}) =>
    ({id: item.id, ...bindingText(pending.model, pending.source.type, wellKey, item)})) ?? [];
  const reference = (id: string) => lost.find(b => b.id === id)?.name ?? `已失效的绑定（${id}）`;
  return <>
    <label className="component-type-select">
      更改当前类型
      <select aria-label="更改当前类型" aria-describedby={hintId} value={visual.type} onChange={e => {
        e.currentTarget.focus();
        choose(e.currentTarget.value as VisualType);
      }}>
        {COMPONENT_TYPES.map(type => <option key={type} value={type}>{VISUAL_LABELS[type]}</option>)}
      </select>
      <small id={hintId} aria-live="polite">{notice || (visual.type === 'slicer' || visual.type === 'table'
        ? '保留能适配的字段；移除配置或影响本页按钮前会请你确认。'
        : '保留能适配的字段；移除绑定或排序设置前会请你确认。')}</small>
    </label>
    {pending && <Modal title="更改图表类型" width={460} onClose={() => finish(false)} bodyClass="chart-conversion-review"
      footer={<>
        <Button autoFocus onClick={() => finish(false)}>{stale ? '返回重新选择' : '取消'}</Button>
        {!stale && <Button variant="primary" onClick={() => finish(true)}>仍然更改</Button>}
      </>}>
      {stale ? <p role="status">{staleMessage}</p> : <>
        <p>从「{VISUAL_LABELS[pending.source.type]}」改为「{VISUAL_LABELS[pending.plan.target]}」，{pending.plan.affectedButtons.length
          ? '请核对以下影响。不会自动改写按钮配置。' : '将移除以下内容。'}源数据不会改变。</p>
        {lost.length > 0 && <section>
          <h3>移除的字段绑定（{lost.length}）</h3>
          <ul>{lost.map((b, index) => <li key={index}><strong>{b.name}</strong><small>{b.detail}</small></li>)}</ul>
        </section>}
        {(pending.plan.clearSort || pending.plan.clearTopN) && <section>
          <h3>同时清除的设置</h3>
          <ul>
            {pending.plan.clearSort && pending.source.sort && <li>排序：{reference(pending.source.sort.itemId)}（{pending.source.sort.dir === 'desc' ? '降序' : '升序'}）</li>}
            {pending.plan.clearTopN && pending.source.topN && <li>{pending.source.topN.dir === 'bottom' ? '后' : '前'} {pending.source.topN.n} 项：{reference(pending.source.topN.itemId)}</li>}
          </ul>
        </section>}
        {pending.plan.affectedButtons.length > 0 && <section>
          <h3>受影响的本页按钮（{pending.plan.affectedButtons.length}）</h3>
          <ul>{pending.plan.affectedButtons.map(button => <li key={button.id}>
            <strong>{button.label}</strong><small>{button.kind === 'reportParameter'
              ? '跨看板参数：这个对象不再是来源切片器，请为按钮改选来源。'
              : 'Excel 导出：这个对象不再是目标明细表，请为按钮改选明细表。'}</small>
          </li>)}</ul>
        </section>}
      </>}
    </Modal>}
  </>;
}
