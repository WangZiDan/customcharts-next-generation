import type { ReportSummary } from "../../../shared/types.ts";
export type CatalogFilter = "all" | "draft" | "published" | "changed";
export function designableReports(rows: ReportSummary[], admin: boolean): ReportSummary[] {
  return rows.filter(r => admin || r.permissions?.some(a => a === "design" || a === "publish"));
}
export function selectCatalog(rows: ReportSummary[], query: string, filter: CatalogFilter, sort: string): ReportSummary[] {
  const needle = query.trim().toLocaleLowerCase();
  return rows.filter(r =>
    `${r.name} ${r.datasourceName}`.toLocaleLowerCase().includes(needle) &&
    (filter === "all" || filter === "draft" && !r.publishedAt || filter === "published" && !!r.publishedAt || filter === "changed" && r.publishedAt && r.dirty)
  ).sort((a,b)=>sort==="name"?a.name.localeCompare(b.name,"zh-CN"):b.updatedAt.localeCompare(a.updatedAt));
}
