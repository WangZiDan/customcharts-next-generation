import { StyleTransfer } from './StyleTransfer.tsx';
import { useEffect, useState } from 'react';
import type { Visual } from '../../../shared/types.ts';
import { useAuth } from '../auth.tsx';
import { updateVisual } from './store.ts';
import { STYLE_TYPES, applyStyleTemplate, createStyleTemplate, readStyleTemplates, writeStyleTemplates } from './style-templates.ts';

export function StyleTemplatePanel({visual}:{visual:Visual}) {
  const {user}=useAuth();
  if(!STYLE_TYPES.includes(visual.type)) return null;
  return <Panel key={`${user?.id??'anonymous'}:${visual.id}`} visual={visual} userId={user?.id}/>;
}
function Panel({visual,userId}:{visual:Visual;userId?:string}) {
  const [templates,setTemplates]=useState(()=>readStyleTemplates(userId));
  const [name,setName]=useState(''); const [selected,setSelected]=useState(''); const [message,setMessage]=useState('');
  useEffect(()=>{const refresh=()=>setTemplates(readStyleTemplates(userId));window.addEventListener('storage',refresh);return()=>window.removeEventListener('storage',refresh);},[userId]);
  const compatible=templates.filter(p=>p.type===visual.type);
  const chosen=compatible.find(p=>p.id===selected);
  const save=()=>{
    const latest=readStyleTemplates(userId);
    if(latest.length>=20){setMessage('最多保存20个个人样式，请先删除不再使用的样式。');return;}
    const preset=createStyleTemplate(visual,name,crypto.randomUUID());
    if(!preset){setMessage('请输入1–40个字符的样式名称。');return;}
    const next=[...latest,preset];
    if(!writeStyleTemplates(userId,next)){setMessage('浏览器无法保存样式。设计未受影响，请检查本地存储设置。');return;}
    setTemplates(next);setSelected(preset.id);setName('');setMessage('个人样式已保存，仅在此浏览器当前账号可用。');
  };
  return <section className="personal-style-templates" aria-label="个人样式模板">
    <strong>个人样式模板</strong>
    <p>仅保存外观，不含标题、字段、数据或交互。仅适用同类型组件。</p>
    <label>样式名称<input className="input" aria-label="个人样式名称" value={name} maxLength={40} onChange={e=>setName(e.target.value)}/></label>
    <button type="button" disabled={!userId || !name.trim()} onClick={save}>保存当前样式</button>
    <label>已保存样式<select className="input" aria-label="已保存个人样式" value={chosen?.id??''} onChange={e=>setSelected(e.target.value)}><option value="">选择同类型样式</option>{compatible.map(p=><option key={p.id} value={p.id}>{p.name}</option>)}</select></label>
    <div className="row"><button type="button" disabled={!chosen} onClick={()=>{if(!chosen)return;updateVisual(visual.id,v=>{const format=applyStyleTemplate(v,chosen);if(format)v.format=format;});setMessage('样式已应用，可撤销；数据、位置和锁定状态保持不变。');}}>应用样式</button>
    <button type="button" disabled={!chosen} onClick={()=>{if(!chosen)return;const next=readStyleTemplates(userId).filter(p=>p.id!==chosen.id);if(!writeStyleTemplates(userId,next)){setMessage('浏览器无法保存删除操作。');return;}setTemplates(next);setSelected('');setMessage('个人样式已删除，已应用的组件不受影响。');}}>删除样式</button></div>
    <StyleTransfer userId={userId} chosen={chosen} onImported={(next,id)=>{setTemplates(next);setSelected(id);}}/>
    <span role="status">{message}</span>
  </section>;
}
