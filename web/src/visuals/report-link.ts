import { api } from '../api.ts';
import type { VisualHost } from './host.tsx';
/** No names/filters/URL input. Normal target reader fetch still rechecks its own ACL. */
export async function followReportLink(host: VisualHost, target: string, isCurrent: () => boolean) {
  if (host.mode !== 'published' || host.editable || !host.gotoReport || !/^[a-zA-Z0-9_-]{1,200}$/.test(target) || target === host.reportId) throw new Error('仅发布阅读可跳转到其他已授权看板');
  try {
    const report = await api.published(target);
    if (!isCurrent() || report.id !== target || !report.publishedAt || !report.doc.pages.length) throw new Error('unavailable');
    host.gotoReport(target);
  } catch { throw new Error('目标看板当前不可用或没有访问权限'); }
}
