import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ArrowUpRight, ChartNoAxesCombined, Copy, Database, Ellipsis, Eye, Grid2X2, List, Plus, Search, Settings2, ShieldCheck, Trash2 } from "lucide-react";
import type { ReportFull, ReportSummary } from "../../../shared/types.ts";
import { api } from "../api.ts";
import { useAuth } from "../auth.tsx";
import { useListLoad } from "../list-load.ts";
import { Button, Dropdown, IconButton, MenuItem, Spinner, confirmDialog, toast } from "../ui.tsx";
import { DataSourcesPanel } from "../pages/DataSources.tsx";
import { AccessCenter } from "./AccessCenter.tsx";
import { AccountPermissionsDialog } from "../pages/AccountPermissions.tsx";
import { NewReportDialog, fmtTime } from "../pages/Home.tsx";

import { DataLibrary } from "./DataLibrary.tsx";

import { designableReports, selectCatalog, type CatalogFilter as Filter } from "./catalog.ts";
export function NextWorkspace() {
  const { user } = useAuth();
  const [params] = useSearchParams();
  const section = params.get("section");
  if(section === "catalog") return <DataLibrary/>;
  if(section === "sources" && user?.role === "editor") return <div className="next-page next-management"><div className="next-eyebrow">DATA FOUNDATION</div><div className="next-management-intro"><Database size={27}/><p>连接、检查、复用。数据库连接与系统数据集保持分离，业务数据始终由来源系统维护。</p></div><DataSourcesPanel/></div>;
  if(section === "users" && user?.role === "editor") return <AccessCenter/>;
  return <StudioLibrary/>;
}
function StudioLibrary() {
  const { user } = useAuth();
  const editor = user?.role === "editor";
  const { data, error, loading, load } = useListLoad<ReportSummary>();
  const [query, setQuery] = useState(""), [filter, setFilter] = useState<Filter>("all"), [sort,setSort] = useState("recent");
  const [layout,setLayout] = useState<"grid"|"list">("grid"), [creating,setCreating] = useState(false);
  const [access,setAccess] = useState<ReportFull|null>(null);
  const refresh = () => load(async()=>designableReports(await api.reports(), editor));
  useEffect(()=>{void refresh();},[]);
  const counts = useMemo(()=>({all:data?.length??0,draft:data?.filter(r=>!r.publishedAt).length??0,published:data?.filter(r=>!!r.publishedAt).length??0,changed:data?.filter(r=>r.publishedAt&&r.dirty).length??0}),[data]);
  const rows = useMemo(()=>selectCatalog(data??[],query,filter,sort),[data,query,filter,sort]);
  const mutate = async(r:ReportSummary,action:"duplicate"|"delete") => {
    if(action==="delete" && !(await confirmDialog({title:`删除「${r.name}」？`,body:"会删除设计和模型，并撤回已发布看板。来源数据库不受影响。",okText:"删除",danger:true}))) return;
    try {if(action==="delete") await api.deleteReport(r.id); else await api.duplicateReport(r.id); window.dispatchEvent(new Event("cc:publications")); await refresh();}
    catch(e){toast(e instanceof Error?e.message:"操作失败","error");}
  };
  return <div className="next-page next-studio-library">
    <div className="next-eyebrow">MAKE DATA MEAN SOMETHING</div>
    <header className="next-library-head"><div><h1>设计空间<span>Studio</span></h1><p>从模型到图表，再到一个值得分享的分析视图。</p></div>{editor&&<Button variant="primary" icon={<Plus size={17}/>} onClick={()=>setCreating(true)}>创建看板</Button>}</header>
    <nav className="next-collection-tabs" aria-label="按设计状态筛选">{([["all","全部资产"],["draft","草稿"],["published","已发布"],["changed","待发布更改"]] as const).map(([value,label])=><button key={value} aria-pressed={filter===value} className={filter===value?"active":""} onClick={()=>setFilter(value)}>{label}<span>{counts[value]}</span></button>)}</nav>
    <div className="next-collection-controls"><div className="next-search"><Search size={16}/><input aria-label="搜索设计资产" placeholder="搜索名称或数据源…" value={query} onChange={e=>setQuery(e.target.value)}/></div><div className="next-collection-tools"><select aria-label="排序方式" value={sort} onChange={e=>setSort(e.target.value)}><option value="recent">最近更新</option><option value="name">按名称</option></select><div className="next-view-switch"><button aria-label="卡片视图" aria-pressed={layout==="grid"} onClick={()=>setLayout("grid")}><Grid2X2 size={16}/></button><button aria-label="列表视图" aria-pressed={layout==="list"} onClick={()=>setLayout("list")}><List size={17}/></button></div></div></div>
    {error&&<div className="next-error" role="alert"><span>加载失败：{error}{data?"；保留上次列表。":""}</span><Button loading={loading} onClick={()=>void refresh()}>重试</Button></div>}
    {!data&&loading&&<div className="next-empty"><Spinner/><p>正在读取设计资产…</p></div>}
    {data&&!rows.length&&<div className="next-empty"><ChartNoAxesCombined size={34}/><h3>{data.length?"没有匹配的设计":"让第一个看板开始工作"}</h3><p>{data.length?"更换筛选条件，找到需要的内容。":"使用真实的数据源创建模型，再拖入图表和指标。"}</p>{data.length?<Button onClick={()=>{setQuery("");setFilter("all");}}>重置筛选</Button>:editor?<Button variant="primary" onClick={()=>setCreating(true)}>创建看板</Button>:null}</div>}
    <div className={`next-asset-collection ${layout==="list"?"is-list":""}`}>{rows.map(r=>{
      const design=editor||r.permissions?.includes("design");
      const destination=design?`/edit/${r.id}`:`/view/${r.id}?review=1`;
      return <article className="next-asset" key={r.id}>
        <div className="next-asset-symbol"><ChartNoAxesCombined size={27}/><span>{r.pageCount} 页</span></div>
        <div className="next-asset-body"><div className="next-asset-top"><span className={`next-status ${r.dirty&&r.publishedAt?"changed":r.publishedAt?"published":"draft"}`}>{r.publishedAt?r.dirty?"待发布更改":"已发布":"草稿"}</span>{editor&&<Dropdown align="right" trigger={({onClick})=><IconButton label={`管理${r.name}`} onClick={onClick}><Ellipsis size={17}/></IconButton>}>{close=><div className="menu"><MenuItem icon={<ShieldCheck size={15}/>} onClick={()=>{close();void api.report(r.id).then(setAccess,e=>toast(e.message,"error"));}}>设置权限</MenuItem><MenuItem icon={<Copy size={15}/>} onClick={()=>{close();void mutate(r,"duplicate");}}>复制设计</MenuItem><MenuItem danger icon={<Trash2 size={15}/>} onClick={()=>{close();void mutate(r,"delete");}}>删除</MenuItem></div>}</Dropdown>}</div><Link className="next-asset-title" to={destination}>{r.name}<ArrowUpRight size={17}/></Link><p><Database size={13}/>{r.datasourceName||"使用已授权的数据模型"}</p><div className="next-asset-meta"><span>{r.visualCount} 个视觉对象</span><span>{fmtTime(r.updatedAt)}</span></div></div>
        <footer className="next-asset-actions"><Link to={destination}><Settings2 size={14}/>{design?"打开设计":"预发布审阅"}</Link>{r.publishedAt&&<Link to={`/view/${r.id}`}><Eye size={14}/>查看发布版</Link>}</footer>
      </article>;
    })}</div>
    <div className="next-bottom-note">{rows.length} / {data?.length??0} 份设计 · 草稿编辑不自动发布 · 权限以服务端实时判定为准</div>
    {creating&&<NewReportDialog onClose={()=>setCreating(false)}/>}
    {access&&<AccountPermissionsDialog reportId={access.id} onClose={()=>setAccess(null)}/>}
  </div>;
}
