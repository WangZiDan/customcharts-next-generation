import {useEffect,useRef,useState} from 'react';
import {devicePresets,devicePreviewHref} from './device-preview.ts';
import '../styles/device-preview.css';
export function DevicePreview({reportId,pageId,onClose}:{reportId:string;pageId?:string;onClose():void}) {
 const [preset,setPreset]=useState<string>('desktop'),[revision,setRevision]=useState(0);
 const selected=devicePresets.find(p=>p.id===preset) ?? devicePresets[0];
 const dialog=useRef<HTMLDialogElement>(null),frame=useRef<HTMLIFrameElement>(null);
 const opener=useRef(document.activeElement),close=useRef(onClose);close.current=onClose;
 const removeFrameKey=useRef<()=>void>(()=>{});
 useEffect(()=>{
  dialog.current?.showModal();
  return ()=>{removeFrameKey.current();if(opener.current instanceof HTMLElement && opener.current.isConnected)opener.current.focus();};
 },[]);
 return <dialog className="device-preview-dialog" ref={dialog} aria-labelledby="device-preview-title" onCancel={e=>{e.preventDefault();close.current();}}>
  <header><div><h2 id="device-preview-title">预览已保存版本</h2><p>不自动保存，不发布或下载。真实 CSS 视口，超出窗口时滚动查看，不是设备硬件仿真。</p></div><button type="button" onClick={onClose} aria-label="关闭设备预览">关闭</button></header>
  <div className="device-preview-tools"><label>设备视口 <select aria-label="设备视口" value={preset} onChange={e=>setPreset(e.target.value)}>{devicePresets.map(p=><option key={p.id} value={p.id}>{p.label} · {p.width} × {p.height}</option>)}</select></label><button type="button" onClick={()=>setRevision(r=>r+1)}>重新读取已保存版本</button><output aria-live="polite">{selected.width} × {selected.height} CSS px</output></div>
  <div className="device-preview-scroll" tabIndex={0} aria-label="设备预览滚动区域">
   <iframe key={revision} ref={frame} title="已保存设计设备预览" src={devicePreviewHref(reportId,pageId)} width={selected.width} height={selected.height} style={{width:selected.width,height:selected.height}} sandbox="allow-scripts allow-same-origin" onLoad={()=>{
    removeFrameKey.current();const win=frame.current?.contentWindow;
    const key=(e:KeyboardEvent)=>{if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();close.current();}};
    win?.addEventListener('keydown',key);removeFrameKey.current=()=>win?.removeEventListener('keydown',key);
   }}/>
  </div>
 </dialog>;
}
