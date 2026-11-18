import type { Meta, StoryObj } from '@storybook/react-vite';
import type { VisualData } from '../../../shared/types.ts';
import { StatusCard } from '../visuals/StatusCard.tsx';
import { defaultFormat } from '../visuals/defaults.ts';
import { themeOf } from '../visuals/theme.ts';
import { field } from './fixtures.ts';

const fmt = defaultFormat('statusCard');
const rules = [
  {id: 'stock', op: 'gte', value: 1000, label: '库存达标', icon: 'good'},
  {id: 'zero', op: 'eq', value: 0, label: '缺货', icon: 'critical'},
] as const;
const meta = {title: 'BI/Status Card', component: StatusCard,
  args: {fmt: {...fmt, status: {rules: [...rules]}}, theme: themeOf(undefined)},
  render: (args, context) => <section className="catalog-panel catalog-card"><StatusCard {...args}
    theme={themeOf({mode: context.globals.theme === 'dark' ? 'dark' : 'light', palette: 'default'})}/></section>,
} satisfies Meta<typeof StatusCard>;
export default meta;
type Story = StoryObj<typeof meta>;
const data = (value: number | null): VisualData => ({
  main: {fields: [{...field('stock', '库存数量', 'measure'), well: 'values'}], rows: [[value]], truncated: false}, warnings: [], ms: 0,
});
export const Sufficient: Story = {args: {data: data(1069)}};
export const Zero: Story = {args: {data: data(0)}};
export const Missing: Story = {args: {data: data(null)}};
export const Unmatched: Story = {args: {data: data(928)}};
export const Dark: Story = {args: {data: data(1069)}, globals: {theme: 'dark'}};
