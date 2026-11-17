// 流程卡片：一个可以改形状和颜色的卡片，里面是图标、标题、主内容、说明四块。
// 主内容和说明可以是手写的文字，也可以绑字段显示实时的数字；颜色可以按数值变化；点击可以跳到另一页。
import { useEffect, useRef, useState } from 'react';
import type { CSSProperties, ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';
import type { Cell, FlowRule, ResultField, Visual, VisualData } from '../../../shared/types.ts';
import type { VisualFormat } from './defaults.ts';
import { FlowIcon } from './flowIcons.tsx';
import { formatNumber } from './format.ts';
import { useHost } from './host.tsx';
import { inkOn, type ChartTheme } from './theme.ts';

/** 规则从上到下看，每个位置（底色 / 边框 / 主内容）用第一条满足的 */
export function matchRules(rules: FlowRule[] | undefined, value: number | null): Partial<Record<FlowRule['target'], string>> {
  const out: Partial<Record<FlowRule['target'], string>> = {};
  if (value === null || !rules?.length) return out;
  for (const r of rules) {
    if (out[r.target] || !r.color || r.value === null || r.value === undefined) continue;
    const hit =
      r.op === 'lt'
        ? value < r.value
        : r.op === 'lte'
          ? value <= r.value
          : r.op === 'gt'
            ? value > r.value
            : r.op === 'gte'
              ? value >= r.value
              : r.op === 'eq'
                ? value === r.value
                : r.value2 !== null && r.value2 !== undefined && value >= Math.min(r.value, r.value2) && value <= Math.max(r.value, r.value2);
    if (hit) out[r.target] = r.color;
  }
  return out;
}

function shapeNode(shape: string, w: number, h: number, radius: number, sw: number, attrs: Record<string, unknown>): ReactNode {
  const i = sw / 2;
  const iw = Math.max(1, w - sw);
  const ih = Math.max(1, h - sw);
  if (shape === 'ellipse') return <ellipse cx={w / 2} cy={h / 2} rx={iw / 2} ry={ih / 2} {...attrs} />;
  if (shape === 'diamond') return <polygon points={`${w / 2},${i} ${w - i},${h / 2} ${w / 2},${h - i} ${i},${h / 2}`} {...attrs} />;
  if (shape === 'parallelogram') {
    const k = Math.min(28, w * 0.16);
    return <polygon points={`${i + k},${i} ${w - i},${i} ${w - i - k},${h - i} ${i},${h - i}`} {...attrs} />;
  }
  const r = shape === 'rect' ? 0 : shape === 'pill' ? ih / 2 : Math.min(radius, iw / 2, ih / 2);
  return <rect x={i} y={i} width={iw} height={ih} rx={r} ry={r} {...attrs} />;
}

/** 斜边和圆边的形状，文字要离边远一点才不会压到线 */
function contentPadding(shape: string, w: number, h: number): string {
  if (shape === 'diamond') return `${Math.round(h * 0.2)}px ${Math.round(w * 0.2)}px`;
  if (shape === 'ellipse') return `${Math.round(h * 0.14)}px ${Math.round(w * 0.14)}px`;
  if (shape === 'parallelogram') return `8px ${Math.round(Math.min(28, w * 0.16)) + 8}px`;
  if (shape === 'pill') return `6px ${Math.round(Math.min(h / 2, 22))}px`;
  return '8px 12px';
}

function show(v: Cell | undefined, f: ResultField | undefined): string {
  if (v === null || v === undefined) return '—';
  return typeof v === 'number' ? formatNumber(v, f?.format ?? {}, true) : String(v);
}

interface Props {
  visual: Visual;
  fmt: VisualFormat;
  data: VisualData | null;
  error: string | null;
  theme: ChartTheme;
}

export function FlowCard({ visual, fmt, data, error, theme }: Props) {
  const host = useHost();
  const f = fmt.flow;
  const { w, h } = visual;
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const area = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    if (editing) area.current?.select();
  }, [editing]);

  const mainBound = !!visual.wells.values?.length;
  const subBound = !!visual.wells.sub?.length;
  const fields = data?.main.fields ?? [];
  const row = data?.main.rows[0];
  const mainIdx = fields.findIndex((x) => x.well === 'values');
  const subIdx = fields.findIndex((x) => x.well === 'sub');
  const mainValue = mainIdx >= 0 ? (row?.[mainIdx] ?? null) : null;
  const pending = (mainBound || subBound) && !data && !error;

  const ruled = matchRules(f.rules as FlowRule[], typeof mainValue === 'number' ? mainValue : null);
  const fill = ruled.fill ?? f.fill ?? theme.surface;
  const stroke = ruled.stroke ?? f.stroke ?? theme.border;
  // 自己定了底色时，没单独指定颜色的文字跟着底色取深浅，保证看得清
  const custom = !!(ruled.fill ?? f.fill);
  const ink = custom ? inkOn(fill) : theme.text;
  const ink2 = custom ? ink : theme.text2;

  const titleText = f.title.text || (mainBound && mainIdx >= 0 ? (fields[mainIdx]?.label ?? '') : '');
  const mainText = mainBound ? (error ? '出错了' : pending ? '…' : show(mainValue, fields[mainIdx])) : f.main.text;
  const subValue = subBound ? (error ? '' : pending ? '…' : show(subIdx >= 0 ? row?.[subIdx] : null, fields[subIdx])) : '';
  const subText = subBound ? [f.sub.text, subValue].filter(Boolean).join(' ') : f.sub.text;

  const blocks = {
    title: f.title.show && !!titleText,
    main: f.main.show && !!mainText,
    sub: f.sub.show && !!subText,
  };
  const empty = !blocks.title && !blocks.main && !blocks.sub && !f.icon.show;

  const link = f.link && host.gotoPage ? f.link : '';
  const commit = () => {
    setEditing(false);
    if (draft !== f.title.text) host.editText?.(visual, draft);
  };

  const sw = Math.max(0, f.strokeWidth);
  const justify = f.valign === 'top' ? 'flex-start' : f.valign === 'bottom' ? 'flex-end' : 'center';
  const items = f.align === 'left' ? 'flex-start' : f.align === 'right' ? 'flex-end' : 'center';
  const row2 = f.iconPos === 'left';
  const body: CSSProperties = {
    padding: contentPadding(f.shape, w, h),
    flexDirection: row2 ? 'row' : 'column',
    justifyContent: row2 ? items : justify,
    alignItems: row2 ? justify : items,
    textAlign: f.align as CSSProperties['textAlign'],
    color: ink,
    cursor: link && !host.editable ? 'pointer' : undefined,
  };

  return (
    <div
      className={`flow-card${link ? ' linked' : ''}`}
      role={link && !host.editable ? 'button' : undefined}
      tabIndex={link && !host.editable ? 0 : undefined}
      onKeyDown={(event) => {
        if (link && !host.editable && (event.key === 'Enter' || event.key === ' ')) {
          event.preventDefault();
          host.gotoPage?.(link);
        }
      }}
      title={error ?? (link ? (host.editable ? '按住 Ctrl 点击，跳到设置的那一页' : '点击跳转') : undefined)}
      onDoubleClick={() => {
        if (!host.editText || editing) return;
        setDraft(f.title.text);
        setEditing(true);
      }}
      onClick={(e) => {
        if (link && (!host.editable || e.ctrlKey || e.metaKey)) host.gotoPage?.(link);
      }}
    >
      <svg className="flow-shape" width={w} height={h} viewBox={`0 0 ${w} ${h}`} style={f.shadow ? { filter: theme.mode === 'dark' ? 'drop-shadow(0 4px 10px rgba(0,0,0,.5))' : 'drop-shadow(0 2px 6px rgba(20,18,14,.14))' } : undefined}>
        {shapeNode(f.shape, w, h, f.radius, sw, { fill, stroke: sw ? stroke : 'none', strokeWidth: sw, strokeDasharray: f.dash ? `${sw * 4} ${sw * 3}` : undefined, strokeLinejoin: 'round' })}
      </svg>
      {editing ? (
        <textarea
          ref={area}
          className="flow-edit"
          autoFocus
          value={draft}
          style={{ fontSize: f.title.fontSize, fontWeight: f.title.bold ? 650 : 400, textAlign: f.align as CSSProperties['textAlign'] }}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commit}
          onPointerDown={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            e.stopPropagation();
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault();
              commit();
            }
            if (e.key === 'Escape') setEditing(false);
          }}
        />
      ) : (
        <div className="flow-body" style={body}>
          {f.icon.show && (
            <span className="flow-icon" style={{ color: f.icon.color ?? (custom ? ink : theme.accent) }}>
              <FlowIcon name={f.icon.name} size={f.icon.size} />
            </span>
          )}
          {(blocks.title || blocks.main || blocks.sub) && (
            <div className="flow-text" style={{ alignItems: items }}>
              {blocks.title && (
                <div className="flow-title" style={{ fontSize: f.title.fontSize, fontWeight: f.title.bold ? 650 : 400, color: f.title.color ?? ink }}>
                  {titleText}
                </div>
              )}
              {blocks.main && (
                <div className="flow-main" style={{ fontSize: f.main.fontSize, fontWeight: f.main.bold ? 700 : 400, color: ruled.main ?? f.main.color ?? ink }}>
                  {mainText}
                </div>
              )}
              {blocks.sub && (
                <div className="flow-sub" style={{ fontSize: f.sub.fontSize, color: f.sub.color ?? ink2, opacity: f.sub.color || !custom ? 1 : 0.78 }}>
                  {subText}
                </div>
              )}
            </div>
          )}
          {empty && host.editable && <div className="flow-hint">双击输入文字</div>}
        </div>
      )}
      {link && (
        <span className="flow-link-mark" style={{ color: ink2 }}>
          <ArrowUpRight size={12} />
        </span>
      )}
    </div>
  );
}
