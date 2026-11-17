import type { PublishedReport } from '../../../shared/types.ts';
import { isButtonAction } from '../../../shared/button-action.ts';
import type { VisualHost } from '../visuals/host.tsx';
import { api } from '../api.ts';
const running=new Set<string>();
let nonce=Date.now();
export function pdfAuthority(snapshot:PublishedReport, reportId:string, pageId?:string, visualId?:string):string {
  if(snapshot.id!==reportId || !snapshot.allowExport || !snapshot.exportContext || !/^[0-9a-f]{64}$/.test(snapshot.exportContext)) throw new Error('PDF 导出权限不可用，请重新打开看板');
  if (pageId !== undefined || visualId !== undefined) {
  const visual=snapshot.doc.pages.find(p=>p.id===pageId)?.visuals.find(v=>v.id===visualId);
  if(!visual || visual.type!=='actionButton' || !isButtonAction(visual.buttonAction) || visual.buttonAction.kind!=='exportPdf') throw new Error('当前授权页面中的 PDF 按钮已失效');
  }
  return JSON.stringify([snapshot.exportContext,snapshot.publishedAt,snapshot.model,snapshot.doc]);
}
/** Saved filters only: fresh scoped snapshot and client query nonce, never server-cache bypass. */
export async function exportPdfButton(host:VisualHost,visualId:string,isCurrent:()=>boolean):Promise<void> {
  if(host.mode!=='published' || host.editable || !host.canExport || !isCurrent()) throw new Error('仅已发布且有导出权限时可用');
  return exportPublishedPdf(host.reportId,isCurrent,{pageId:host.pageId,visualId});
}
export async function exportPublishedPdf(reportId:string,isCurrent:()=>boolean,button?:{pageId:string;visualId:string},onProgress?:(done:number,total:number)=>void):Promise<void> {
  if(!isCurrent()) throw new Error('页面已变化，已取消 PDF');
  if(running.has(reportId)) throw new Error('此看板已有 PDF 正在导出，请等待完成');
  running.add(reportId);
  try {
    const initial=await api.published(reportId);
    const authority=pdfAuthority(initial,reportId,button?.pageId,button?.visualId);
    if(!isCurrent()) throw new Error('页面或权限已变化，已取消 PDF');
    const {exportReportPdf}=await import('./capture.tsx');
    await exportReportPdf({mode:'published',reportId:initial.id,name:initial.name,model:initial.model,doc:initial.doc,exportContext:initial.exportContext},onProgress,{
      refreshToken:++nonce,
      beforeDownload:async()=>{
        if(!isCurrent()) throw new Error('页面或权限已变化，已取消 PDF');
        const current=await api.published(reportId);
        if(pdfAuthority(current,reportId,button?.pageId,button?.visualId)!==authority || !isCurrent()) throw new Error('发布版本、账号或权限已变化，已取消 PDF');
      },
    });
  } finally {running.delete(reportId);}
}
