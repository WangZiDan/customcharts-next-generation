import { useState } from 'react';
import type { Meta, StoryObj } from '@storybook/react-vite';
import { expect, userEvent, within, waitFor } from 'storybook/test';
import { Save } from 'lucide-react';
import { Button, Dropdown, MenuItem, Modal, Select, TextInput, Toggle, Segmented, Empty } from '../ui.tsx';
import { ComponentLibrary } from '../editor/ComponentLibrary.tsx';
import type { VisualType } from '../../../shared/types.ts';

const meta = { title: 'Foundation/Controls', component: Button } satisfies Meta<typeof Button>;
export default meta;
type Story = StoryObj<typeof meta>;
export const Primary: Story = { args: { children: '保存配置', variant: 'primary', icon: <Save size={16} aria-hidden="true" /> } };
export const Loading: Story = { args: { children: '正在保存', loading: true, variant: 'primary' } };
export const Disabled: Story = { args: { children: '没有发布权限', disabled: true } };
export const Variants: Story = { render: () => <div className="catalog-row"><Button>默认</Button><Button variant="primary">主要操作</Button><Button variant="ghost">次要操作</Button><Button variant="danger">删除测试项</Button></div> };
function FilterExample() {
  const [region, setRegion] = useState('all');
  const [query, setQuery] = useState('');
  const [enabled, setEnabled] = useState(true);
  return <section className="catalog-panel catalog-stack" aria-label="测试筛选器"><label htmlFor="catalog-search">测试名称</label><TextInput id="catalog-search" value={query} onChange={e => setQuery(e.target.value)} placeholder="输入合成客户名称" /><Select label="测试区域" value={region} onChange={setRegion} options={[{ value: 'all', label: '所有测试区域' }, { value: 'east', label: '合成华东' }]} /><Toggle label="启用测试筛选" checked={enabled} onChange={setEnabled}/><output aria-live="polite">{enabled ? `当前筛选：${region} · ${query || '不限名称'}` : '筛选未启用'}</output></section>;
}
export const Filters: Story = { render: () => <FilterExample />, play: async ({ canvasElement }) => { const c = within(canvasElement); await userEvent.selectOptions(c.getByLabelText('测试区域'), 'east'); await expect(c.getByText('当前筛选：east · 不限名称')).toBeVisible(); } };
function DialogExample() {
  const [open, setOpen] = useState(false);
  const [result, setResult] = useState('尚未操作');
  return <div className="catalog-stack"><Button onClick={() => setOpen(true)}>打开测试弹窗</Button><output>{result}</output>{open && <Modal title="测试配置" onClose={() => setOpen(false)} footer={<><Button onClick={() => { setResult('已取消'); setOpen(false); }}>取消</Button><Button variant="primary" onClick={() => { setResult('已确认（仅组件状态）'); setOpen(false); }}>确认</Button></>}><label htmlFor="catalog-title">配置名称</label><TextInput id="catalog-title" defaultValue="合成测试配置" /></Modal>}</div>;
}
export const Dialog: Story = { render: () => <DialogExample />, play: async ({ canvasElement }) => { await userEvent.click(within(canvasElement).getByText('打开测试弹窗')); const doc = within(canvasElement.ownerDocument.body); await waitFor(() => expect(doc.getByRole('dialog')).toBeVisible()); await userEvent.click(doc.getByRole('button', { name: /^取消$/ })); await waitFor(() => expect(doc.queryByRole('dialog')).not.toBeInTheDocument()); } };
function NavigationExample() {
  const [view, setView] = useState('overview');
  return <div className="catalog-stack"><Segmented value={view} onChange={setView} options={[{ value: 'overview', label: '概览' }, { value: 'details', label: '明细' }]} /><Dropdown trigger={({ onClick, open }) => <Button onClick={onClick} aria-expanded={open}>测试操作</Button>}>{close => <><MenuItem onClick={() => { setView('details'); close(); }}>查看明细</MenuItem><MenuItem disabled>无权限操作</MenuItem></>}</Dropdown><output aria-live="polite">当前组件视图：{view}</output></div>;
}
export const Navigation: Story = { render: () => <NavigationExample /> };
function LibraryExample() {
  const [last, setLast] = useState<VisualType | null>(null);
  return <div className="catalog-layout"><div className="catalog-panel catalog-library"><ComponentLibrary onInsert={setLast} /></div><section className="catalog-panel"><h2>组件库布局与选择反馈</h2><p>复用真实组件库。此隔离示例不保存或发布看板，不替代端到端设计器测试。</p><output aria-live="polite">{last ? `已选择组件类型：${last}` : '请选择左侧组件'}</output></section></div>;
}
export const LayoutAndLibrary: Story = { render: () => <LibraryExample /> };
export const EmptyState: Story = { render: () => <Empty title="没有匹配的测试数据">清除筛选或选择其他测试区域。</Empty> };
