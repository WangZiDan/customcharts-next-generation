import { useEffect, useImperativeHandle, useRef, type Ref } from 'react';
// 只装用到的图表类型和组件，整个图表库不必都打进来
import { BoxplotChart, SankeyChart, CustomChart, RadarChart, HeatmapChart, BarChart, FunnelChart, GaugeChart, LineChart, PieChart, ScatterChart, TreemapChart } from 'echarts/charts';
import { RadarComponent, VisualMapComponent, DataZoomComponent, GridComponent, LegendComponent, TooltipComponent } from 'echarts/components';
import * as echarts from 'echarts/core';
import { LabelLayout } from 'echarts/features';
import { CanvasRenderer } from 'echarts/renderers';
import type { PointSel } from './chartOption.ts';
import { requiresSynchronousChartUpdate } from './chart-update-policy.ts';

echarts.use([BoxplotChart, SankeyChart, CustomChart, RadarChart, RadarComponent, HeatmapChart, VisualMapComponent, BarChart, LineChart, PieChart, ScatterChart, FunnelChart, TreemapChart, GaugeChart, GridComponent, TooltipComponent, LegendComponent, DataZoomComponent, LabelLayout, CanvasRenderer]);

export type ReadLegend = () => Record<string, boolean>;

interface Props {
  readLegendRef?: Ref<ReadLegend>;
  option: any;
  /** 画布缩放后的像素比，保证放大后仍然清晰 */
  dpr: number;
  onPoint?: (sel: PointSel, additive: boolean) => void;
  onBlank?: () => void;
}

export function EChart({ option, dpr, onPoint, onBlank, readLegendRef }: Props) {
  const el = useRef<HTMLDivElement>(null);
  const chart = useRef<ReturnType<typeof echarts.init> | null>(null);
  useImperativeHandle(readLegendRef, () => () => {
    const legends = chart.current?.getOption().legend as { selected?: Record<string, boolean> }[] | undefined;
    return legends?.[0]?.selected ?? {};
  }, []);
  const handlers = useRef({ onPoint, onBlank });
  handlers.current = { onPoint, onBlank };
  const appliedOption = useRef<unknown>(null);
  const appliedCategoryPicker = useRef(false);
  const categoryPicker = Boolean(readLegendRef);
  const latestOption = useRef(option);
  latestOption.current = option;
  // 像素比按 0.25 一档取整，窗口大小微调时不必反复重建
  const bucket = Math.max(1, Math.min(3, Math.round(dpr * 4) / 4));

  useEffect(() => {
    if (!el.current) return;
    const c = echarts.init(el.current, null, { renderer: 'canvas', devicePixelRatio: bucket });
    chart.current = c;
    c.setOption(latestOption.current, { notMerge: true });
    appliedOption.current = latestOption.current;
    c.on('click', (p: any) => {
      const sel = p?.data?.sel as PointSel | null | undefined;
      const ev = p?.event?.event as MouseEvent | undefined;
      if (sel) handlers.current.onPoint?.(sel, !!(ev?.ctrlKey || ev?.metaKey));
    });
    c.getZr().on('click', (e: any) => {
      if (!e.target) handlers.current.onBlank?.();
    });
    const ro = new ResizeObserver(() => c.resize());
    ro.observe(el.current);
    return () => {
      ro.disconnect();
      c.dispose();
      chart.current = null;
    };
  }, [bucket]);

  useEffect(() => {
    const c = chart.current;
    if (!c) return;
    // Keep pointer targets paired with their current series during category linkage.
    c.setOption(option, {
      replaceMerge: ['series', 'xAxis', 'yAxis', 'grid', 'legend', 'dataZoom', 'visualMap'],
      lazyUpdate: !requiresSynchronousChartUpdate(appliedOption.current, option, appliedCategoryPicker.current, categoryPicker),
    });
    appliedOption.current = option;
    appliedCategoryPicker.current = categoryPicker;
  }, [option, categoryPicker]);

  return <div ref={el} className="echart" />;
}
