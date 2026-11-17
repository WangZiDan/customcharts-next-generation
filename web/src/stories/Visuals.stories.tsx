import type { Meta, StoryObj } from '@storybook/react-vite';
import { EChart } from '../visuals/EChart.tsx';
import { ProgressCard } from '../visuals/ProgressCard.tsx';
import { TrendKpi } from '../visuals/TrendKpi.tsx';
import { TableVisual } from '../visuals/Grid.tsx';
import { HostCtx } from '../visuals/host.tsx';
import { defaultFormat } from '../visuals/defaults.ts';
import { themeOf } from '../visuals/theme.ts';
import { catalogHost, progressData, tableData, tableVisual, trendData } from './fixtures.ts';

const meta = { title: 'BI/Visuals', parameters: { layout: 'fullscreen' } } satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;
export const ColumnChart: Story = { render: (_, context) => { const theme = themeOf({ mode: context.globals.theme === 'dark' ? 'dark' : 'light', palette: 'default' }); return <section className="catalog-panel"><h2>真实 ECharts 渲染 · 合成测试数据</h2><div className="catalog-chart"><EChart dpr={1} option={{ animation: false, color: theme.colors, textStyle: { color: theme.text }, tooltip: {}, xAxis: { type: 'category', data: ['测试一月', '测试二月', '测试三月'] }, yAxis: { type: 'value' }, series: [{ type: 'bar', data: [18, 32, 24] }] }} /></div><p>数据：测试一月 18，测试二月 32，测试三月 24。组件渲染示例，不是数据库查询验证。</p></section>; } };
export const Progress: Story = { render: (_, context) => <section className="catalog-panel catalog-card"><ProgressCard data={progressData} fmt={defaultFormat('progressCard')} theme={themeOf({ mode: context.globals.theme === 'dark' ? 'dark' : 'light', palette: 'default' })} /></section> };
export const ZeroTarget: Story = { render: (_, context) => <section className="catalog-panel catalog-card"><ProgressCard data={{ ...progressData, main: { ...progressData.main, rows: [[85000, 0]] } }} fmt={defaultFormat('progressCard')} theme={themeOf({ mode: context.globals.theme === 'dark' ? 'dark' : 'light', palette: 'default' })} /></section> };
export const TrendWithNull: Story = { render: (_, context) => <section className="catalog-panel catalog-card"><TrendKpi data={trendData} fmt={defaultFormat('trendKpi')} theme={themeOf({ mode: context.globals.theme === 'dark' ? 'dark' : 'light', palette: 'default' })} /></section> };
export const DataTable: Story = { render: (_, context) => { const theme = themeOf({ mode: context.globals.theme === 'dark' ? 'dark' : 'light', palette: 'default' }); return <HostCtx.Provider value={{ ...catalogHost, theme }}><section className="catalog-panel"><h2>测试明细表 · 可点击表头排序</h2><div className="catalog-table"><TableVisual visual={tableVisual} fmt={defaultFormat('table')} data={tableData} theme={theme} selected={null} onPoint={() => {}} onBlank={() => {}} /></div></section></HostCtx.Provider>; } };
export const EmptyTable: Story = { render: (_, context) => { const theme = themeOf({ mode: context.globals.theme === 'dark' ? 'dark' : 'light', palette: 'default' }); return <HostCtx.Provider value={{ ...catalogHost, theme }}><section className="catalog-panel"><div className="catalog-table"><TableVisual visual={tableVisual} fmt={defaultFormat('table')} data={{ ...tableData, main: { ...tableData.main, rows: [] } }} theme={theme} selected={null} onPoint={() => {}} onBlank={() => {}} /></div></section></HostCtx.Provider>; } };
