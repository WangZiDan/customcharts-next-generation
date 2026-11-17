import type { VisualData } from '../../../shared/types.ts';
import type { VisualFormat } from './defaults.ts';
import type { ChartTheme } from './theme.ts';
import { dimText, formatNumber } from './format.ts';
import { dimFilter, type PointSel } from './chartOption.ts';
import { rankedRows } from './ranking.ts';

export function RankingCard({data,fmt,theme,selected,onPoint}:{data:VisualData;fmt:VisualFormat;theme:ChartTheme;selected:Set<string>|null;onPoint?:(sel:PointSel,additive:boolean)=>void}) {
  const di=data.main.fields.findIndex(f=>f.role==='dim'), mi=data.main.fields.findIndex(f=>f.role==='measure');
  const items=rankedRows(data.main.rows,mi), field=data.main.fields[di];
  const fontSize=Number.isFinite(fmt.ranking.fontSize)?Math.min(32,Math.max(12,fmt.ranking.fontSize)):18;
  const accent=fmt.ranking.accent ?? theme.accent;
  return <div className="ranking-card" style={{height:'100%',display:'flex',flexDirection:'column',gap:8,color:theme.text}}>
    <div style={{fontSize:12,color:theme.text2}}>{fmt.ranking.direction==='asc'?'BOTTOM · 从低到高':'TOP · 从高到低'} · {data.main.fields[mi]?.label}</div>
    <div style={{flex:1,minHeight:0,overflow:'auto',display:'flex',flexDirection:'column',gap:6}}>
      {!items.length && <div role="status">没有可排名的数值（不补零）</div>}
      {items.map(({row,value,rank},i)=>{
        const category=row[di] ?? null, key=JSON.stringify([category]), active=selected?.has(key) ?? false;
        const label=dimText(category), formatted=formatNumber(value,data.main.fields[mi]?.format ?? {},false);
        return <button key={i} type="button" aria-label={`第${rank}名 ${label} ${formatted}`} aria-pressed={active} disabled={!onPoint || !field?.field}
          onClick={event=>onPoint?.({key,filters:[dimFilter(field!,category)]},event.ctrlKey||event.metaKey)}
          style={{display:'grid',gridTemplateColumns:'32px minmax(0,1fr) auto',alignItems:'center',gap:8,minHeight:48,flexShrink:0,padding:'8px 10px',textAlign:'left',border:`1px solid ${active?accent:theme.border}`,borderRadius:6,background:active?(theme.mode==='dark'?'#253349':'#eef4ff'):'transparent',color:theme.text,cursor:onPoint?'pointer':'default',opacity:selected?.size&&!active?0.5:1}}>
          <span style={{fontSize:14,fontWeight:700,color:accent}}>{rank}</span>
          <span style={{overflowWrap:'anywhere',fontSize:13}}>{label}</span>
          <strong style={{fontSize,fontVariantNumeric:'tabular-nums',overflowWrap:'anywhere',maxWidth:160}}>{formatted}</strong>
        </button>;
      })}
    </div>
    <div role="status" style={{fontSize:11,color:theme.text2}}>并列同名次（1,1,3），同值按类别升序{data.main.truncated?' · 已限界，边界并列可能截断':''}{items.length<data.main.rows.length?' · 缺失值未排位，不补零':''}</div>
  </div>;
}
