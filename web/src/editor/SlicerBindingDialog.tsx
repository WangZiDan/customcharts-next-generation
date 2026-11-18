import { useEffect, useState } from 'react';
import { Button, Modal, toast } from '../ui.tsx';
import { bindingLabel } from './slicer-binding.ts';
import { finishSlicerBinding, slicerBindingIsCurrent, useEditor, type SlicerBindingReview } from './store.ts';
import '../styles/chart-type-picker.css';

export function SlicerBindingDialog() {
  const review = useEditor(s => s.pendingSlicerBinding);
  return review ? <Review key={review.source.id} review={review} /> : null;
}
function Review({review}: {review: SlicerBindingReview}) {
  const current = useEditor(s => slicerBindingIsCurrent(review, s));
  const [invalidated, setInvalidated] = useState(false);
  useEffect(() => { if (!current) setInvalidated(true); }, [current]);
  const stale = invalidated || !current;
  const close = () => { finishSlicerBinding(review, false); };
  return <Modal title="更改参数来源字段" width={460} bodyClass="chart-conversion-review" onClose={close}
    footer={<><Button autoFocus onClick={close}>{stale ? '返回重新选择' : '取消'}</Button>
      {!stale && <Button variant="danger" onClick={() => {
        if (!finishSlicerBinding(review, true)) { toast('页面或绑定已变化，请重新选择。'); return; }
        requestAnimationFrame(() => {
          if (document.activeElement === document.body) document.querySelector<HTMLButtonElement>('[data-editor-undo]')?.focus();
        });
      }}>仍然更改字段</Button>}</>}>
    {stale ? <p role="status">页面、选择或按钮已更改。没有修改来源字段，请返回重新选择。</p> : <>
      <p>这些本页按钮使用此切片器传递跨看板参数。更换字段可能改变参数含义，移除字段或改变类型可能使按钮不可用。</p>
      <section><h3>字段变更</h3><p>原字段：{bindingLabel(review.source, review.model)}</p><p>新字段：{bindingLabel(review.proposed, review.model)}</p></section>
      <section><h3>受影响的本页按钮（{review.affected.length}）</h3><ul>{review.affected.map(button => <li key={button.id}><strong>{button.label}</strong></li>)}</ul></section>
      <p>确认后请重新检查按钮的目标和参数。仅修改当前草稿，不执行按钮、不更改目标看板或已发布版本，可一步撤销。</p>
    </>}
  </Modal>;
}
