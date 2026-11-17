// 把报表页面画成图片：当前页导出 PNG，整份报表导出 PDF（一页画布一页）。
// 这个文件连同画图的库只在点了「导出」之后才加载。
import { createRoot } from 'react-dom/client';
import { toCanvas } from 'html-to-image';
import type { ModelDoc, Page, ReportDoc } from '../../../shared/types.ts';
import { buildPdf, type PdfPage } from '../../../shared/pdf.ts';
import { ReportCanvas } from '../canvas/ReportCanvas.tsx';
import { themeOf } from '../visuals/theme.ts';
import { download, safeFileName, stamp } from './download.ts';
import { waitForExportReady } from './readiness.ts';

export interface ExportSource {
  mode: 'draft' | 'published';
  reportId: string;
  name: string;
  model: ModelDoc;
  doc: ReportDoc;
  exportContext?: string;
}

/** 编辑时画布上的把手、连接点、参考线这些不该出现在导出的图里 */
const SKIP = ['handle', 'link-dot', 'guide', 'marquee', 'vz-tools', 'vz-warn', 'vz-loading', 'drag-shield', 'link-hit'];

async function render(pageEl: HTMLElement, page: Page, background: string, pixelRatio: number): Promise<HTMLCanvasElement> {
  pageEl.classList.add('exporting');
  try {
    return await toCanvas(pageEl, {
      width: page.width,
      height: page.height,
      pixelRatio,
      backgroundColor: background,
      skipFonts: true,
      style: { transform: 'none' },
      filter: (node) => {
        const cl = (node as Element).classList;
        return !cl || !SKIP.some((c) => cl.contains(c));
      },
    });
  } finally {
    pageEl.classList.remove('exporting');
  }
}

const toBlob = (canvas: HTMLCanvasElement, type: string, quality?: number) =>
  new Promise<Blob>((resolve, reject) => canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('生成图片失败'))), type, quality));

/** Query failures and missing resources must not become a seemingly successful export. */
function inspectPage(el: HTMLElement | null, page: Page) {
  if (!el || !el.isConnected) return { ready: false };
  const error = el.querySelector('[data-export-state="error"], .query-guide, .error-box');
  if (error) return { ready: false, error: `「${page.name}」有图表查询或显示错误，请处理后重试` };
  const images = Array.from(el.querySelectorAll('img'));
  if (images.some((image) => image.complete && !image.naturalWidth))
    return { ready: false, error: `「${page.name}」有图片资源加载失败，请处理后重试` };
  return {
    ready: el.querySelectorAll('[data-export-state]').length === page.visuals.length &&
      !el.querySelector('[data-export-state="loading"], .vz-skeleton, .vz-loading') &&
      images.every((image) => image.complete) && document.fonts.status !== 'loading',
  };
}

async function waitForPage(el: () => HTMLElement | null, page: Page, failure?: () => string | null) {
  try {
    await waitForExportReady(() => {
      const error = failure?.();
      return error ? { ready: false, error } : inspectPage(el(), page);
    });
  } catch (error) {
    throw new Error(`「${page.name}」导出中止：${error instanceof Error ? error.message : String(error)}`);
  }
}

/** 当前页：直接照着画面上的样子画（切片器、联动选择都保留） */
export async function exportPagePng(pageEl: HTMLElement, page: Page, src: ExportSource): Promise<void> {
  const theme = themeOf(src.doc.theme);
  // 先让图表按两倍清晰度重画，等入场动画放完再拍；拍完恢复原样
  window.dispatchEvent(new CustomEvent('cc:hires', { detail: true }));
  let canvas: HTMLCanvasElement;
  try {
    await waitForPage(() => pageEl, page);
    canvas = await render(pageEl, page, page.background ?? theme.page, 2);
  } finally {
    window.dispatchEvent(new CustomEvent('cc:hires', { detail: false }));
  }
  download(await toBlob(canvas, 'image/png'), `${safeFileName(src.name)}-${safeFileName(page.name, '页面')}-${stamp()}.png`);
}

/** 在屏幕外把一页画出来，等数据都取回来、图表动画放完，再拍下来 */
async function renderOffscreen(src: ExportSource, page: Page, refreshToken = 0): Promise<HTMLCanvasElement> {
  const holder = document.createElement('div');
  holder.className = 'export-holder';
  holder.style.width = `${page.width}px`;
  holder.style.height = `${page.height}px`;
  document.body.appendChild(holder);
  let root: ReturnType<typeof createRoot> | undefined;
  let renderError: string | null = null;
  try {
    root = createRoot(holder, { onUncaughtError: () => { renderError = '页面渲染失败，未生成导出文件'; } });
    root.render(<ReportCanvas exportContext={src.exportContext} mode={src.mode} reportId={src.reportId} page={page} model={src.model} themeDef={src.doc.theme} reportFilters={src.doc.filters ?? []} refreshToken={refreshToken} bare />);
    await waitForPage(
      () => holder.querySelector<HTMLElement>('.canvas-page'),
      page,
      () => renderError,
    );
    const el = holder.querySelector('.canvas-page') as HTMLElement | null;
    if (!el) throw new Error(`「${page.name}」没有画出来`);
    return await render(el, page, page.background ?? themeOf(src.doc.theme).page, 2);
  } finally {
    try { root?.unmount(); } finally { holder.remove(); }
  }
}

/** PDF re-renders the saved report/page filters and saved slicer defaults, not temporary interactions. */
export async function exportReportPdf(src: ExportSource, onProgress?: (done: number, total: number) => void, guard?: { refreshToken: number; beforeDownload: () => Promise<void> }): Promise<void> {
  const pages: PdfPage[] = [];
  const total = src.doc.pages.length;
  if (!total) throw new Error("没有可导出的页面");
  for (let i = 0; i < total; i++) {
    onProgress?.(i, total);
    const page = src.doc.pages[i]!;
    const canvas = await renderOffscreen(src, page, guard?.refreshToken);
    const jpeg = new Uint8Array(await (await toBlob(canvas, 'image/jpeg', 0.92)).arrayBuffer());
    pages.push({ width: page.width, height: page.height, pxWidth: canvas.width, pxHeight: canvas.height, jpeg });
  }
  onProgress?.(total, total);
  const bytes = buildPdf(pages, src.name);
  await guard?.beforeDownload();
  download(bytes, `${safeFileName(src.name)}-${stamp()}.pdf`, 'application/pdf');
}
