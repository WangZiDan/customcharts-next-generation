import { CircleHelp, X } from 'lucide-react';
import type { Visual } from '../../../shared/types.ts';
import { Button, Dropdown } from '../ui.tsx';
import { usedFields } from './describe.ts';
import { autoTitle, useHost } from './host.tsx';
import { brokenMeasuresOf } from '../../../shared/measure-health.ts';
import { hasRemovableMissingFields } from '../editor/actions.ts';

export function VisualExplanation({ visual }: { visual: Visual }) {
  const host = useHost();
  const fields = usedFields(host.model, visual);
  return <span data-nodrag><Dropdown align="right" width={340} trigger={({ onClick }) => <button type="button" className="visual-help-button" aria-label="图表说明" title="图表说明和统计口径" onClick={onClick}><CircleHelp size={14} /></button>}>
    {() => <div className="visual-explanation"><strong>{visual.format?.title?.text || autoTitle(host.model, visual) || '图表说明'}</strong>
      {visual.description && <p>{visual.description}</p>}
      {visual.type === 'radar' && <p>每个指标独立轴域（含0与负值），轴名显示范围；不同单位不可比较多边形面积。3–8个数值指标，最多12个比较类别（按类别顺序，非排名）。有缺失或非有限指标的类别不画，不补零；悬停保留原始指标格式。可点选类别筛选同页，不支持层级下钻。</p>}
      {visual.type === 'statusCard' && <p>按当前筛选后的原始指标值，从上到下采用首条符合的状态规则。区间包含两端。无有效观测时显示「无数据」，零值参与判断。</p>}
      {visual.type === 'progressCard' && <p>实际与目标必须采用相同业务单位，两个度量共同接收当前筛选和权限。差额为实际减目标，完成率为实际除目标；目标为零、负数或缺失时不计算完成率。负实际或超额的进度条限制在 0–100%，文字保留原值。不支持点击联动、下钻。</p>}
      {visual.type === 'trendKpi' && <p>按时间升序显示最近 120 个有记录的期间；变化对比前一有效期间，百分比以其绝对值为分母。缺失期间不补零；最新期间可能未结束。接收筛选，不支持点击联动、下钻或按钮动作。</p>}
      {visual.type === 'heatmap' && <p>点击一个单元格按 X、Y 两个类别联动筛选；不支持多选和层级下钻。空缺或无效数值不按零填充。前 N 按单元格排序。</p>}
      {fields.length > 0 && <><small className="muted">使用的字段和汇总方式</small>{fields.map((f, i) => <p key={i}><b>{f.label}</b><br />{f.text}</p>)}</>}
      {!visual.description && !fields.length && <p className="muted">作者还没有补充说明。</p>}
    </div>}
  </Dropdown></span>;
}

export function ActiveFilters({ visual }: { visual: Visual }) {
  const host = useHost();
  const filters = host.filtersFor(visual.id);
  return filters.length ? <div className="empty-filters"><span>正在起作用的筛选：</span>{filters.map((f) => <div key={f.key} title={f.from}><span>{f.from}：{f.text}</span>{f.clear ? <button type="button" aria-label={`去掉「${f.text}」`} onClick={f.clear}><X size={12} /></button> : <small>作者设置</small>}</div>)}</div> : null;
}

/** A field missing inside a measure cannot be fixed by removing chart fields; point to the measure instead. */
function MissingFieldGuide({ visual }: { visual: Visual }) {
  const host = useHost();
  const broken = brokenMeasuresOf(host.model, visual);
  const removable = hasRemovableMissingFields(visual, host.model);
  return <>
    {broken.map(({ measure, fields }) => <div key={measure.id} className="query-guide-item">
      <p title={`失效字段：${fields.map(f => f.column).join('、')}`}>{host.editMeasure ? '在指标中换成模型里的有效字段后即可恢复。' : '请联系报表作者修正该指标。'}</p>
      {host.editMeasure && <Button size="sm" onClick={() => host.editMeasure!(measure.id)}>编辑指标「{measure.name}」</Button>}
    </div>)}
    {(removable || !broken.length) && <p>原字段已被移除，需要重新选择字段。</p>}
    {removable && host.fixMissing && <Button size="sm" onClick={() => host.fixMissing!(visual)}>移除失效字段</Button>}
  </>;
}

export function QueryGuide({ visual, error, code, retry }: { visual: Visual; error: string; code?: string; retry: () => void }) {
  const host = useHost();
  return <div className="query-guide" data-nodrag><span>{error}</span>
    {code === 'no_relation' && <><p>这些字段所在的表还没有连线，请在模型视图建立关联。</p>{host.goto && <Button size="sm" onClick={() => host.goto!('model')}>去模型视图连线</Button>}</>}
    {code === 'missing_field' && <MissingFieldGuide visual={visual} />}
    {code === 'timeout' && <p>请缩小日期范围、增加筛选或减少分组字段后重试。</p>}
    {code === 'connect' && <><p>{host.editable ? '请检查数据库服务与连接设置。' : '请稍后重试，或联系报表作者检查数据源。'}</p>{host.goto && <Button size="sm" onClick={() => host.goto!('datasources')}>去数据源测试连接</Button>}</>}
    <Button size="sm" onClick={retry}>重试</Button>
  </div>;
}
