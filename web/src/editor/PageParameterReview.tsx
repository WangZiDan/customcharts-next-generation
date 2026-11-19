import { useEffect, useState } from 'react';
import type { FieldRef } from '../../../shared/types.ts';
import { Button, Modal, toast } from '../ui.tsx';
import { useEditor } from './store.ts';
import { finishPageParameterChange, pageParameterLabel, pageParameterReviewCurrent, preparePageParameterChange, type PageParameterReview } from './page-parameter-change.ts';
import '../styles/chart-type-picker.css';

export function usePageParameterChange() {
  const [review, setReview] = useState<PageParameterReview | null>(null);
  return {
    request(next: FieldRef | undefined) {
      if (review) return;
      const proposal = preparePageParameterChange(next);
      if (!proposal) return;
      if (!proposal.requiresReview) { finishPageParameterChange(proposal, true); return; }
      setReview(proposal);
    },
    dialog: review && <ReceiverReview review={review} close={() => setReview(null)} />,
  };
}
function ReceiverReview({review, close}: {review:PageParameterReview; close:()=>void}) {
  const current = useEditor(s => pageParameterReviewCurrent(review, s));
  const [invalidated, setInvalidated] = useState(false);
  useEffect(() => { if (!current) setInvalidated(true); }, [current]);
  const stale = invalidated || !current;
  const cancel = () => { finishPageParameterChange(review, false); close(); };
  return <Modal title="更改本页受理字段" width={460} bodyClass="chart-conversion-review" onClose={cancel}
    footer={<><Button autoFocus onClick={cancel}>{stale ? '返回重新选择' : '取消'}</Button>
      {!stale && <Button variant="danger" onClick={() => {
        if (!finishPageParameterChange(review, true)) toast('页面或字段已变化，没有修改受理字段，请重新选择。');
        close();
      }}>仍然更改受理字段</Button>}</>}>
    {stale ? <p role="status">页面、选择或模型已更改。没有修改受理字段，请返回重新选择。</p> : <>
      <p>若其他看板已向本页传参，此更改可能影响它们的后续跳转。这里不查询或列出来源看板。</p>
      <section><h3>本页字段变更</h3>
        <p>原字段：{pageParameterLabel(review.model, review.page.acceptParameter)}</p>
        <p>新字段：{pageParameterLabel(review.model, review.next)}</p>
      </section>
      <p>{review.next
        ? '发布后，新发起的跳转会按新字段解释参数值。即使字段类型相同，筛选含义也可能改变。'
        : '发布后，本页不再受理跨看板参数，指向本页的参数跳转将不可用。'}</p>
      <p>仅修改当前草稿，可一步撤销。发布前已发布版本不变；重新发布后，已有跳转上下文会失效，需要从来源重新打开。固定筛选和数据权限始终生效。</p>
    </>}
  </Modal>;
}
