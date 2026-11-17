// 格式面板里和流程有关的几块：图标选择、按数值变色的规则、跳转页面、连线的样式、多选时的提示。
import { ArrowLeftRight, Plus, Trash2 } from 'lucide-react';
import type { FlowRule, LinkDef, LinkSide, Visual } from '../../../shared/types.ts';
import { Button, ColorInput, CommitInput, IconButton, NumberInput, Segmented, Select, Toggle, cx } from '../ui.tsx';
import { FLOW_ICONS } from '../visuals/flowIcons.tsx';
import { setPath } from '../visuals/format.ts';
import { removeLink, uid, updateLink, updateVisual, useEditor } from './store.ts';

export function IconPicker({ value, onChange }: { value: string; onChange: (name: string) => void }) {
  return (
    <div className="icon-grid">
      {FLOW_ICONS.map((i) => (
        <button key={i.name} type="button" className={cx('icon-cell', value === i.name && 'active')} title={i.label} aria-label={i.label} onClick={() => onChange(i.name)}>
          <i.icon size={16} />
        </button>
      ))}
    </div>
  );
}

const OPS: { value: FlowRule['op']; label: string }[] = [
  { value: 'lt', label: '小于' },
  { value: 'lte', label: '小于或等于' },
  { value: 'gt', label: '大于' },
  { value: 'gte', label: '大于或等于' },
  { value: 'eq', label: '等于' },
  { value: 'between', label: '介于' },
];
const TARGETS: { value: FlowRule['target']; label: string }[] = [
  { value: 'fill', label: '底色' },
  { value: 'stroke', label: '边框' },
  { value: 'main', label: '主内容的字' },
];

export function FlowRules({ visual, rules }: { visual: Visual; rules: FlowRule[] }) {
  const bound = !!visual.wells.values?.length;
  const write = (next: FlowRule[], coalesce?: string) => updateVisual(visual.id, (d) => setPath(d.format, 'flow.rules', next), coalesce);
  const patch = (id: string, p: Partial<FlowRule>, coalesce?: string) =>
    write(
      rules.map((r) => (r.id === id ? { ...r, ...p } : r)),
      coalesce,
    );
  return (
    <div className="rule-list">
      {!bound && <div className="fmt-note">先在「生成视觉对象」页签里给「主内容」放一个字段，规则按它的数值来判断。</div>}
      {rules.map((r, i) => (
        <div key={r.id} className="rule-row">
          <div className="rule-line">
            <span className="rule-no">{i + 1}</span>
            <Select value={r.op} onChange={(op) => patch(r.id, { op })} options={OPS} />
            <NumberInput value={r.value} step={0.01} placeholder="数值" onChange={(v) => patch(r.id, { value: v }, `rule:${r.id}:a`)} />
            {r.op === 'between' && <NumberInput value={r.value2 ?? null} step={0.01} placeholder="到" onChange={(v) => patch(r.id, { value2: v }, `rule:${r.id}:b`)} />}
          </div>
          <div className="rule-line">
            <span className="rule-no" />
            <Select value={r.target} onChange={(target) => patch(r.id, { target })} options={TARGETS} />
            <span className="muted">变成</span>
            <ColorInput value={r.color} onChange={(c) => c && patch(r.id, { color: c })} />
            <span className="grow" />
            <IconButton label="删除这条规则" size="sm" onClick={() => write(rules.filter((x) => x.id !== r.id))}>
              <Trash2 size={13} />
            </IconButton>
          </div>
        </div>
      ))}
      <button type="button" className="fmt-add" onClick={() => write([...rules, { id: uid('r'), op: 'lt', value: null, target: 'fill', color: '#e34948' }])}>
        <Plus size={13} />
        添加规则
      </button>
      {rules.length > 0 && <div className="fmt-note">百分比按小数填，比如 80% 填 0.8。同一个位置有多条规则时，用最上面那条满足的。</div>}
    </div>
  );
}

export function PageLink({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const pages = useEditor((s) => s.doc.pages);
  const options = [{ value: '', label: '不跳转' }, ...pages.map((p) => ({ value: p.id, label: p.name }))];
  // 目标页被删了的话，按「不跳转」显示
  return <Select value={pages.some((p) => p.id === value) ? value : ''} onChange={onChange} options={options} />;
}

const SIDE_OPTIONS: { value: LinkSide; label: string }[] = [
  { value: 'top', label: '上边' },
  { value: 'right', label: '右边' },
  { value: 'bottom', label: '下边' },
  { value: 'left', label: '左边' },
];

export function LinkFormat({ link }: { link: LinkDef }) {
  const set = (fn: (l: LinkDef) => void, key?: string) => updateLink(link.id, fn, key ? `link:${link.id}:${key}` : undefined);
  return (
    <div className="pane-scroll">
      <div className="fmt-section open">
        <div className="fmt-head static">
          <span className="grow">连线</span>
        </div>
        <div className="fmt-body">
          <div className="prop-row">
            <span>线型</span>
            <Segmented
              value={link.type ?? 'step'}
              onChange={(v) => set((l) => void (l.type = v))}
              options={[
                { value: 'straight', label: '直线' },
                { value: 'step', label: '折线' },
                { value: 'curve', label: '曲线' },
              ]}
            />
          </div>
          <div className="prop-row">
            <span>箭头</span>
            <Segmented
              value={link.arrow ?? 'end'}
              onChange={(v) => set((l) => void (l.arrow = v))}
              options={[
                { value: 'none', label: '无' },
                { value: 'end', label: '单向' },
                { value: 'both', label: '双向' },
              ]}
            />
          </div>
          <div className="prop-row">
            <span>颜色</span>
            <ColorInput value={link.color} onChange={(c) => set((l) => void (l.color = c))} allowNone />
          </div>
          <div className="prop-row">
            <span>粗细</span>
            <NumberInput value={link.width ?? 1.6} min={0.5} max={8} step={0.5} suffix="px" onChange={(v) => set((l) => void (l.width = v ?? undefined), 'width')} />
          </div>
          <div className="prop-row">
            <span>虚线</span>
            <Toggle checked={!!link.dash} onChange={(v) => set((l) => void (l.dash = v))} label="虚线" />
          </div>
          <div className="prop-col">
            <span>线上的文字</span>
            <CommitInput value={link.label ?? ''} placeholder="比如：通过、驳回" onCommit={(v) => set((l) => void (l.label = v.trim() || undefined))} />
          </div>
          <div className="prop-row">
            <span>起点接在</span>
            <Select value={link.from.side} onChange={(v) => set((l) => void (l.from.side = v))} options={SIDE_OPTIONS} />
          </div>
          <div className="prop-row">
            <span>终点接在</span>
            <Select value={link.to.side} onChange={(v) => set((l) => void (l.to.side = v))} options={SIDE_OPTIONS} />
          </div>
          <div className="row" style={{ marginTop: 6 }}>
            <Button
              size="sm"
              icon={<ArrowLeftRight size={13} />}
              onClick={() =>
                set((l) => {
                  const from = l.from;
                  l.from = l.to;
                  l.to = from;
                })
              }
            >
              对调方向
            </Button>
            <Button size="sm" variant="ghost" icon={<Trash2 size={13} />} onClick={() => removeLink(link.id)}>
              删除连线
            </Button>
          </div>
        </div>
      </div>
      <div className="pane-empty">新画的连线会沿用这一页上一条连线的样式。</div>
    </div>
  );
}

export function MultiHint({ count }: { count: number }) {
  return (
    <div className="pane-scroll">
      <div className="pane-empty">
        已选中 {count} 个对象。
        <br />
        可以一起拖动、复制、删除；对齐、等距和层级在画布上方工具条的「排列」里。
        <br />
        只选中一个对象时，这里显示它的字段和格式。
      </div>
    </div>
  );
}
