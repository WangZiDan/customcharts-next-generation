export interface PublicationMenuOptions {
  name: string;
  startPageId: string;
  order: number;
}
export interface PublishedMenu {
  reportId: string;
  name: string;
  startPageId: string;
  order: number;
  publishedAt: string;
  pages: { id: string; name: string }[];
}
export interface PublicationIndex {
  menus: PublishedMenu[];
  canWork: boolean;
}
export const publishedHref = (reportId: string, pageId?: string) =>
  `/view/${encodeURIComponent(reportId)}${pageId ? `?page=${encodeURIComponent(pageId)}` : ""}`;
