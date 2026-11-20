import { waterfallSteps } from './waterfall.ts';
import { bubbleDiameter, bubbleRoom } from './bubble-size.ts';
// 把查询结果 + 格式设置 变成 ECharts 的配置。所有图表类型都在这里。
import type { Cell, FilterDef, ResultField, Visual, VisualData } from '../../../shared/types.ts';
import type { VisualFormat } from './defaults.ts';
import { BLANK, dimText, formatNumber } from './format.ts';
import { colorAt, inkOn, mix, rgba, type ChartTheme } from './theme.ts';

export interface PointSel {
  key: string;
  filters: FilterDef[];
}

export interface SeriesInfo {
  name: string;
  color: string;
}

export interface CategoryPoint {
  name: string;
  legendName: string;
  sel: PointSel;
}

export interface ChartBuild {
  categoryPoints?: CategoryPoint[];
  option: any | null;
  /** 给格式面板「数据颜色」用：当前图里有哪些系列/类别 */
  series: SeriesInfo[];
  /** 没法画的时候给用户的提示 */
  hint?: string;
}

export const FONT = "'Segoe UI Variable Text','Segoe UI','Microsoft YaHei UI','PingFang SC',system-ui,sans-serif";

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
const num = (v: Cell | undefined): number | null => (typeof v === 'number' && Number.isFinite(v) ? v : null);
const textW = (s: string, fontSize: number) => {
  let w = 0;
  for (const ch of s) w += ch.charCodeAt(0) > 255 ? 1 : 0.58;
  return w * fontSize;
};
const compareCell = (a: Cell, b: Cell) => {
  if (a === b) return 0;
  if (a === null) return 1;
  if (b === null) return -1;
  if (typeof a === 'number' && typeof b === 'number') return a - b;
  return String(a) < String(b) ? -1 : 1;
};

export function dimFilter(f: ResultField, v: Cell): FilterDef {
  return { id: `sel:${f.key}`, field: f.field!, grain: f.grain, op: v === null ? 'isNull' : 'in', values: v === null ? [] : [v] };
}

/** Visible group controls keep degenerate (equal-value) boxes selectable without inventing height. */
export function boxplotSelections(data: VisualData): {label:string;n:number;sel:PointSel}[] {
  const field=data.main.fields[0];
  if(!field?.field || data.main.fields.length!==8)return [];
  return data.main.rows.filter(row=>typeof row[6]==='number' && row[6]>0 && row.slice(1,6).every(v=>typeof v==='number' && Number.isFinite(v))).map(row=>({label:dimText(row[0]!),n:row[6] as number,sel:{key:JSON.stringify(row[0]),filters:[dimFilter(field,row[0]!)]}}));
}

interface Size {
  w: number;
  h: number;
}

export function buildChart(visual: Visual, fmt: VisualFormat, data: VisualData, theme: ChartTheme, selected: Set<string> | null, size: Size): ChartBuild {
  const fields = data.main.fields;
  const rows = data.main.rows;
  const idx = (role: 'dim' | 'measure', ...wells: string[]) => fields.flatMap((f, i) => (f.role === role && wells.includes(f.well) ? [i] : []));
  const fade = (key: string | null) => (selected && selected.size && (key === null || !selected.has(key)) ? 0.28 : 1);
  const custom = fmt.colors.series ?? {};

  const tooltipBase = {
    confine: true,
    backgroundColor: theme.mode === 'dark' ? '#2a2a28' : '#ffffff',
    borderColor: theme.border,
    borderWidth: 1,
    padding: [8, 11],
    textStyle: { color: theme.text, fontSize: 12, fontFamily: FONT },
    extraCssText: 'box-shadow:0 8px 24px rgba(0,0,0,.16);border-radius:8px;max-width:340px;',
  };
  const tipHead = (s: string) => `<div style="font-weight:600;margin-bottom:5px;max-width:300px;white-space:normal">${esc(s)}</div>`;
  const tipRow = (color: string | null, name: string, value: string) =>
    `<div style="display:flex;align-items:center;gap:8px;line-height:20px">` +
    (color ? `<span style="width:8px;height:8px;border-radius:2px;background:${color};flex:none"></span>` : '') +
    `<span style="flex:1;color:${theme.text2};overflow:hidden;text-overflow:ellipsis;max-width:200px">${esc(name)}</span>` +
    `<b style="font-variant-numeric:tabular-nums;margin-left:12px">${esc(value)}</b></div>`;

  const base = {
    backgroundColor: 'transparent',
    textStyle: { fontFamily: FONT, color: theme.text2 },
    animationDuration: 380,
    animationDurationUpdate: 260,
    animationEasing: 'cubicOut',
  };

  const legendOf = (names: string[], force = false) => {
    const p = fmt.legend.position;
    const show = fmt.legend.show && (force || names.length > 1);
    const vertical = p === 'left' || p === 'right';
    const fs = fmt.legend.fontSize;
    const longest = Math.min(170, Math.max(0, ...names.map((n) => textW(n, fs))) + 10) + 28;
    const space = !show ? { top: 0, right: 0, bottom: 0, left: 0 } : { top: p === 'top' ? fs + 16 : 0, bottom: p === 'bottom' ? fs + 16 : 0, left: p === 'left' ? longest + 8 : 0, right: p === 'right' ? longest + 8 : 0 };
    const pos =
      p === 'bottom'
        ? { bottom: 0, left: 'center', top: 'auto', right: 'auto' }
        : p === 'left'
          ? { left: 0, top: 'middle', right: 'auto', bottom: 'auto' }
          : p === 'right'
            ? { right: 0, top: 'middle', left: 'auto', bottom: 'auto' }
            : { top: 0, left: 0, right: 'auto', bottom: 'auto' };
    return {
      space,
      option: {
        show,
        // 项目不多时不需要翻页控件
        type: names.length > (vertical ? 10 : 6) ? 'scroll' : 'plain',
        orient: vertical ? 'vertical' : 'horizontal',
        ...pos,
        padding: 0,
        icon: 'roundRect',
        itemWidth: 10,
        itemHeight: 10,
        itemGap: vertical ? 9 : 16,
        textStyle: { color: theme.text2, fontSize: fs, width: vertical ? longest - 28 : undefined, overflow: 'truncate' },
        inactiveColor: theme.axis,
        pageIconColor: theme.text2,
        pageIconInactiveColor: theme.axis,
        pageIconSize: 10,
        pageTextStyle: { color: theme.muted, fontSize: 11 },
      },
    };
  };

  /** 按图里最大的数定一个统一的单位，轴上的刻度才整齐 */
  const axisFmt = (field: ResultField | undefined, unit: string, decimals: number | null, maxAbs: number) => {
    const f = { ...(field?.format ?? {}) };
    if (!f.percent) {
      f.unit = (unit === 'auto' ? (f.unit && f.unit !== 'auto' ? f.unit : maxAbs >= 1e8 ? 'yi' : maxAbs >= 1e5 ? 'wan' : 'none') : unit) as any;
    }
    if (decimals !== null && decimals !== undefined) f.decimals = decimals;
    else if (f.decimals !== undefined && f.decimals !== null && f.unit !== 'none' && !f.percent) f.decimals = null;
    return (v: number) => formatNumber(v, f, false);
  };
  const labelFmt = (field: ResultField | undefined) => {
    const f = { ...(field?.format ?? {}) };
    if (!f.percent && fmt.labels.unit !== 'auto') f.unit = fmt.labels.unit as any;
    if (fmt.labels.decimals !== null && fmt.labels.decimals !== undefined) {
      f.decimals = fmt.labels.decimals;
      // 明确指定了小数位：自动缩写单位后也按它来
      if (!f.percent && f.unit === undefined) f.unit = 'auto';
    }
    return (v: number) => formatNumber(v, f, true);
  };
  const valueFmt = (field: ResultField | undefined) => (v: number | null) => (v === null ? '—' : formatNumber(v, field?.format ?? {}, false));

  switch (visual.type) {
    case 'pie':
    case 'donut':
      return pie();
    case 'funnel':
      return funnel();
    case 'treemap':
      return treemap();
    case 'heatmap':
      return heatmap();
    case 'boxplot':
      return boxplot();
    case 'sankey':
      return sankey();
    case 'waterfall':
      return waterfall();
    case 'radar':
      return radar();
    case 'bubble':
      return scatter(true);
    case 'scatter':
      return scatter();
    case 'gauge':
      return gauge();
    default:
      return cartesian();
  }

  function boxplot(): ChartBuild {
    if(fields.length!==8 || !rows.length)return {option:null,series:[],hint:'请配置原始数值字段；当前没有可统计的样本'};
    const valid=rows.filter(r=>typeof r[6]==='number' && r[6]>0 && r.slice(1,6).every(v=>typeof v==='number' && Number.isFinite(v)));
    if(!valid.length)return {option:null,series:[],hint:'没有有效原始样本（缺失不补零）'};
    const color=custom['分布']??colorAt(theme.colors,0);
    const items=valid.map(row=>({value:row.slice(1,6),stats:row,sel:fields[0]!.field?{key:JSON.stringify(row[0]),filters:[dimFilter(fields[0]!,row[0]!)]}:undefined}));
    return {series:[{name:'分布',color}],option:{...base,
      grid:{left:16,right:20,top:20,bottom:24,outerBoundsMode:'same',outerBoundsContain:'all'},
      xAxis:{type:'category',data:valid.map(r=>dimText(r[0]!)),axisLabel:{color:theme.text2,overflow:'truncate',width:100}},
      yAxis:{type:'value',scale:true,axisLabel:{color:theme.text2,formatter:valueFmt(fields[1])},splitLine:{lineStyle:{color:theme.border}}},
      tooltip:{...tooltipBase,trigger:'item',formatter:(p:any)=>tipHead(dimText(p.data.stats[0]))+p.data.stats.slice(1).map((v:number,i:number)=>tipRow(null,fields[i+1]!.label,valueFmt(fields[i+1])(v))).join('')},
      series:[{type:'boxplot',name:'分布',boxWidth:[8,Number.isFinite(fmt.boxplot.width)?Math.max(10,Math.min(80,fmt.boxplot.width)):40],data:items,itemStyle:{color:rgba(color,.2),borderColor:color,borderWidth:Number.isFinite(fmt.boxplot.borderWidth)?Math.max(1,Math.min(5,fmt.boxplot.borderWidth)):2}}]}};
  }

  function sankey(): ChartBuild {
    const x=idx('dim','x'),y=idx('dim','y'),m=idx('measure','values');
    const empty=(hint:string):ChartBuild=>({option:null,series:[],hint});
    if(x.length!==1 || y.length!==1 || m.length!==1) return empty('请绑定来源、目标类别及正数权重');
    if(rows.length>100) return empty('最多100组，请缩小筛选范围');
    const nodes=new Map<string,any>(),links:any[]=[];
    const key=(stage:number,v:Cell)=>JSON.stringify([stage,typeof v,v]);
    for(const row of rows){
      const a=row[x[0]!]!,b=row[y[0]!]!,weight=num(row[m[0]!]);
      if(a==null || b==null || weight===null || weight<=0) continue;
      const source=key(0,a),target=key(1,b);
      for(const [name,value,depth] of [[source,a,0],[target,b,1]] as const){
        if(!nodes.has(name)) nodes.set(name,{name,display:dimText(value),depth,itemStyle:{color:custom[name]??colorAt(theme.colors,nodes.size)},label:{position:depth===0?'right':'left'}});
      }
      const sel={key:JSON.stringify([source,target]),filters:[dimFilter(fields[x[0]!]!,a),dimFilter(fields[y[0]!]!,b)]};
      links.push({source,target,value:weight,sel,display:`${dimText(a)} → ${dimText(b)}`,lineStyle:{opacity:Math.max(.1,Math.min(.9,fmt.sankey.opacity))*fade(sel.key)}});
    }
    if(!links.length) return empty('没有可显示的正数权重（缺失/非正值不补零）');
    if(!Number.isFinite(links.reduce((sum,l)=>sum+l.value,0))) return empty('权重总和溢出，请缩小范围');
    if(nodes.size>40) return empty('两阶段合计最多40个节点，请筛选缩小范围；不显示不完整图形');
    const bound=(v:number,min:number,max:number)=>Number.isFinite(v)?Math.max(min,Math.min(max,v)):min;
    return {series:[...nodes.values()].map(n=>({name:n.name,color:n.itemStyle.color})),option:{...base,
      tooltip:{...tooltipBase,trigger:'item',formatter:(p:any)=>p.dataType==='edge'?tipHead(p.data.display)+tipRow(null,fields[m[0]!]!.label,valueFmt(fields[m[0]!])(p.data.value)):tipHead((p.data.depth===0?'来源：':'目标：')+p.data.display)},
      series:[{type:'sankey',left:12,right:12,top:12,bottom:12,layoutIterations:0,draggable:false,
        nodeWidth:bound(fmt.sankey.nodeWidth,8,40),nodeGap:Math.min(bound(fmt.sankey.nodeGap,4,30),Math.max(1,(size.h-24)/Math.max(2,nodes.size))),
        label:{color:theme.text,fontSize:12,formatter:(p:any)=>p.data.display,width:Math.max(40,Math.min(140,size.w/3)),overflow:'truncate'},
        lineStyle:{color:'source',curveness:.5},data:[...nodes.values()],links,emphasis:{focus:'adjacency'}}]}};
  }

  function waterfall(): ChartBuild {
    const di = idx('dim', 'axis'), mi = idx('measure', 'values');
    if (di.length !== 1 || mi.length !== 1) return { option: null, series: [], hint: '瀑布图需要1个有序类别和1个数值变化度量' };
    const calc = waterfallSteps(rows.map(row => row[mi[0]!]), data.main.truncated);
    if (!calc.steps.some(Boolean)) return { option: null, series: [], hint: rows.length ? '首个变化值缺失或超出范围，无法从0累计（不补零）' : '没有符合条件的数据' };
    const names = rows.map(row => dimText(row[di[0]!] ?? null));
    const colors = ['增加', '减少', '总计'].map((name,i) => custom[name] ?? colorAt(theme.colors,i));
    const items: any[] = calc.steps.flatMap((step,i) => step ? [{ name: names[i], value: [i, step.start, step.end, step.delta], total: false, sel: { key: JSON.stringify([rows[i]![di[0]!] ?? null]), filters: [dimFilter(fields[di[0]!]!, rows[i]![di[0]!] ?? null)] }, itemStyle: {color: colors[step.delta < 0 ? 1 : 0], opacity: fade(JSON.stringify([rows[i]![di[0]!] ?? null]))} }] : []);
    if (calc.complete) { names.push('总计'); items.push({ name: '总计', total: true, value: [names.length-1,0,calc.total,calc.total], itemStyle: { color: colors[2] } }); }
    const spanValues = items.flatMap(item => [item.value[1],item.value[2]]);
    if (!Number.isFinite(Math.max(...spanValues)-Math.min(...spanValues))) return {option:null,series:[],hint:'累计范围超出数值范围，无法绘制'};
    const fraction = Number.isFinite(fmt.waterfall.barWidth) ? Math.min(.9,Math.max(.2,fmt.waterfall.barWidth)) : .6;
    return { series: ['增加','减少','总计'].map((name,i)=>({name,color:colors[i]!})), option: {
      ...base,
      grid: { left: 20, right: 24, top: 20, bottom: 30, outerBoundsMode: 'same', outerBoundsContain: 'all' },
      xAxis: { type:'category', data:names, axisLabel:{color:theme.text2, width:90, overflow:'truncate'}, axisLine:{lineStyle:{color:theme.border}} },
      yAxis: { type:'value', axisLabel:{color:theme.text2,formatter:valueFmt(fields[mi[0]!])}, splitLine:{lineStyle:{color:theme.border}} },
      tooltip: { ...tooltipBase, trigger:'item', formatter:(p:any) => tipHead(p.name ?? '') + tipRow(null,p.data?.total ? '总计' : fields[mi[0]!]!.label,valueFmt(fields[mi[0]!])(p.data?.value?.[3] ?? null)) + (p.data?.total ? '' : tipRow(null,'起点 → 终点',valueFmt(fields[mi[0]!])(p.data?.value?.[1] ?? null)+' → '+valueFmt(fields[mi[0]!])(p.data?.value?.[2] ?? null))) },
      series:[{type:'custom',coordinateSystem:'cartesian2d',clip:true,encode:{x:0,y:[1,2]},data:items,
        renderItem:(_params:any,api:any) => {
          const from=api.coord([api.value(0),api.value(1)]), to=api.coord([api.value(0),api.value(2)]);
          const width=Math.max(1,Math.abs(api.size([1,0])[0])*fraction);
          // Real interval geometry works across zero; a zero delta is a one-pixel line.
          return {type:'rect',shape:{x:from[0]-width/2,y:Math.min(from[1],to[1]),width,height:Math.max(1,Math.abs(from[1]-to[1]))},style:{fill:api.visual('color'),opacity:api.visual('opacity')}};
        }}],
    } };
  }

  function radar(): ChartBuild {
    const di = idx('dim', 'axis'), mi = idx('measure', 'values');
    const empty = (hint: string): ChartBuild => ({ option: null, series: [], hint });
    if (di.length > 1 || mi.length < 3 || mi.length > 8) return empty('雷达图需要3–8个数值指标，比较类别可选');
    const complete = rows.slice(0, 12).filter(row => mi.every(i => typeof row[i] === 'number' && Number.isFinite(row[i])));
    if (!complete.length) return empty(rows.length ? '没有指标完整的类别；缺失值不补零' : '没有符合条件的数据');
    const names = complete.map(row => di.length ? dimText(row[di[0]!] ?? null) : '汇总');
    const legend = legendOf(names);
    const width = size.w - legend.space.left - legend.space.right;
    const height = size.h - legend.space.top - legend.space.bottom;
    const radius = Math.min((width - 220) / 2, (height - 90) / 2);
    if (!Number.isFinite(radius) || radius < 30) return empty('雷达图空间不足，请增大图表');
    const indicator = mi.map(i => {
      const values = complete.map(row => row[i] as number), min = Math.min(0, ...values), rawMax = Math.max(0, ...values), max = rawMax === min ? min + 1 : rawMax;
      const label = fields[i]!.label, short = label.length > 14 ? label.slice(0, 13) + '…' : label;
      return { name: short + '\n' + valueFmt(fields[i])(min) + '–' + valueFmt(fields[i])(max), min, max };
    });
    if (indicator.some(axis => !Number.isFinite(axis.max - axis.min))) return empty('指标范围超出数值范围，无法绘制雷达图');
    const bound = (n: number, fallback: number, min: number, max: number) => Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : fallback;
    const items = complete.map((row, index) => {
      const name = names[index]!, color = custom[name] ?? colorAt(theme.colors, index);
      const sel = di.length ? { key: JSON.stringify([row[di[0]!] ?? null]), filters: [dimFilter(fields[di[0]!]!, row[di[0]!] ?? null)] } : null;
      return { name, value: mi.map(i => row[i]), sel, itemStyle: { color, opacity: fade(sel?.key ?? null) }, lineStyle: { color, width: bound(fmt.radar.lineWidth, 2, 1, 6), opacity: fade(sel?.key ?? null) }, areaStyle: { color, opacity: bound(fmt.radar.fillOpacity, 0.12, 0, 0.6) * fade(sel?.key ?? null) } };
    });
    return { series: names.map((name,i) => ({name,color:custom[name] ?? colorAt(theme.colors,i)})), option: {
      ...base, legend: legend.option,
      tooltip: { ...tooltipBase, trigger: 'item', formatter: (p: any) => tipHead(p.name ?? '') + mi.map((i,j) => tipRow(null, fields[i]!.label, valueFmt(fields[i])(p.data?.value?.[j] ?? null))).join('') },
      radar: { indicator, center: [legend.space.left + width / 2, legend.space.top + height / 2], radius, shape: fmt.radar.shape === 'circle' ? 'circle' : 'polygon', splitNumber: 4, axisNameGap: 10, axisName: { color: theme.text2, fontSize: 11, width: 100, overflow: 'truncate' }, axisLine: { lineStyle: { color: theme.border } }, splitLine: { lineStyle: { color: theme.border } }, splitArea: { show: false } },
      series: [{ type: 'radar', symbol: 'circle', symbolSize: bound(fmt.radar.symbolSize, 5, 2, 12), data: items, emphasis: { focus: 'self' } }],
    } };
  }

  function heatmap(): ChartBuild {
    const xi = idx('dim', 'x'), yi = idx('dim', 'y'), mi = idx('measure', 'values');
    const empty = (hint: string): ChartBuild => ({ option: null, series: [], hint });
    if (xi.length !== 1 || yi.length !== 1 || mi.length !== 1 || fields[mi[0]!]!.dataType !== 'number')
      return empty('请配置 X、Y 各一个类别字段及一个数值度量');
    if (!rows.length) return empty('没有符合条件的数据');
    if (rows.length > 5000) return empty('热力图最多显示 5000 个单元格，请筛选数据');
    const x = xi[0]!, y = yi[0]!, m = mi[0]!;
    const xs: Cell[] = [], ys: Cell[] = [];
    const xm = new Map<string, number>(), ym = new Map<string, number>();
    // Keys preserve scalar types even when display labels coincide (1 versus "1").
    const keyOf = (value: Cell) => JSON.stringify([typeof value, value]);
    const indexOf = (value: Cell, map: Map<string, number>, values: Cell[]) => {
      const key = keyOf(value);
      if (!map.has(key)) { map.set(key, values.length); values.push(value); }
      return map.get(key)!;
    };
    const seen = new Set<string>();
    const cells: { value: number[]; sel: PointSel; itemStyle: { opacity: number } }[] = [];
    for (const row of rows) {
      if (row[x] === undefined || row[y] === undefined) continue;
      const xv = row[x]!, yv = row[y]!;
      if ([xv, yv].some(v => typeof v === 'number' && !Number.isFinite(v)))
        return empty('类别值无效，请检查字段绑定');
      const cx = indexOf(xv, xm, xs), cy = indexOf(yv, ym, ys);
      const key = JSON.stringify([keyOf(xv), keyOf(yv)]);
      if (seen.has(key)) return empty('类别组合重复，请检查字段绑定');
      seen.add(key);
      const value = num(row[m]);
      if (value === null) continue;
      const sel = { key, filters: [dimFilter(fields[x]!, xv), dimFilter(fields[y]!, yv)] };
      cells.push({ value: [cx, cy, value], sel, itemStyle: { opacity: fade(key) } });
    }
    if (xs.length > 200 || ys.length > 200 || xs.length * ys.length > 20000)
      return empty('热力图每轴最多 200 个类别、网格最多 20000 格，请筛选数据');
    if (!cells.length) return empty('没有可显示的有限数值（空值不会按零绘制）');
    const values = cells.map(c => c.value[2]!);
    let min = Math.min(...values), max = Math.max(...values);
    const scale = fmt.heatmap.scale;
    if (scale === 'diverging') { max = Math.max(Math.abs(min), Math.abs(max)); min = -max; }
    if (min === max) { if (min === 0) max = 1; else if (min > 0) min = 0; else max = 0; }
    const colors = scale === 'diverging' ? ['#2166ac', '#f7f7f7', '#b2182b'] :
      scale === 'blue' ? ['#deebf7', '#08519c'] : [mix(theme.surface, theme.accent, 0.12), theme.accent];
    if (fmt.heatmap.reverse) colors.reverse();
    const axis = (values: Cell[], field: ResultField) => ({
      type: 'category', data: values.map((_, i) => String(i)), splitArea: { show: true },
      name: field.label, nameTextStyle: { color: theme.text2 },
      axisLabel: { color: theme.text2, fontSize: 11, formatter: (v: string) => dimText(values[Number(v)] ?? null) },
      axisLine: { lineStyle: { color: theme.axis } }, splitLine: { show: false },
    });
    return { series: [], option: {
      ...base, grid: { left: 12, right: 35, top: 28, bottom: fmt.heatmap.showScale ? 65 : 20, outerBoundsMode: 'same', outerBoundsContain: 'all' },
      xAxis: axis(xs, fields[x]!), yAxis: axis(ys, fields[y]!),
      visualMap: { type: 'continuous', dimension: 2, min, max, show: fmt.heatmap.showScale,
        calculable: false, orient: 'horizontal', left: 'center', bottom: 0,
        inRange: { color: colors }, textStyle: { color: theme.text2 }, formatter: valueFmt(fields[m]) },
      tooltip: { ...tooltipBase, trigger: 'item', formatter: (p: any) =>
        tipHead(`${dimText(xs[p.value[0]] ?? null)} · ${dimText(ys[p.value[1]] ?? null)}`) +
        tipRow(null, fields[m]!.label, valueFmt(fields[m])(p.value[2])) },
      series: [{ type: 'heatmap', data: cells, animation: false,
        itemStyle: { borderWidth: fmt.heatmap.borderWidth, borderColor: theme.surface },
        label: { show: fmt.labels.show, color: fmt.labels.color ?? theme.text, fontSize: fmt.labels.fontSize,
          formatter: (p: any) => labelFmt(fields[m])(p.value[2]) },
        emphasis: { itemStyle: { borderColor: theme.text, borderWidth: 2 } } }],
    } };
  }

  // ------------------------------------------------------------ 柱形 / 条形 / 折线 / 面积 / 组合
  function cartesian(): ChartBuild {
    const axisI = idx('dim', 'axis');
    const legI = idx('dim', 'legend');
    const barI = idx('measure', 'values');
    const lineI = idx('measure', 'lineValues');
    const allM = [...barI, ...lineI];
    if (!allM.length) return { option: null, series: [], hint: '把数值字段拖到「值」里' };
    if (!rows.length) return { option: null, series: [], hint: '没有符合条件的数据' };

    const t = visual.type;
    const horizontal = t === 'barClustered' || t === 'barStacked' || t === 'bar100';
    const pct = t === 'column100' || t === 'bar100';
    const stacked = pct || t === 'columnStacked' || t === 'barStacked' || t === 'areaStacked';
    const lineLike = t === 'line' || t === 'area' || t === 'areaStacked';
    const isArea = t === 'area' || t === 'areaStacked';

    interface Cat {
      key: string;
      label: string;
      row: Cell[];
    }
    const catIndex = new Map<string, number>();
    const cats: Cat[] = [];
    for (const r of rows) {
      const key = JSON.stringify(axisI.map((i) => r[i]));
      if (!catIndex.has(key)) {
        catIndex.set(key, cats.length);
        cats.push({ key, label: axisI.length ? axisI.map((i) => dimText(r[i] ?? null)).join(' · ') : '', row: r });
      }
    }

    interface S {
      name: string;
      field: ResultField;
      values: (number | null)[];
      isLine: boolean;
      legendVal?: Cell;
    }
    let series: S[];
    const legendField = legI.length ? fields[legI[0]!]! : null;
    if (legendField) {
      const li = legI[0]!;
      const mi = allM[0]!;
      const groups = new Map<string, S>();
      for (const r of rows) {
        const lk = JSON.stringify(r[li]);
        let s = groups.get(lk);
        if (!s) groups.set(lk, (s = { name: dimText(r[li] ?? null), field: fields[mi]!, values: new Array(cats.length).fill(null), isLine: lineLike, legendVal: r[li] ?? null }));
        s.values[catIndex.get(JSON.stringify(axisI.map((i) => r[i])))!] = num(r[mi]);
      }
      series = [...groups.values()].sort((a, b) => compareCell(a.legendVal ?? null, b.legendVal ?? null));
    } else {
      series = allM.map((mi) => ({ name: fields[mi]!.label, field: fields[mi]!, values: cats.map((c) => num(c.row[mi])), isLine: lineLike || lineI.includes(mi) }));
    }

    const selOf = (ci: number, s: S): PointSel | null => {
      if (!axisI.length && !legendField) return null;
      const cat = cats[ci]!;
      const filters = axisI.map((i) => dimFilter(fields[i]!, cat.row[i] ?? null));
      if (legendField) filters.push(dimFilter(legendField, s.legendVal ?? null));
      return { key: legendField ? JSON.stringify([cat.key, s.legendVal ?? null]) : cat.key, filters };
    };

    const totals = cats.map((_c, ci) => series.reduce((sum, s) => sum + Math.abs(s.values[ci] ?? 0), 0));
    const byCategory = fmt.colors.byCategory && series.length === 1 && !legendField && !lineLike;
    const colorOfSeries = (i: number, s: S) => custom[s.name] ?? colorAt(theme.colors, i);
    const colorOfCat = (ci: number) => custom[cats[ci]!.label] ?? colorAt(theme.colors, ci);

    // 堆积时只给每一摞最上面那一段加圆角
    const barSeries = series.map((s, i) => ({ s, i })).filter((x) => !x.s.isLine);
    const topOf = cats.map((_c, ci) => {
      let top = -1;
      for (const { s, i } of barSeries) if ((s.values[ci] ?? 0) > 0) top = i;
      return top;
    });
    const r = Math.max(0, fmt.bar.radius);
    const radiusOn = horizontal ? [0, r, r, 0] : [r, r, 0, 0];
    const useSecond = t === 'combo' && fmt.val2Axis.enabled && series.some((s) => s.isLine) && series.some((s) => !s.isLine);

    const maxAbsOf = (list: S[]) => (pct ? 100 : Math.max(0, ...(stacked ? totals : list.flatMap((s) => s.values.map((v) => Math.abs(v ?? 0))))));
    const primary = series.filter((s) => !(useSecond && s.isLine));
    const secondary = series.filter((s) => useSecond && s.isLine);
    // 自动：折线在点不多时显示数据点；面积图默认不显示（鼠标移上去才出现）
    const showSymbol = fmt.line.symbols === 'show' || (fmt.line.symbols === 'auto' && !isArea && cats.length <= 24);
    const labelPos = (s: S) => {
      if (s.isLine) return 'top';
      const p = fmt.labels.position;
      if (p === 'inside' || (p === 'auto' && stacked)) return 'inside';
      return horizontal ? 'right' : 'top';
    };

    const eSeries = series.map((s, i) => {
      const color = colorOfSeries(i, s);
      const lf = labelFmt(s.field);
      const pos = labelPos(s);
      const data = s.values.map((v, ci) => {
        const sel = selOf(ci, s);
        const itemColor = byCategory ? colorOfCat(ci) : undefined;
        const value = v === null ? null : pct ? (totals[ci] ? (v / totals[ci]!) * 100 : 0) : v;
        const itemStyle: any = { opacity: fade(sel?.key ?? null) };
        if (itemColor) itemStyle.color = itemColor;
        if (!s.isLine) itemStyle.borderRadius = !stacked || topOf[ci] === i ? radiusOn : 0;
        return { value, raw: v, sel, itemStyle };
      });
      const common = {
        name: s.name,
        data,
        yAxisIndex: horizontal ? undefined : useSecond && s.isLine ? 1 : 0,
        itemStyle: { color },
        label: {
          show: fmt.labels.show,
          position: pos,
          fontSize: fmt.labels.fontSize,
          color: fmt.labels.color ?? (pos === 'inside' ? inkOn(color) : theme.text2),
          formatter: (p: any) => (p.data.raw === null || p.data.raw === undefined ? '' : pct ? `${formatNumber(p.value, { decimals: fmt.labels.decimals ?? 0 })}%` : lf(p.data.raw)),
        },
        labelLayout: { hideOverlap: true },
        emphasis: { focus: lineLike && series.length > 1 ? 'series' : 'none' },
        cursor: 'pointer',
      };
      if (s.isLine) {
        return {
          ...common,
          type: 'line',
          stack: stacked ? 'total' : undefined,
          smooth: fmt.line.smooth ? 0.35 : false,
          step: fmt.line.step ? 'middle' : false,
          connectNulls: false,
          symbol: 'circle',
          symbolSize: fmt.line.symbolSize,
          showSymbol,
          lineStyle: { width: fmt.line.width, color, cap: 'round', join: 'round' },
          itemStyle: { color, borderColor: theme.surface, borderWidth: 2 },
          areaStyle: isArea ? { opacity: fmt.area.opacity, color } : undefined,
          z: 3,
        };
      }
      return {
        ...common,
        type: 'bar',
        stack: stacked ? 'total' : undefined,
        barMaxWidth: fmt.bar.maxWidth,
        barGap: '12%',
        barCategoryGap: '28%',
        // 堆积的各段之间留一条和底色相同的细缝
        itemStyle: { color, borderColor: theme.surface, borderWidth: stacked ? 1 : 0 },
      };
    });

    const legend = legendOf(series.map((s) => s.name));
    const fsCat = fmt.catAxis.fontSize;
    let rotate = 0;
    if (!horizontal) {
      if (fmt.catAxis.rotate === 'auto') {
        // 折线类的横轴多半是连续的日期，放不下时隔几个显示一个就行；柱形的类别名则倾斜着全部显示
        const need = cats.reduce((sum, c) => sum + Math.min(textW(c.label, fsCat), 120) + 12, 0);
        rotate = !lineLike && need > size.w * 0.88 && cats.length <= 60 ? 30 : 0;
      } else rotate = Number(fmt.catAxis.rotate) || 0;
    }
    const catTitle = fmt.catAxis.title ? fmt.catAxis.titleText || axisI.map((i) => fields[i]!.label).join(' · ') : '';
    const valTitle = fmt.valAxis.title ? fmt.valAxis.titleText || (primary.length === 1 && !legendField ? primary[0]!.name : (primary[0]?.field.label ?? '')) : '';

    const catAxis: any = {
      type: 'category',
      data: cats.map((c) => c.label),
      show: fmt.catAxis.show,
      inverse: horizontal,
      boundaryGap: !(lineLike && cats.length > 2),
      axisLine: { show: fmt.catAxis.line, lineStyle: { color: theme.axis } },
      axisTick: { show: false },
      axisLabel: {
        color: fmt.catAxis.labelColor ?? theme.muted,
        fontSize: fsCat,
        rotate,
        hideOverlap: true,
        width: horizontal ? Math.min(180, size.w * 0.3) : rotate ? 110 : 120,
        overflow: 'truncate',
        margin: 10,
      },
      name: catTitle || undefined,
      nameLocation: 'middle',
      nameGap: horizontal ? 12 : rotate ? 52 : 30,
      nameTextStyle: { color: theme.text2, fontSize: 12 },
    };
    const valueAxis = (cfg: { show: boolean; min: number | null; max: number | null; unit: string; decimals?: number | null; grid: boolean; title?: string; log?: boolean }, list: S[], right = false): any => ({
      type: cfg.log && !pct ? 'log' : 'value',
      show: cfg.show,
      position: horizontal ? undefined : right ? 'right' : 'left',
      min: pct ? 0 : (cfg.min ?? undefined),
      max: pct ? 100 : (cfg.max ?? undefined),
      splitNumber: 4,
      axisLine: { show: false },
      axisTick: { show: false },
      splitLine: { show: cfg.grid && !right, lineStyle: { color: theme.grid, width: 1 } },
      axisLabel: {
        color: fmt.valAxis.labelColor ?? theme.muted,
        fontSize: fmt.valAxis.fontSize,
        hideOverlap: true,
        formatter: pct ? (v: number) => `${v}%` : axisFmt(list[0]?.field, cfg.unit, cfg.decimals ?? null, maxAbsOf(list)),
      },
      name: cfg.title || undefined,
      nameLocation: 'middle',
      nameGap: horizontal ? 28 : 46,
      nameTextStyle: { color: theme.text2, fontSize: 12 },
    });
    const v1 = valueAxis({ ...fmt.valAxis, title: valTitle }, primary.length ? primary : series);
    const v2 = useSecond ? valueAxis({ show: fmt.val2Axis.show, min: fmt.val2Axis.min, max: fmt.val2Axis.max, unit: fmt.val2Axis.unit, grid: false }, secondary, true) : null;
    const zoom = cats.length > 60;

    const option = {
      ...base,
      color: theme.colors,
      legend: t === 'combo' ? { ...legend.option, icon: undefined, itemWidth: 18 } : legend.option,
      grid: {
        left: 4 + legend.space.left,
        // 条形图的数值标签在条的右端外侧，要给它留出位置
        right:
          10 +
          legend.space.right +
          (fmt.labels.show && horizontal && !stacked && fmt.labels.position !== 'inside' ? fmt.labels.fontSize * 4.2 : 0) +
          // 折线从最左画到最右，最后一个刻度标签有一半在绘图区外面
          (!horizontal && lineLike && cats.length > 2 && fmt.catAxis.show ? Math.min(60, textW(cats[cats.length - 1]!.label, fsCat) / 2) : 0),
        top: 10 + legend.space.top + (fmt.labels.show && !horizontal ? 8 : 0),
        bottom: 4 + legend.space.bottom + (zoom ? 26 : 0),
        outerBoundsMode: 'same',
        outerBoundsContain: 'all',
      },
      xAxis: horizontal ? v1 : catAxis,
      yAxis: horizontal ? catAxis : v2 ? [v1, v2] : v1,
      dataZoom: zoom
        ? [
            { type: 'inside', [horizontal ? 'yAxisIndex' : 'xAxisIndex']: 0, start: 0, end: Math.max(10, Math.round((60 / cats.length) * 100)) },
            {
              type: 'slider',
              [horizontal ? 'yAxisIndex' : 'xAxisIndex']: 0,
              height: horizontal ? undefined : 14,
              width: horizontal ? 14 : undefined,
              bottom: horizontal ? undefined : 2 + legend.space.bottom,
              right: horizontal ? 0 : undefined,
              showDetail: false,
              brushSelect: false,
              borderColor: 'transparent',
              backgroundColor: theme.wash,
              fillerColor: rgba(theme.accent, 0.18),
              handleSize: '80%',
              dataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } },
              selectedDataBackground: { lineStyle: { opacity: 0 }, areaStyle: { opacity: 0 } },
            },
          ]
        : [],
      tooltip: {
        ...tooltipBase,
        trigger: 'axis',
        axisPointer: lineLike ? { type: 'line', lineStyle: { color: theme.axis, width: 1 } } : { type: 'shadow', shadowStyle: { color: rgba(theme.mode === 'dark' ? '#ffffff' : '#0b0b0b', 0.05) } },
        formatter: (params: any[]) => {
          const list = Array.isArray(params) ? params : [params];
          const ci = list[0]?.dataIndex ?? 0;
          const body = list
            .filter((p) => p.data && p.data.raw !== null && p.data.raw !== undefined)
            .slice(0, 16)
            .map((p) => {
              const s = series[p.seriesIndex]!;
              const v = valueFmt(s.field)(p.data.raw);
              return tipRow(typeof p.color === 'string' ? p.color : colorOfSeries(p.seriesIndex, s), s.name, pct ? `${v}（${formatNumber(p.value, { decimals: 1 })}%）` : v);
            })
            .join('');
          const more = list.length > 16 ? `<div style="color:${theme.muted};margin-top:2px">还有 ${list.length - 16} 项…</div>` : '';
          const totalRow = stacked && !pct && series.length > 1 ? tipRow(null, '合计', valueFmt(series[0]!.field)(totals[ci] ?? null)) : '';
          return tipHead(cats[ci]?.label || series[0]?.name || '') + body + more + totalRow;
        },
      },
      series: eSeries,
    };

    const info: SeriesInfo[] = byCategory ? cats.slice(0, 40).map((c, ci) => ({ name: c.label, color: colorOfCat(ci) })) : series.slice(0, 40).map((s, i) => ({ name: s.name, color: colorOfSeries(i, s) }));
    // Do not advertise points outside a live dataZoom window, or invent hit targets for zero-height/null bars.
    const singleCategory = !zoom && (t === 'columnClustered' || t === 'barClustered') &&
      visual.wells.axis?.length === 1 && axisI.length === 1 && fields[axisI[0]!]!.field &&
      fields.filter(f => f.role === 'dim').length === 1 && !legendField && !visual.wells.legend?.length &&
      series.length === 1 && barI.length === 1 && !lineI.length;
    const points = singleCategory ? eSeries[0]!.data.flatMap(({ raw, sel }, ci) =>
      raw !== null && raw !== 0 && sel ? [{ cat: cats[ci]!, sel }] : []) : [];
    const labelCounts = new Map<string, number>();
    for (const { cat } of points) labelCounts.set(cat.label, (labelCounts.get(cat.label) ?? 0) + 1);
    const usedNames = new Set(labelCounts.keys());
    const categoryPoints = points.map(({ cat, sel }) => {
      let name = cat.label;
      if (labelCounts.get(name)! > 1) {
        const raw = cat.row[axisI[0]!] ?? null;
        const kind = raw === null ? 'NULL' : raw === '' ? '空字符串' :
          typeof raw === 'string' ? '文本' : typeof raw === 'number' ? '数值' : '布尔值';
        const base = `${name} · ${kind}`;
        name = base;
        for (let i = 2; usedNames.has(name); i++) name = `${base} (${i})`;
        usedNames.add(name);
      }
      return { name, legendName: series[0]!.name, sel };
    });
    return { option, series: info, categoryPoints: categoryPoints.length ? categoryPoints : undefined };
  }

  // ------------------------------------------------------------ 饼图 / 环形图
  function pie(): ChartBuild {
    const ai = idx('dim', 'axis');
    const mi = idx('measure', 'values')[0];
    if (mi === undefined) return { option: null, series: [], hint: '把数值字段拖到「值」里' };
    const field = fields[mi]!;
    const vf = valueFmt(field);
    const items = rows
      .filter((r) => (num(r[mi]) ?? 0) > 0)
      .map((r, i) => {
        const name = ai.length ? dimText(r[ai[0]!] ?? null) : field.label;
        const sel: PointSel | null = ai.length ? { key: JSON.stringify([r[ai[0]!] ?? null]), filters: [dimFilter(fields[ai[0]!]!, r[ai[0]!] ?? null)] } : null;
        const color = custom[name] ?? colorAt(theme.colors, i);
        return { name, value: num(r[mi])!, sel, color, itemStyle: { color, opacity: fade(sel?.key ?? null) } };
      });
    if (!items.length) return { option: null, series: [], hint: rows.length ? '饼图只能显示大于 0 的数值' : '没有符合条件的数据' };
    const total = items.reduce((s, x) => s + x.value, 0);
    const legend = legendOf(items.map((x) => x.name), ai.length > 0);
    const inside = fmt.labels.position === 'inside';
    const pctOf = (v: number) => `${formatNumber((v / total) * 100, { decimals: fmt.labels.decimals ?? 1 })}%`;
    const lf = labelFmt(field);
    const text = (p: any) => {
      switch (fmt.labels.content) {
        case 'value':
          return lf(p.value);
        case 'name':
          return p.name;
        case 'namePercent':
          return `${p.name}  ${pctOf(p.value)}`;
        case 'nameValue':
          return `${p.name}  ${lf(p.value)}`;
        default:
          return pctOf(p.value);
      }
    };
    const box = { left: 6 + legend.space.left, right: 6 + legend.space.right, top: 6 + legend.space.top, bottom: 6 + legend.space.bottom };
    const boxW = Math.max(20, size.w - box.left - box.right);
    const boxH = Math.max(20, size.h - box.top - box.bottom);
    const minDim = Math.min(boxW, boxH);
    const wantOuter = Math.min(100, Math.max(20, fmt.pie.outer));
    let outer = wantOuter;
    if (fmt.labels.show && !inside) {
      // 标签在外侧时把圆缩小一点，保证两边的标签不会伸出视觉对象
      const longest = Math.max(0, ...items.map((x) => textW(text({ name: x.name, value: x.value }), fmt.labels.fontSize)));
      const maxPx = Math.max(minDim * 0.2, Math.min(boxW / 2 - longest - 40, boxH / 2 - fmt.labels.fontSize - 10));
      outer = Math.min(outer, (maxPx / (minDim / 2)) * 100);
    }
    const inner = Math.min(outer - 4, Math.max(0, fmt.pie.inner * (outer / wantOuter)));
    const series: any[] = [
      {
        type: 'pie',
        ...box,
        radius: [`${inner}%`, `${outer}%`],
        center: ['50%', '50%'],
        startAngle: fmt.pie.startAngle,
        roseType: fmt.pie.rose ? 'radius' : undefined,
        avoidLabelOverlap: true,
        minShowLabelAngle: 5,
        padAngle: 0,
        itemStyle: { borderColor: theme.surface, borderWidth: fmt.pie.gap, borderRadius: fmt.pie.gap ? 3 : 0 },
        label: {
          show: fmt.labels.show,
          position: inside ? 'inside' : 'outside',
          fontSize: fmt.labels.fontSize,
          color: fmt.labels.color ?? (inside ? '#ffffff' : theme.text2),
          formatter: text,
        },
        labelLine: { show: fmt.labels.show && !inside, length: 8, length2: 10, lineStyle: { color: theme.axis } },
        emphasis: { scaleSize: 4 },
        cursor: 'pointer',
        data: items.map((x) => ({ name: x.name, value: x.value, sel: x.sel, itemStyle: x.itemStyle, label: inside ? { color: fmt.labels.color ?? inkOn(x.color) } : undefined })),
      },
    ];
    if (fmt.pie.inner >= 35 && fmt.pie.centerTotal && !fmt.pie.rose) {
      // 环形图中心放合计：用一个不占面积的系列把文字放在同一个圆心上。字号按内圈直径和文字长度来定，保证放得下
      const totalText = formatNumber(total, field.format ?? {}, true);
      const ringPx = ((minDim * inner) / 100) * 0.74;
      const centerSize = Math.max(11, Math.min(26, ringPx / Math.max(1, textW(totalText, 1))));
      series.push({
        type: 'pie',
        ...box,
        radius: [0, 0],
        center: ['50%', '50%'],
        silent: true,
        tooltip: { show: false },
        label: {
          show: true,
          position: 'center',
          formatter: () => `{v|${totalText}}\n{l|合计}`,
          rich: {
            v: { fontSize: centerSize, fontWeight: 600, color: theme.text, lineHeight: centerSize * 1.3 },
            l: { fontSize: 11, color: theme.muted, lineHeight: 16 },
          },
        },
        data: [{ value: 1, itemStyle: { color: 'transparent' } }],
      });
    }
    const option = {
      ...base,
      legend: legend.option,
      tooltip: {
        ...tooltipBase,
        trigger: 'item',
        formatter: (p: any) => tipHead(p.name) + tipRow(p.color, field.label, `${vf(p.value)}（${formatNumber((p.value / total) * 100, { decimals: 1 })}%）`),
      },
      series,
    };
    const singleCategory = visual.wells.axis?.length === 1 && ai.length === 1 && fields[ai[0]!]!.field &&
      fields.filter(f => f.role === 'dim').length === 1;
    return {
      option,
      series: items.slice(0, 40).map(x => ({ name: x.name, color: x.color })),
      categoryPoints: singleCategory ? items.flatMap(({ name, sel }) => sel ? [{ name, legendName: name, sel }] : []) : undefined,
    };
  }

  // ------------------------------------------------------------ 漏斗图
  function funnel(): ChartBuild {
    const ai = idx('dim', 'axis');
    const mi = idx('measure', 'values')[0];
    if (mi === undefined) return { option: null, series: [], hint: '把数值字段拖到「值」里' };
    const field = fields[mi]!;
    const items = rows
      .filter((r) => (num(r[mi]) ?? 0) > 0)
      .map((r, i) => {
        const name = ai.length ? dimText(r[ai[0]!] ?? null) : field.label;
        const sel: PointSel | null = ai.length ? { key: JSON.stringify([r[ai[0]!] ?? null]), filters: [dimFilter(fields[ai[0]!]!, r[ai[0]!] ?? null)] } : null;
        const color = custom[name] ?? colorAt(theme.colors, i);
        return { name, value: num(r[mi])!, sel, color };
      });
    if (!items.length) return { option: null, series: [], hint: '没有符合条件的数据' };
    const max = Math.max(...items.map((x) => x.value));
    const lf = labelFmt(field);
    const vf = valueFmt(field);
    const legend = legendOf(items.map((x) => x.name), true);
    const text = (p: any) => {
      const pc = `${formatNumber((p.value / max) * 100, { decimals: fmt.labels.decimals ?? 1 })}%`;
      switch (fmt.labels.content) {
        case 'value':
          return lf(p.value);
        case 'name':
          return p.name;
        case 'percent':
          return pc;
        case 'namePercent':
          return `${p.name}  ${pc}`;
        default:
          return `${p.name}  ${lf(p.value)}`;
      }
    };
    // 标签默认放在右侧外面：窄的那几层里放不下文字
    const labelInside = fmt.labels.position === 'inside';
    const labelSpace = fmt.labels.show && !labelInside ? Math.min(size.w * 0.45, Math.max(0, ...items.map((x) => textW(text({ name: x.name, value: x.value }), fmt.labels.fontSize))) + 26) : 0;
    const option = {
      ...base,
      legend: legend.option,
      tooltip: {
        ...tooltipBase,
        trigger: 'item',
        formatter: (p: any) => tipHead(p.name) + tipRow(p.color, field.label, vf(p.value)) + tipRow(null, '占最大一层', `${formatNumber((p.value / max) * 100, { decimals: 1 })}%`),
      },
      series: [
        {
          type: 'funnel',
          left: 12 + legend.space.left,
          right: 12 + legend.space.right + labelSpace,
          top: 8 + legend.space.top,
          bottom: 8 + legend.space.bottom,
          minSize: '6%',
          maxSize: '100%',
          sort: fmt.funnel.sort,
          gap: fmt.funnel.gap,
          funnelAlign: fmt.funnel.align,
          itemStyle: { borderColor: theme.surface, borderWidth: 0, borderRadius: 3 },
          label: { show: fmt.labels.show, position: labelInside ? 'inside' : 'right', fontSize: fmt.labels.fontSize, formatter: text },
          labelLine: { show: fmt.labels.show && !labelInside, length: 10, lineStyle: { color: theme.axis } },
          emphasis: { label: { fontSize: fmt.labels.fontSize } },
          cursor: 'pointer',
          data: items.map((x) => ({
            name: x.name,
            value: x.value,
            sel: x.sel,
            itemStyle: { color: x.color, opacity: fade(x.sel?.key ?? null) },
            label: { color: fmt.labels.color ?? (labelInside ? inkOn(x.color) : theme.text2) },
          })),
        },
      ],
    };
    return { option, series: items.slice(0, 40).map((x) => ({ name: x.name, color: x.color })) };
  }

  // ------------------------------------------------------------ 树状图
  function treemap(): ChartBuild {
    const ai = idx('dim', 'axis');
    const mi = idx('measure', 'values')[0];
    if (mi === undefined) return { option: null, series: [], hint: '把数值字段拖到「值」里' };
    if (!ai.length) return { option: null, series: [], hint: '把分类字段拖到「类别」里' };
    const field = fields[mi]!;
    const lf = labelFmt(field);
    const vf = valueFmt(field);
    const two = ai.length > 1;
    const groups = new Map<string, { name: string; color: string; cell: Cell; children: any[]; value: number }>();
    for (const r of rows) {
      const v = num(r[mi]) ?? 0;
      if (v <= 0) continue;
      const g0 = r[ai[0]!] ?? null;
      const gk = JSON.stringify(g0);
      let g = groups.get(gk);
      if (!g) {
        const name = dimText(g0);
        groups.set(gk, (g = { name, color: custom[name] ?? colorAt(theme.colors, groups.size), cell: g0, children: [], value: 0 }));
      }
      g.value += v;
      if (two) {
        const c1 = r[ai[1]!] ?? null;
        const filters = [dimFilter(fields[ai[0]!]!, g0), dimFilter(fields[ai[1]!]!, c1)];
        g.children.push({ name: dimText(c1), value: v, sel: { key: JSON.stringify([g0, c1]), filters } as PointSel });
      }
    }
    if (!groups.size) return { option: null, series: [], hint: '没有符合条件的数据' };
    const dataItems = [...groups.values()].map((g) => {
      const sel: PointSel = { key: JSON.stringify([g.cell]), filters: [dimFilter(fields[ai[0]!]!, g.cell)] };
      if (!two) return { name: g.name, value: g.value, sel, itemStyle: { color: g.color, opacity: fade(sel.key) }, label: { color: inkOn(g.color) } };
      const n = g.children.length;
      return {
        name: g.name,
        value: g.value,
        sel,
        itemStyle: { color: g.color },
        children: g.children.map((c, i) => {
          // 同一组里按大小由深到浅，仍然是同一个色相
          const color = mix(g.color, theme.surface, n > 1 ? (i / (n - 1)) * 0.42 : 0);
          return { ...c, itemStyle: { color, opacity: fade(c.sel.key) }, label: { color: inkOn(color) } };
        }),
      };
    });
    const gap = fmt.treemap.gap;
    const option = {
      ...base,
      tooltip: {
        ...tooltipBase,
        trigger: 'item',
        formatter: (p: any) => {
          const path = (p.treePathInfo ?? []).slice(1).map((x: any) => x.name).join(' / ') || p.name;
          return tipHead(path) + tipRow(p.color, field.label, vf(p.value));
        },
      },
      series: [
        {
          type: 'treemap',
          left: 0,
          right: 0,
          top: 0,
          bottom: 0,
          roam: false,
          nodeClick: false,
          breadcrumb: { show: false },
          squareRatio: 1.4,
          cursor: 'pointer',
          label: {
            show: fmt.labels.show,
            fontSize: fmt.labels.fontSize,
            padding: 6,
            position: 'insideTopLeft',
            overflow: 'truncate',
            formatter: (p: any) => `${p.name}\n${lf(p.value)}`,
            lineHeight: fmt.labels.fontSize + 5,
          },
          upperLabel: { show: two, height: 22, color: theme.text2, fontSize: 12, fontWeight: 600, padding: [0, 0, 0, 2], backgroundColor: 'transparent' },
          itemStyle: { borderColor: theme.surface, borderWidth: 0, gapWidth: gap, borderRadius: 3 },
          levels: two
            ? [
                { itemStyle: { borderWidth: 0, gapWidth: gap + 4, borderColor: theme.surface } },
                { itemStyle: { borderWidth: 0, gapWidth: gap, borderColor: theme.surface, color: 'transparent' }, upperLabel: { show: true } },
                { itemStyle: { gapWidth: gap, borderColor: theme.surface, borderWidth: 0 } },
              ]
            : [{ itemStyle: { borderWidth: 0, gapWidth: gap, borderColor: theme.surface } }],
          data: dataItems,
        },
      ],
    };
    return { option, series: [...groups.values()].slice(0, 40).map((g) => ({ name: g.name, color: g.color })) };
  }

  // ------------------------------------------------------------ 散点图
  function scatter(bubble = false): ChartBuild {
    const di = idx('dim', 'axis');
    const li = idx('dim', 'legend');
    const xi = idx('measure', 'x')[0];
    const yi = idx('measure', 'y')[0];
    const si = idx('measure', 'size')[0];
    if (xi === undefined || yi === undefined) return { option: null, series: [], hint: 'X 轴和 Y 轴各需要一个数值字段' };
    if (bubble && si === undefined) return { option: null, series: [], hint: '气泡图需要绑定面积数值；仅显示大于零的面积' };
    const fx = fields[xi]!;
    const fy = fields[yi]!;
    const dimsIdx = [...di, ...li];
    const groups = new Map<string, { name: string; cell: Cell; data: any[] }>();
    let maxSize = 0;
    let maxX = 0;
    let maxY = 0;
    for (const r of rows) {
      if (bubble && [r[xi], r[yi], r[si!]].some(v => typeof v !== "number" || !Number.isFinite(v))) continue;
      const x = num(r[xi]);
      const y = num(r[yi]);
      if (x === null || y === null) continue;
      const s = si === undefined ? null : num(r[si]);
      if (bubble && (s === null || s <= 0 || !Number.isFinite(s))) continue;
      if (s !== null) maxSize = Math.max(maxSize, Math.abs(s));
      maxX = Math.max(maxX, Math.abs(x));
      maxY = Math.max(maxY, Math.abs(y));
      const lv = li.length ? (r[li[0]!] ?? null) : null;
      const gk = JSON.stringify(lv);
      let g = groups.get(gk);
      if (!g) groups.set(gk, (g = { name: li.length ? dimText(lv) : fy.label, cell: lv, data: [] }));
      const sel: PointSel | null = dimsIdx.length ? { key: JSON.stringify(dimsIdx.map((i) => r[i] ?? null)), filters: dimsIdx.map((i) => dimFilter(fields[i]!, r[i] ?? null)) } : null;
      g.data.push({ value: [x, y, s], name: di.length ? dimText(r[di[0]!] ?? null) : '', sel, itemStyle: { opacity: (bubble ? Math.max(.1, Math.min(1, Number(fmt.bubble.opacity) || .7)) : fmt.scatter.opacity) * fade(sel?.key ?? null) } });
    }
    const list = [...groups.values()].sort((a, b) => compareCell(a.cell, b.cell));
    if (!list.length) return { option: null, series: [], hint: bubble ? '没有可绘制的气泡：X/Y 必须是有限数值，面积必须大于零' : '没有符合条件的数据' };
    const legend = legendOf(list.map((g) => g.name));
    const room = bubble ? bubbleRoom(size.w,size.h,legend.space,fmt.bubble.maxDiameter) : null;
    if (bubble && !room) return { option:null,series:[],hint:'空间不足以安全显示气泡，请增大图表或减少图例占用' };
    const basePx = fmt.scatter.size;
    const sizeFn = bubble ? (v: number[]) => bubbleDiameter(v[2], maxSize, fmt.bubble.minDiameter, fmt.bubble.maxDiameter, room?.maxDiameter) : si === undefined || !maxSize ? basePx : (v: number[]) => Math.max(4, basePx * 0.45 + Math.sqrt(Math.abs(v[2] ?? 0) / maxSize) * basePx * 2.6);
    const axis = (cfg: { show: boolean; min: number | null; max: number | null; grid: boolean; unit: string; title: boolean; titleText: string }, f: ResultField, maxAbs: number, isX: boolean) => ({
      type: 'value',
      show: cfg.show,
      min: cfg.min ?? undefined,
      max: cfg.max ?? undefined,
      scale: true,
      splitNumber: 4,
      axisLine: { show: isX, lineStyle: { color: theme.axis } },
      axisTick: { show: false },
      splitLine: { show: cfg.grid, lineStyle: { color: theme.grid } },
      axisLabel: { color: fmt.valAxis.labelColor ?? theme.muted, fontSize: fmt.valAxis.fontSize, hideOverlap: true, formatter: axisFmt(f, cfg.unit, null, maxAbs) },
      name: cfg.title ? cfg.titleText || f.label : undefined,
      nameLocation: 'middle',
      nameGap: isX ? 28 : 46,
      nameTextStyle: { color: theme.text2, fontSize: 12 },
    });
    const option = {
      ...base,
      legend: legend.option,
      grid: { left: 6 + legend.space.left + (room?.margin ?? 0), right: 14 + legend.space.right + (room?.margin ?? 0), top: 12 + legend.space.top + (room?.margin ?? 0), bottom: 6 + legend.space.bottom + (room?.margin ?? 0), outerBoundsMode: 'same', outerBoundsContain: 'all' },
      xAxis: axis(fmt.xAxis, fx, maxX, true),
      yAxis: axis(fmt.valAxis, fy, maxY, false),
      tooltip: {
        ...tooltipBase,
        trigger: 'item',
        formatter: (p: any) => {
          const v = p.value as (number | null)[];
          return (
            tipHead([p.name, li.length ? p.seriesName : ''].filter(Boolean).join(' · ') || p.seriesName) +
            tipRow(p.color, fx.label, valueFmt(fx)(v[0] ?? null)) +
            tipRow(p.color, fy.label, valueFmt(fy)(v[1] ?? null)) +
            (si !== undefined ? tipRow(p.color, fields[si]!.label, valueFmt(fields[si]!)(v[2] ?? null)) : '')
          );
        },
      },
      series: list.map((g, i) => {
        const color = custom[g.name] ?? colorAt(theme.colors, i);
        return {
          type: 'scatter',
          name: g.name,
          data: g.data,
          symbolSize: sizeFn,
          itemStyle: { color, borderColor: theme.surface, borderWidth: 1.5 },
          label: { show: fmt.labels.show, position: 'top', fontSize: fmt.labels.fontSize, color: fmt.labels.color ?? theme.text2, formatter: (p: any) => p.name },
          labelLayout: { hideOverlap: true },
          emphasis: { focus: list.length > 1 ? 'series' : 'none', scale: 1.15 },
          cursor: 'pointer',
        };
      }),
    };
    return { option, series: list.slice(0, 40).map((g, i) => ({ name: g.name, color: custom[g.name] ?? colorAt(theme.colors, i) })) };
  }

  // ------------------------------------------------------------ 仪表
  function gauge(): ChartBuild {
    const vi = idx('measure', 'values')[0];
    const ti = idx('measure', 'target')[0];
    if (vi === undefined) return { option: null, series: [], hint: '把数值字段拖到「值」里' };
    const field = fields[vi]!;
    const value = num(rows[0]?.[vi]) ?? 0;
    const target = ti === undefined ? null : num(rows[0]?.[ti]);
    const min = fmt.gauge.min ?? 0;
    const nice = (v: number) => {
      if (field.format?.percent && v <= 1) return 1;
      if (v <= 0) return 100;
      const p = Math.pow(10, Math.floor(Math.log10(v)));
      return Math.ceil((v * 1.15) / p) * p;
    };
    const max = fmt.gauge.max ?? (target !== null && target > min ? target : nice(value));
    const vf = (v: number) => formatNumber(v, field.format ?? {}, true);
    const dim = Math.min(size.w, size.h * 1.25);
    const color = custom[field.label] ?? theme.colors[0]!;
    const option = {
      ...base,
      tooltip: {
        ...tooltipBase,
        trigger: 'item',
        formatter: () => tipHead(field.label) + tipRow(color, '当前', vf(value)) + (target !== null ? tipRow(null, fields[ti!]!.label, vf(target)) : '') + tipRow(null, '范围', `${vf(min)} – ${vf(max)}`),
      },
      series: [
        {
          type: 'gauge',
          startAngle: 210,
          endAngle: -30,
          min,
          max: max > min ? max : min + 1,
          radius: '96%',
          center: ['50%', '60%'],
          progress: { show: true, width: fmt.gauge.width, roundCap: true, itemStyle: { color } },
          axisLine: { roundCap: true, lineStyle: { width: fmt.gauge.width, color: [[1, theme.mode === 'dark' ? '#2c2c2a' : '#eceae5']] } },
          pointer: { show: false },
          axisTick: { show: false },
          splitLine: { show: false },
          axisLabel: { show: false },
          anchor: { show: false },
          title: { show: true, offsetCenter: [0, '34%'], color: theme.muted, fontSize: 12 },
          detail: {
            valueAnimation: false,
            offsetCenter: [0, '-4%'],
            fontSize: Math.max(16, Math.min(44, dim * 0.13)),
            fontWeight: 600,
            fontFamily: FONT,
            color: fmt.card.color ?? theme.text,
            formatter: (v: number) => vf(v),
          },
          data: [{ value, name: target !== null ? `目标 ${vf(target)}` : `${vf(min)} – ${vf(max)}` }],
        },
      ],
    };
    return { option, series: [] };
  }
}

export { BLANK };
