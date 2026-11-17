// 「导出」菜单：当前页导出图片，整份报表导出 PDF。编辑器和只读查看页共用。
import { useEffect, useRef, useState, type MouseEvent, type ReactNode } from 'react';
import { Download, FileImage, FileText } from 'lucide-react';
import type { ModelDoc, Page, ReportDoc } from '../../../shared/types.ts';
import { Dropdown, IconButton, MenuItem, toast } from '../ui.tsx';

interface Props {
  mode: 'draft' | 'published';
  reportId: string;
  name: string;
  model: ModelDoc;
  doc: ReportDoc;
  page: Page | undefined;
  /** 导出前要做的事（编辑器里是先把改动存下来） */
  before?: () => Promise<void>;
  renderTrigger?: (onClick: (event: MouseEvent) => void, busy: boolean) => ReactNode;
}

export function ExportMenu({ mode, reportId, name, model, doc, page, before, renderTrigger }: Props) {
  const alive=useRef(true), latestReport=useRef(reportId);latestReport.current=reportId;
  useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  const [busy, setBusy] = useState('');
  const running = useRef(false);

  const run = async (label: string, job: (m: typeof import('./capture.tsx')) => Promise<void>) => {
    if (running.current) return;
    running.current = true;
    setBusy(label);
    try {
      await before?.();
      await job(await import('./capture.tsx'));
      toast('已导出', 'success');
    } catch (e: any) {
      toast(`导出失败：${e?.message ?? e}`, 'error');
    } finally {
      running.current = false;
      setBusy('');
    }
  };
  const src = { mode, reportId, name, model, doc };

  return (
    <>
      <Dropdown
        align="right"
        trigger={({ onClick }) => renderTrigger ? renderTrigger(onClick, !!busy) : (
          <IconButton label="导出" onClick={onClick} disabled={!!busy}>
            <Download size={15} />
          </IconButton>
        )}
      >
        {(close) => (
          <div className="menu">
            <MenuItem
              icon={<FileImage size={14} />}
              disabled={!page || !!busy}
              onClick={() => {
                close();
                const el = document.querySelector('.canvas-wrap:not(.bare) .canvas-page') as HTMLElement | null;
                if (!el || !page) { toast('当前页面还未准备好，请稍后重试', 'error'); return; }
                void run('正在导出图片…', (m) => m.exportPagePng(el, page, src));
              }}
            >
              当前页图片（保留当前筛选）
            </MenuItem>
            <MenuItem
              icon={<FileText size={14} />}
              disabled={!!busy || !doc.pages.length}
              onClick={() => {
                close();
                void run('正在导出 PDF…', async (m) => {
                  const progress=(done:number,total:number)=>setBusy(done < total ? `正在导出第 ${done + 1} / ${total} 页…` : '正在生成 PDF…');
                  if (mode === 'published') await (await import('./button-pdf.ts')).exportPublishedPdf(reportId,()=>alive.current && latestReport.current===reportId,undefined,progress);
                  else await m.exportReportPdf(src,progress);
                });
              }}
            >
              整份 PDF（按已保存筛选）
            </MenuItem>
            <p className="muted" style={{ maxWidth: 280, padding: '8px 12px', margin: 0, fontSize: 12 }}>
              图片保留当前页面的切片器、联动与下钻状态。PDF 重新加载整份报表，使用已保存的报表、页面、组件筛选及切片器默认值，不包含当前临时交互筛选、跳转筛选或下钻状态。
            </p>
          </div>
        )}
      </Dropdown>
      {busy && (
        <div className="export-busy" role="status">
          <span className="spin-dot" />
          {busy}
        </div>
      )}
    </>
  );
}
