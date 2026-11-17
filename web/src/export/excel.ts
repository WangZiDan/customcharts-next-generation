import { buttonExportContext } from './button-excel.ts';
// 把表格或矩阵导出成 Excel。
// 表格：按当前的筛选条件重新取一次全部的行（最多 10 万行），不只是画面上显示的那些。
// 矩阵：按画面上的样子导出（含小计、总计和合并的表头）。
import type { Cell, Visual, VisualData, QueryRequest } from '../../../shared/types.ts';
import { buildXlsx, colName, type XCell, type XSheet } from '../../../shared/xlsx.ts';
import { api } from '../api.ts';
import { toast } from '../ui.tsx';
import { autoTitle, interactionFilters, queryRequest, type VisualHost } from '../visuals/host.tsx';
import { download, safeFileName, stamp } from './download.ts';

const cell = (v: Cell | undefined): XCell => (typeof v === 'boolean' ? (v ? '是' : '否') : v);

async function tableSheet(host: VisualHost, visual: Visual, name: string, request?: QueryRequest): Promise<XSheet> {
  const { extra } = interactionFilters(host, visual.id);
  const full = await api.query(request ?? queryRequest(host, visual, extra, { exportRows: true }));
  const fields = full.main.fields;
  const rows: XCell[][] = [fields.map((f) => f.label), ...full.main.rows.map((r) => r.map(cell))];
  const sheet: XSheet = { name, rows, headerRows: 1, percentCols: fields.flatMap((f, i) => (f.format?.percent ? [i] : [])) };
  if (full.totals) {
    // 合计行只有数值列，按位置补回各自的列
    const total: XCell[] = fields.map(() => null);
    let m = 0;
    fields.forEach((f, i) => {
      if (f.role === 'measure') total[i] = cell(full.totals![m++]) ?? null;
    });
    const firstDim = fields.findIndex((f) => f.role === 'dim');
    if (firstDim >= 0) total[firstDim] = '合计';
    rows.push(total);
    sheet.boldRows = [rows.length - 1];
  }
  if (full.main.truncated) toast('数据超过 10 万行，只导出了前 10 万行', 'info');
  return sheet;
}

/** 把画面上的表（含合并单元格）读成一个方阵 */
function domSheet(table: HTMLTableElement, name: string): XSheet {
  const rows: XCell[][] = [];
  const merges: string[] = [];
  const taken = new Set<string>();
  const trs = [...table.querySelectorAll('tr')];
  trs.forEach((tr, ri) => {
    const row = (rows[ri] ??= []);
    let ci = 0;
    for (const cell of [...tr.children] as HTMLTableCellElement[]) {
      while (taken.has(`${ri}:${ci}`)) ci++;
      const cs = Math.max(1, cell.colSpan || 1);
      const rs = Math.max(1, cell.rowSpan || 1);
      const raw = cell.dataset.v;
      const text = (cell.textContent ?? '').trim();
      row[ci] = raw !== undefined && raw !== '' && Number.isFinite(Number(raw)) ? Number(raw) : text;
      for (let r = 0; r < rs; r++) for (let c = 0; c < cs; c++) if (r || c) taken.add(`${ri + r}:${ci + c}`);
      if (cs > 1 || rs > 1) merges.push(`${colName(ci)}${ri + 1}:${colName(ci + cs - 1)}${ri + rs}`);
      ci += cs;
    }
  });
  return { name, rows, headerRows: table.querySelectorAll('thead tr').length, merges };
}

export async function exportGrid(host: VisualHost, visual: Visual, _data: VisualData, body: HTMLElement | null): Promise<void> {
  const title = (visual.format?.title?.text as string | undefined) || autoTitle(host.model, visual) || (visual.type === 'matrix' ? '矩阵' : '表格');
  let sheet: XSheet;
  if (visual.type === 'matrix') {
    const table = body?.querySelector('table');
    if (!table) throw new Error('矩阵还没有画出来');
    sheet = domSheet(table as HTMLTableElement, title);
  } else {
    sheet = await tableSheet(host, visual, title);
  }
  const bytes = await buildXlsx(sheet);
  download(bytes, `${safeFileName(title)}-${stamp()}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  toast(`已导出 ${Math.max(0, sheet.rows.length - (sheet.headerRows ?? 0))} 行`, 'success');
}

/** Shared table query/writer; unlike matrix export this never reads DOM or fake preview rows. */
export async function exportTableButton(host: VisualHost, targetId: string, isCurrent: () => boolean): Promise<void> {
  const { target, request } = buttonExportContext(host, targetId);
  if (!isCurrent()) throw new Error('导出上下文已变化，请重试');
  const title = typeof target.format?.title?.text === 'string' && target.format.title.text || autoTitle(host.model, target) || '表格';
  const sheet = await tableSheet(host, target, title, request);
  if (!isCurrent()) throw new Error('页面、筛选或权限已变化，已取消下载');
  const bytes = await buildXlsx(sheet);
  if (!isCurrent()) throw new Error('页面、筛选或权限已变化，已取消下载');
  download(bytes, `${safeFileName(title)}-${stamp()}.xlsx`, 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
  toast(`已导出 ${Math.max(0, sheet.rows.length - (sheet.headerRows ?? 0))} 行`, 'success');
}
