import type { Page, Visual } from '../../../shared/types.ts';

/** Optional editor metadata only. Invalid/singleton IDs never alter legacy selection. */
export function groupOf(visuals: Visual[], id: string): string | null {
  const value = visuals.find(v => v.id === id)?.groupId;
  return typeof value === 'string' && value.length > 0 && value.length <= 128 && visuals.filter(v => v.groupId === value).length > 1 ? value : null;
}
export function expandGroups(page: Pick<Page, 'visuals'> | undefined, ids: string[]): string[] {
  if (!page) return [];
  const picked = new Set(ids), groups = new Set(ids.map(id => groupOf(page.visuals,id)).filter(Boolean));
  return page.visuals.filter(v => picked.has(v.id) || !!groupOf(page.visuals,v.id) && groups.has(v.groupId!)).map(v => v.id);
}
export function toggleGroup(page: Pick<Page, 'visuals'>, ids: string[], id: string): string[] {
  const members = expandGroups(page,[id]);
  return ids.includes(id) ? ids.filter(x => !members.includes(x)) : expandGroups(page,[...ids,id]);
}
export function hasGroups(visuals: Visual[]): boolean { return visuals.some(v => groupOf(visuals,v.id)); }

/** Copied groups get a fresh identity; partial singleton copies become independent. */
export function remapGroups(sources: Visual[], copies: Visual[], createId: () => string): void {
  const ids = new Map<string,string>();
  sources.forEach((source,index) => {
    const copy = copies[index]; if (!copy) return;
    const group = groupOf(sources,source.id);
    if (!group) { delete copy.groupId; return; }
    if (!ids.has(group)) ids.set(group,createId());
    copy.groupId = ids.get(group)!;
  });
}

/** Every grouped member must receive the same translation, with unchanged size. */
export function validGroupMove(visuals: Visual[], changes: {id:string;x:number;y:number;w?:number;h?:number}[]): boolean {
  const byId = new Map(changes.map(c => [c.id,c]));
  for (const v of visuals) {
    const c = byId.get(v.id), group = groupOf(visuals,v.id);
    if (!c || !group) continue;
    for (const member of visuals.filter(x => x.groupId === group)) {
      const m = byId.get(member.id);
      if (!m || m.x-member.x !== c.x-v.x || m.y-member.y !== c.y-v.y || (m.w !== undefined && m.w !== member.w) || (m.h !== undefined && m.h !== member.h)) return false;
    }
  }
  return true;
}
