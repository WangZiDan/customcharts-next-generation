import type { VisualHost } from '../visuals/host.tsx';
import { interactionFilters, queryRequest } from '../visuals/host.tsx';

/** A button can refer only to a detail table already present in this scoped page.
 * The API independently checks published snapshot/export/row/field permissions. */
export function buttonExportContext(host: VisualHost, targetId: string) {
  if (host.editable || host.mode !== 'published' || !host.canExport) throw new Error('仅已发布查看页中有导出权限的用户可以下载');
  const target = host.exportTable?.(targetId);
  if (!target || target.type !== 'table' || !target.wells.columns?.length) throw new Error('当前页的目标明细表不可用');
  const { extra, drill } = interactionFilters(host, target.id);
  const request = queryRequest(host, target, extra, { exportRows: true, drill });
  return { target, request, key: JSON.stringify([request, target.wells, target.filters, target.sort, target.topN]) };
}
