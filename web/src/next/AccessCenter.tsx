import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ArrowUpRight, KeyRound, Search, ShieldCheck, UserPlus } from "lucide-react";
import type { ReportSummary, User } from "../../../shared/types.ts";
import type { AccountAccess } from "../../../shared/account-access.ts";
import { api } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { useListLoad } from "../list-load.ts";
import { Button, Spinner, confirmDialog, toast } from "../ui.tsx";
import { UserDialog, ROLE_LABEL } from "../pages/Users.tsx";
import { AccountPermissionsDialog } from "../pages/AccountPermissions.tsx";
import { accessApi, AccessGroups } from "../pages/Access.tsx";
import { selectMembers, grantedBoards, selectReleases } from "./access-center.ts";
import { fmtTime } from "../pages/Home.tsx";

/** Admin-only composition. All edits continue through the original validated API/forms. */
export function AccessCenter() {
  const { user } = useAuth();
  const [tab,setTab] = useState("members");
  if(user?.role !== "editor") return <div className="next-empty">仅管理员可访问协作管理。</div>;
  return <div className="next-page next-access"><div className="next-eyebrow">TRUST & COLLABORATION</div><header className="next-library-head"><div><h1>协作与交付<span>Access</span></h1><p>先确认谁能访问，再把经过审阅的分析交付给团队。</p></div><ShieldCheck size={32}/></header><nav className="next-collection-tabs" aria-label="协作管理分区">{[["members","成员与权限"],["groups","授权组"],["releases","发布管理"]].map(([v,label])=><button key={v} aria-pressed={tab===v} className={tab===v?"active":""} onClick={()=>setTab(v)}>{label}</button>)}</nav>{tab==="members"?<Members/>:tab==="groups"?<section className="next-access-panel"><h2>让团队继承一致的权限</h2><p className="next-access-caption">批量授权与个人授权共同生效。删除个人授权不会取消从授权组继承的权限。</p><AccessGroups/></section>:<Releases/>}</div>;
}
function Members() {
  const { user:me } = useAuth();
  const {data,loading,error,load} = useListLoad<User>();
  const [query,setQuery] = useState(""), [filter,setFilter] = useState("all"), [selected,setSelected] = useState<string|null>(null);
  const [dialog,setDialog] = useState<{user:User|null;mode:"edit"|"password"}|null>(null);
  const [permissions,setPermissions] = useState(false), [revision,setRevision] = useState(0);
  const refresh=()=>load(api.users);
  useEffect(()=>{void refresh();},[]);
  const rows=selectMembers(data??[],query,filter);
  const current=rows.find(u=>u.id===selected)??rows[0];
  const remove=async(u:User)=>{
    if(!await confirmDialog({title:`删除账号「${u.displayName}」？`,body:"删除后此账号无法登录，关联授权将被移除。建议优先使用停用以保留账号。",okText:"删除账号",danger:true}))return;
    try{await api.deleteUser(u.id);setSelected(null);await refresh();}catch(e){toast(e instanceof Error?e.message:"删除失败","error");}
  };
  return <><div className="next-access-metrics">{[["全部成员",data?.length],["正常账号",data?.filter(u=>!u.disabled).length],["管理员",data?.filter(u=>u.role==="editor").length],["已停用",data?.filter(u=>u.disabled).length]].map(([label,n])=><div key={label}><span>{label}</span><strong>{n??"—"}</strong></div>)}</div><div className="next-collection-controls"><div className="next-search"><Search size={16}/><input aria-label="搜索成员" placeholder="搜索姓名或用户名…" value={query} onChange={e=>setQuery(e.target.value)}/></div><select aria-label="筛选成员状态" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">全部成员</option><option value="active">正常账号</option><option value="disabled">已停用</option><option value="admin">管理员</option></select><Button variant="primary" icon={<UserPlus size={15}/>} onClick={()=>setDialog({user:null,mode:"edit"})}>添加账号</Button></div>{error&&<div className="next-error" role="alert">{error} · 列表可能不是最新<Button onClick={()=>void refresh()}>重试</Button></div>}{!data&&loading?<Spinner/>:<div className="next-access-grid"><section className="next-member-directory" aria-label="成员目录">{rows.map(u=><button key={u.id} className={current?.id===u.id?"selected":""} aria-pressed={current?.id===u.id} onClick={()=>setSelected(u.id)}><span className="next-member-avatar">{(u.displayName||u.username).slice(0,1)}</span><span><strong>{u.displayName||u.username}{u.id===me?.id&&" · 我"}</strong><small>@{u.username} · {ROLE_LABEL[u.role]}</small></span><span className={`next-status ${u.disabled?"draft":"published"}`}>{u.disabled?"停用":"正常"}</span></button>)}{!rows.length&&<div className="next-empty">没有匹配的成员</div>}</section>{current?<section className="next-member-detail"><header><div><div className="next-eyebrow">MEMBER PROFILE</div><h2>{current.displayName||current.username}</h2><p>@{current.username} · {ROLE_LABEL[current.role]}</p></div><Button onClick={()=>setDialog({user:current,mode:"edit"})}>编辑账号</Button></header>{current.disabled&&<p className="next-access-warning">此账号已停用，不能登录。以下授权配置会保留，但不表示当前可以访问。</p>}<div className="next-member-actions"><Button variant="primary" icon={<ShieldCheck size={14}/>} onClick={()=>setPermissions(true)}>配置看板权限</Button><Button icon={<KeyRound size={14}/>} onClick={()=>setDialog({user:current,mode:"password"})}>重置密码</Button></div><MemberGrants key={`${current.id}-${revision}`} user={current}/><footer><span>创建于 {fmtTime(current.createdAt)}</span><Button disabled={current.id===me?.id} onClick={()=>void remove(current)}>删除账号</Button></footer></section>:<div className="next-empty">选择成员查看授权范围</div>}</div>}{dialog&&<UserDialog {...dialog} onClose={()=>setDialog(null)} onSaved={()=>{setDialog(null);setRevision(r=>r+1);void refresh();}}/>}{permissions&&current&&<AccountPermissionsDialog initialUserId={current.id} onClose={()=>{setPermissions(false);setRevision(r=>r+1);void refresh();}}/>}</>;
}
function MemberGrants({user}:{user:User}) {
  const [data,setData]=useState<AccountAccess|null>(null),[error,setError]=useState(""),[attempt,setAttempt]=useState(0);
  useEffect(()=>{let live=true;setData(null);setError("");accessApi.account(user.id).then(d=>{if(live)setData(d);},e=>{if(live)setError(e.message);});return()=>{live=false;};},[user.id,attempt]);
  if(error)return <div className="next-error" role="alert">授权读取失败：{error}<Button onClick={()=>setAttempt(n=>n+1)}>重试</Button></div>;
  if(!data)return <Spinner/>;
  const boards=grantedBoards(data);
  return <><div className="next-grants-heading"><h3>实际授权范围</h3><span>{boards.length} 份看板</span></div><p className="next-access-caption">{user.role==="editor"?"管理员拥有全部看板的管理权，无需逐份授权。":"同时展示个人直接授权与授权组继承的有效权限。"}页面、字段与行级限制请在权限配置中检查。</p><div className="next-grant-list">{boards.map(b=><article key={b.reportId}><div><strong>{b.name}</strong><small>{b.publishedAt?"已发布":"尚未发布"}{data.homeReportId===b.reportId?" · 默认看板":""}{b.limited?" · 已限制数据范围":""}</small>{!!b.groupNames.length&&<small>继承自：{b.groupNames.join("、")}</small>}</div><div>{([["view","查看"],["design","设计"],["publish","发布"],["export","导出"]] as const).filter(([a])=>user.role==="editor"||b.effective.includes(a)).map(([a,label])=><span key={a} title={b.inherited.includes(a)?"来自授权组":"个人授权"}>{label}</span>)}</div></article>)}{!boards.length&&<p className="next-access-caption">尚未授予任何看板权限。使用「配置看板权限」为此账号选择看板和操作。</p>}</div></>;
}
function Releases() {
  const {data,error,loading,load}=useListLoad<ReportSummary>();
  const [query,setQuery]=useState(""),[filter,setFilter]=useState("all"),[permissions,setPermissions]=useState<string|null>(null),[busy,setBusy]=useState<string|null>(null);
  const refresh=()=>load(api.reports);
  useEffect(()=>{void refresh();},[]);
  const withdraw=async(r:ReportSummary)=>{
    if(!await confirmDialog({title:`撤回「${r.name}」的发布？`,body:"团队将无法查看已发布版本。设计草稿和来源数据不会删除；可在设计器中重新审阅后发布。",okText:"撤回发布",danger:true}))return;
    setBusy(r.id);try{await api.unpublish(r.id);window.dispatchEvent(new Event("cc:publications"));await refresh();toast("发布已撤回","success");}catch(e){toast(e instanceof Error?e.message:"撤回失败","error");}finally{setBusy(null);}
  };
  const rows=selectReleases(data??[],query,filter);
  return <section><div className="next-release-guide"><div><span>01</span><strong>审阅草稿</strong><p>在设计器检查图表、模型与页面。</p></div><div><span>02</span><strong>确认授权</strong><p>检查受众与数据范围，避免过度共享。</p></div><div><span>03</span><strong>发布快照</strong><p>设计器内确认发布，后续编辑不自动上线。</p></div></div><div className="next-collection-controls"><div className="next-search"><Search size={16}/><input aria-label="搜索发布看板" placeholder="搜索看板名称…" value={query} onChange={e=>setQuery(e.target.value)}/></div><select aria-label="筛选发布状态" value={filter} onChange={e=>setFilter(e.target.value)}><option value="all">全部看板</option><option value="live">已发布</option><option value="changed">待发布更改</option><option value="draft">未发布</option></select><Button loading={loading} onClick={()=>void refresh()}>刷新</Button></div>{error&&<div className="next-error" role="alert">{error} · 请刷新后重试</div>}{!data&&loading&&<Spinner/>}<div className="next-release-list">{rows.map(r=><article key={r.id}><div className="next-release-title"><span className={`next-status ${r.publishedAt?"published":"draft"}`}>{r.publishedAt?r.dirty?"待发布更改":"已同步发布":"草稿"}</span><h3>{r.name}</h3><p>{r.pageCount} 页 · {r.visualCount} 个视觉对象 · {r.datasourceName}</p></div><div className="next-release-state"><span>{r.publishedAt?`发布于 ${fmtTime(r.publishedAt)}`:"从未发布"}</span><small>{r.visibility==="all"?"发布可见性：全部账号":"发布可见性：指定账号"} · 最终访问仍受权限限制</small></div><div className="next-release-actions"><Link to={`/edit/${r.id}`}>审阅与发布<ArrowUpRight size={14}/></Link><Button size="sm" onClick={()=>setPermissions(r.id)}>授权范围</Button>{r.publishedAt&&<><Link to={`/view/${r.id}`}>查看发布版</Link><Button size="sm" disabled={busy!==null} loading={busy===r.id} onClick={()=>void withdraw(r)}>撤回</Button></>}</div></article>)}</div>{data&&!rows.length&&<div className="next-empty">没有符合条件的看板</div>}{permissions&&<AccountPermissionsDialog reportId={permissions} onClose={()=>setPermissions(null)}/>}</section>;
}
