import type { ReportSummary, User } from "../../../shared/types.ts";
import type { AccountAccess } from "../../../shared/account-access.ts";
export function selectMembers(users:User[],query:string,filter:string) {
  const q=query.trim().toLocaleLowerCase();
  return users.filter(u=>`${u.username} ${u.displayName}`.toLocaleLowerCase().includes(q)&&(filter==="all"||filter==="disabled"&&u.disabled||filter==="active"&&!u.disabled||filter==="admin"&&u.role==="editor"));
}
export function grantedBoards(data:AccountAccess) {
  return data.boards.filter(b=>data.user.role==="editor"||b.effective.length>0);
}
export function selectReleases(reports:ReportSummary[],query:string,filter:string) {
  return reports.filter(r=>r.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())&&(filter==="all"||filter==="live"&&!!r.publishedAt||filter==="changed"&&!!r.publishedAt&&r.dirty||filter==="draft"&&!r.publishedAt));
}
