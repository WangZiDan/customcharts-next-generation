import {useEffect,useRef,useState} from 'react';
import {Modal,Button} from '../ui.tsx';
import {download} from '../export/download.ts';
import {readStyleTemplates,writeStyleTemplates,type StyleTemplate} from './style-templates.ts';
import {appendImportedStyle,parseStyleFile,serializeStyleFile,STYLE_FILE_LIMIT,type PortableStyle} from './style-transfer.ts';
export function StyleTransfer({userId,chosen,onImported}:{userId?:string;chosen?:StyleTemplate;onImported(templates:StyleTemplate[],id:string):void}) {
 const [pending,setPending]=useState<PortableStyle|null>(null),[message,setMessage]=useState(''),[loading,setLoading]=useState(false);
 const request=useRef(0),alive=useRef(true);useEffect(()=>{alive.current=true;return()=>{alive.current=false;request.current++;};},[]);
 const accept=()=>{
  if(!pending||!userId)return;
  try{const id=crypto.randomUUID(),next=appendImportedStyle(readStyleTemplates(userId),pending,id);
   if(!writeStyleTemplates(userId,next))throw Error('浏览器无法保存导入。现有模板和看板未改变。');
   onImported(next,id);setPending(null);setMessage('已新增个人样式，未覆盖旧模板，也未应用到组件。请选中同类型组件后应用。');
  }catch(e){setMessage(e instanceof Error?e.message:'导入失败');}
 };
 return <div className="style-transfer">
  <div className="row"><button type="button" disabled={!userId||!chosen} onClick={()=>{if(!chosen)return;try{download(new Blob([serializeStyleFile(chosen)],{type:'application/json'}),'customcharts-personal-style.json');setMessage('已导出一个纯样式，不含本地ID、字段或业务数据。');}catch(e){setMessage(e instanceof Error?e.message:'导出失败');}}}>导出选中样式</button></div>
  <label>导入纯样式 JSON（最大8 KiB）<input aria-label="导入个人样式文件" type="file" accept=".json,application/json" disabled={!userId||loading} onChange={async e=>{
   const file=e.currentTarget.files?.[0];e.currentTarget.value='';const ticket=++request.current;setPending(null);setMessage('');if(!file)return;
   setLoading(true);try{if(file.size>STYLE_FILE_LIMIT)throw Error('样式文件不能超过8 KiB。');const raw=await file.text();const item=parseStyleFile(raw);if(alive.current&&ticket===request.current)setPending(item);}catch(error){if(alive.current&&ticket===request.current)setMessage(error instanceof Error?error.message:'读取样式失败');}finally{if(alive.current&&ticket===request.current)setLoading(false);}
  }}/></label>
  <p>单个纯样式交换，不是完整组件或企业共享。导入前检查，只新增，不覆盖。</p>
  <span role="status">{loading?'正在检查文件…':message}</span>
  {pending&&<Modal title="检查待导入的纯样式" onClose={()=>setPending(null)} footer={<><Button onClick={()=>setPending(null)}>取消</Button><Button variant="primary" onClick={accept}>确认新增个人样式</Button></>}>
   {message&&<p role="alert">{message}</p>}
   <p><strong>{pending.name}</strong> · {pending.type}</p><p>以下仅为外观预览与属性清单，无业务数据。不会自动应用到当前组件。</p>
   <div aria-label="纯样式示意预览" style={{padding:pending.format.padding??12,background:pending.format.background?.show?pending.format.background?.color:undefined,border:pending.format.border?.show?`${pending.format.border.width??1}px solid ${pending.format.border.color??'#cccccc'}`:undefined,borderRadius:pending.format.border?.radius,color:pending.format.card?.color??pending.format.title?.color,fontSize:Math.min(36,pending.format.card?.fontSize??pending.format.title?.fontSize??16)}}>Aa · 123 <small>样式示意</small></div>
   <pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',maxHeight:220,overflow:'auto'}} aria-label="待导入样式属性">{JSON.stringify(pending.format,null,2)}</pre>
  </Modal>}
 </div>;
}
