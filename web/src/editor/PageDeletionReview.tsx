import { useEffect, useState } from 'react';
import { Button, Modal } from '../ui.tsx';
import { useEditor } from './store.ts';
import { finishPageDeletion, pageDeletionCurrent, preparePageDeletion, type PageDeletionReview } from './page-deletion.ts';
export function usePageDeletion() {
  const [review,setReview] = useState<PageDeletionReview | null>(null);
  return {request(id:string) {
    if (review) return;
    const next = preparePageDeletion(id); if (!next) return;
    if (!next.page.visuals.length && !next.affected.length) { finishPageDeletion(next,true); return; }
    setReview(next);
  }, dialog:review && <Review review={review} close={() => setReview(null)} />};
}
function Review({review,close}:{review:PageDeletionReview;close:()=>void}) {
  const current=useEditor(s=>pageDeletionCurrent(review,s));
  const [invalidated,setInvalidated]=useState(false);
  useEffect(()=>{if(!current)setInvalidated(true);},[current]);
  const stale=invalidated||!current;
  const cancel=()=>{finishPageDeletion(review,false);close();};
  return <Modal title={`删除「${review.page.name}」？`} width={460} onClose={cancel} footer={<>
    <Button autoFocus onClick={cancel}>{stale?'返回重新选择':'取消'}</Button>
    {!stale && <Button variant="danger" onClick={()=>{finishPageDeletion(review,true);close();}}>删除</Button>}
  </>}>
    {stale?<p role="status">页面或模型已变化，没有删除页面。请返回重新选择。</p>:<>
      <p>这一页上的 {review.page.visuals.length} 个视觉对象会一起删除。可以用撤销恢复。</p>
      {review.affected.length>0 && <><p>以下保留页面中的按钮将失去跳转目标：</p><ul>{review.affected.map((a,i)=><li key={i}>{a.page}：{a.label}</li>)}</ul><p>按钮不会自动改指其他页面。仅修改当前草稿，发布前已发布版本不变。</p></>}
    </>}
  </Modal>;
}
