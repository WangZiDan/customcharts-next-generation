import { useCallback, useEffect, useState } from 'react';
import { Button, Modal, toast } from '../ui.tsx';
import { applyVisualDeletion, prepareVisualDeletion, removeLink, useEditor, visualDeletionIsCurrent, type VisualDeletionReview } from './store.ts';
import '../styles/chart-type-picker.css';

const staleMessage = '页面、选择或按钮已更改。没有删除任何组件，请重新选择。';

/** The toolbar, contextual menu and keyboard enter the same selection-scoped review. */
export function useVisualDeletion() {
  const [pending, setPending] = useState<VisualDeletionReview | null>(null);
  const request = useCallback(() => {
    const s = useEditor.getState();
    if (s.view !== 'report') return;
    if (s.selectedLinkId) { removeLink(s.selectedLinkId); return; }
    const review = prepareVisualDeletion(s.selectedIds);
    if (!review) return;
    if (!review.plan.affected.length) { applyVisualDeletion(review); return; }
    // The context-menu trigger disappears. Give the existing dialog a stable return target.
    const opener = document.activeElement;
    if (!opener || opener === document.body || opener.closest('.canvas-context'))
      document.querySelector<HTMLButtonElement>('[data-delete-selection]')?.focus();
    setPending(review);
  }, []);
  return {request, dialog: pending && <VisualDeletionDialog review={pending} close={() => setPending(null)} />};
}

function VisualDeletionDialog({review, close}: {review: VisualDeletionReview; close: () => void}) {
  const current = useEditor(s => visualDeletionIsCurrent(review, s));
  const [invalidated, setInvalidated] = useState(false);
  useEffect(() => { if (!current) setInvalidated(true); }, [current]);
  const stale = invalidated || !current;
  function finish() {
    if (stale || !applyVisualDeletion(review)) { close(); toast(staleMessage); return; }
    close();
    // The former target/selection may no longer be focusable. Offer immediate Undo.
    requestAnimationFrame(() => {
      if (document.activeElement === document.body) document.querySelector<HTMLButtonElement>('[data-editor-undo]')?.focus();
    });
  }
  return <Modal title="删除选中的组件" width={460} bodyClass="chart-conversion-review" onClose={close}
    footer={<>
      <Button autoFocus onClick={close}>{stale ? '返回重新选择' : '取消'}</Button>
      {!stale && <Button variant="danger" onClick={finish}>仍然删除</Button>}
    </>}>
    {stale ? <p role="status">{staleMessage}</p> : <>
      <p>将删除 {review.plan.ids.length} 个选中组件。下面的按钮会保留，但需要重新选择来源或目标；不会执行按钮，也不会改动已发布版本。</p>
      <section>
        <h3>受影响的本页按钮（{review.plan.affected.length}）</h3>
        <ul>{review.plan.affected.map(link => <li key={link.buttonId}>
          <strong>{link.label}</strong>
          <small>{link.kind === 'reportParameter' ? '跨看板参数：将失去来源切片器' : 'Excel 导出：将失去目标明细表'}「{link.sourceTitle}」。</small>
        </li>)}</ul>
      </section>
    </>}
  </Modal>;
}
