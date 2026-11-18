import type { PublishedMenu } from '../../../shared/publications.ts';
export interface PortalPreferences { starred: string[]; recent: string[]; collapsed: boolean; compact: boolean }
export const preferenceKey = (userId: string) => `cc:portal:v1:${encodeURIComponent(userId)}`;
const ids = (value: unknown): string[] => Array.isArray(value) ? [...new Set(value.filter((id): id is string => typeof id === 'string' && id.length > 0 && id.length <= 200))].slice(0, 20) : [];
export function parsePreferences(raw: string | null): PortalPreferences {
  try {
    const value = JSON.parse(raw ?? '{}') ?? {};
    return { starred: ids(value.starred), recent: ids(value.recent), collapsed: value.collapsed === true, compact: value.compact !== false };
  } catch { return { starred: [], recent: [], collapsed: false, compact: true }; }
}
export function catalogEntries(menus: PublishedMenu[], saved: string[]): PublishedMenu[] {
  const catalog = new Map(menus.map(menu => [menu.reportId, menu]));
  return ids(saved).flatMap(id => catalog.has(id) ? [catalog.get(id)!] : []);
}
export function defaultDashboard(menus: PublishedMenu[], homeId?: string | null) {
  return menus.find(menu => menu.reportId === homeId) ?? menus[0];
}
export function dashboardOrder(
  menus: PublishedMenu[], prefs: PortalPreferences, defaultId?: string, currentId?: string,
): PublishedMenu[] {
  const catalog = new Map(menus.map(menu => [menu.reportId, menu]));
  const order = new Set([defaultId, currentId, ...prefs.starred, ...prefs.recent, ...catalog.keys()]);
  const result: PublishedMenu[] = [];
  for (const id of order) {
    const menu = id && catalog.get(id);
    if (menu) result.push(menu);
  }
  return result;
}
export function reconcilePreferences(prefs: PortalPreferences, menus: PublishedMenu[]): PortalPreferences {
  return { ...prefs, starred: catalogEntries(menus, prefs.starred).map(m => m.reportId), recent: catalogEntries(menus, prefs.recent).map(m => m.reportId) };
}
export const addRecent = (recent: string[], id: string) => ids([id, ...recent]);
export function searchCatalog(menus: PublishedMenu[], query: string): PublishedMenu[] {
  const needle = query.trim().toLocaleLowerCase();
  return menus.filter(m => `${m.name} ${m.pages.map(p => p.name).join(' ')}`.toLocaleLowerCase().includes(needle));
}
