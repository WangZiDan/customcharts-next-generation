// 模型视图：把表和字段画出来，从一张表的字段拖到另一张表的字段就建立了关联。
// 之后画布上的查询都按这些连线自动生成，不需要写 SQL。
import { memo, useCallback, useEffect, useId, useMemo, useRef, useState, useSyncExternalStore, type KeyboardEvent } from 'react';
import {
  Background,
  BaseEdge,
  ConnectionMode,
  Controls,
  EdgeLabelRenderer,
  Handle,
  MiniMap,
  Position,
  ReactFlow,
  getSmoothStepPath,
  useNodesState,
  type Connection,
  type Edge,
  type EdgeProps,
  type Node,
  type NodeProps,
  type ReactFlowInstance,
} from '@xyflow/react';
import '@xyflow/react/dist/style.css';
import { ChevronDown, ChevronUp, Eye, EyeOff, LayoutGrid, Plus, Table2, Trash2, View, Waypoints, X } from 'lucide-react';
import type { Card, ModelTable, Relationship } from '../../../shared/types.ts';
import { modelDiagnostics } from '../../../shared/model-diagnostics.ts';
import '../styles/model-diagnostics.css';
import { deriveColumnNames } from '../../../shared/naming.ts';
import { api } from '../api.ts';
import { Button, CommitInput, Empty, IconButton, Segmented, Toggle, confirmDialog, cx, toast } from '../ui.tsx';
import { TypeIcon } from './FieldsPane.tsx';
import { relationshipsFromKeys } from './GetData.tsx';
import '../styles/model-navigation.css';
import { relationshipNavigation } from './model-relationship-navigation.ts';
import { FieldDictionary } from './FieldDictionary.tsx';
import { addTables, isMeasureLike, removeTable, tableUsage, uid, useEditor } from './store.ts';
import { measuresUsingTable } from '../../../shared/measure-health.ts';

const NODE_W = 248;
const COLLAPSED = 12;
// Match the stacked navigator/canvas layout in model-navigation.css.
const NARROW_MODEL = '(max-width: 720px)';
function subscribeModelWidth(notify: () => void) {
  const media = window.matchMedia(NARROW_MODEL);
  media.addEventListener('change', notify);
  return () => media.removeEventListener('change', notify);
}
const isModelNarrow = () => window.matchMedia(NARROW_MODEL).matches;

interface TableData extends Record<string, unknown> {
  table: ModelTable;
  /** 参与了关联的字段 */
  linked: string[];
}
type TableNode = Node<TableData, 'table'>;

const TableNodeView = memo(function TableNodeView({ data, selected }: NodeProps<TableNode>) {
  const { table, linked } = data;
  const model = useEditor((s) => s.model);
  const [expanded, setExpanded] = useState(false);
  const linkedSet = new Set(linked);
  // 字段很多时先只显示一部分，参与关联的字段总是显示
  const all = table.columns;
  const shown = expanded || all.length <= COLLAPSED ? all : [...all.filter((c) => linkedSet.has(c.name)), ...all.filter((c) => !linkedSet.has(c.name))].slice(0, Math.max(COLLAPSED, linked.length));
  const order = new Map(all.map((c, i) => [c.name, i]));
  const list = [...shown].sort((a, b) => order.get(a.name)! - order.get(b.name)!);

  return (
    <div className={cx('tnode', selected && 'selected')}>
      <div className="tnode-head">
        {table.kind === 'view' ? <View size={14} /> : <Table2 size={14} />}
        <span className="ellipsis grow" title={`${table.schema}.${table.name}`}>
          {table.label || table.name}
        </span>
        {table.estRows !== null && table.estRows !== undefined && table.estRows >= 0 && <span className="tnode-rows">{table.estRows >= 10000 ? `${(table.estRows / 10000).toFixed(1)} 万行` : `${table.estRows} 行`}</span>}
      </div>
      <div className="tnode-body">
        {list.map((c) => (
          <div key={c.name} className={cx('tcol', linkedSet.has(c.name) && 'linked', c.hidden && 'hidden-col')} title={`${c.name}（${c.dbType}）${c.comment ? `\n${c.comment}` : ''}\n从这里拖到另一张表的字段上，建立关联`}>
            <Handle type="source" position={Position.Left} id={`${c.name}|l`} className="thandle" />
            <span className={cx('ficon', isMeasureLike(model, table, c) && 'measure')}>
              <TypeIcon dataType={c.dataType} measure={isMeasureLike(model, table, c)} />
            </span>
            <span className="ellipsis grow">{c.label || c.name}</span>
            {c.label && c.label !== c.name && <span className="tcol-raw ellipsis">{c.name}</span>}
            <Handle type="source" position={Position.Right} id={`${c.name}|r`} className="thandle" />
          </div>
        ))}
      </div>
      {all.length > COLLAPSED && (
        <button type="button" className="tnode-more nodrag" onClick={() => setExpanded((v) => !v)}>
          {expanded ? <ChevronUp size={12} /> : <ChevronDown size={12} />}
          {expanded ? '收起' : `显示全部 ${all.length} 个字段`}
        </button>
      )}
    </div>
  );
});

interface RelData extends Record<string, unknown> {
  rel: Relationship;
  dimmed?: boolean;
}
type RelEdge = Edge<RelData, 'rel'>;

const cardText = (c: Card) => (c === 'one' ? '1' : '＊');

function RelEdgeView({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, data, selected }: EdgeProps<RelEdge>) {
  const [path] = getSmoothStepPath({ sourceX, sourceY, targetX, targetY, sourcePosition, targetPosition, borderRadius: 10, offset: 22 });
  const rel = data!.rel;
  const off = (pos: Position) => (pos === Position.Left ? -16 : 16);
  return (
    <>
      <BaseEdge path={path} className={cx('rel-path', selected && 'selected', !rel.active && 'inactive', data?.dimmed && 'model-relation-dimmed')} interactionWidth={18} />
      <EdgeLabelRenderer>
        <span className={cx('rel-card', selected && 'selected', data?.dimmed && 'model-relation-dimmed')} style={{ transform: `translate(-50%,-50%) translate(${sourceX + off(sourcePosition)}px,${sourceY - 11}px)` }}>
          {cardText(rel.fromCard)}
        </span>
        <span className={cx('rel-card', selected && 'selected', data?.dimmed && 'model-relation-dimmed')} style={{ transform: `translate(-50%,-50%) translate(${targetX + off(targetPosition)}px,${targetY - 11}px)` }}>
          {cardText(rel.toCard)}
        </span>
      </EdgeLabelRenderer>
    </>
  );
}

const nodeTypes = { table: TableNodeView };
const edgeTypes = { rel: RelEdgeView };

function isNavigatorKey(e: KeyboardEvent) {
  return !e.defaultPrevented && !e.nativeEvent.isComposing && e.keyCode !== 229
    && !e.altKey && !e.ctrlKey && !e.metaKey && !e.shiftKey;
}

const normalize = (s: string) => s.toLowerCase().replace(/[_\s-]/g, '');
const singular = (s: string) => {
  const n = normalize(s);
  if (n.endsWith('ies')) return `${n.slice(0, -3)}y`;
  if (n.endsWith('ses') || n.endsWith('xes')) return n.slice(0, -2);
  return n.endsWith('s') ? n.slice(0, -1) : n;
};

function RelPanel({ rel, onClose, focusOnOpen = false }: { rel: Relationship; onClose: () => void; focusOnOpen?: boolean }) {
  const panel = useRef<HTMLDivElement>(null);
  useEffect(() => { if (focusOnOpen) { panel.current?.focus(); panel.current?.scrollIntoView({ block: "nearest" }); } }, [rel.id, focusOnOpen]);
  const model = useEditor((s) => s.model);
  const change = useEditor((s) => s.change);
  const from = model.tables.find((t) => t.id === rel.fromTable);
  const to = model.tables.find((t) => t.id === rel.toTable);
  if (!from || !to) return null;
  const patch = (fn: (r: Relationship) => void) =>
    change((d) => {
      const r = d.model.relationships.find((x) => x.id === rel.id);
      if (r) fn(r);
    });
  const cards = [
    { value: 'one' as Card, label: '一（不重复）' },
    { value: 'many' as Card, label: '多（有重复）' },
  ];
  const kind = rel.fromCard === 'many' && rel.toCard === 'many' ? '多对多' : rel.fromCard === 'one' && rel.toCard === 'one' ? '一对一' : rel.fromCard === 'many' ? '多对一' : '一对多';
  return (
    <div className="model-panel" ref={panel} tabIndex={-1} role="region" aria-label="关联配置">
      <div className="pane-head">
        <span>关联 · {kind}</span>
        <IconButton label="关闭" size="sm" onClick={onClose}>
          <X size={14} />
        </IconButton>
      </div>
      <div className="model-panel-body">
        <div className="rel-end">
          <b className="ellipsis">{from.label || from.name}</b>
          <span className="ellipsis">{rel.fromColumn}</span>
          <Segmented value={rel.fromCard} onChange={(v) => patch((r) => (r.fromCard = v))} options={cards} />
        </div>
        <div className="rel-link">对应</div>
        <div className="rel-end">
          <b className="ellipsis">{to.label || to.name}</b>
          <span className="ellipsis">{rel.toColumn}</span>
          <Segmented value={rel.toCard} onChange={(v) => patch((r) => (r.toCard = v))} options={cards} />
        </div>
        {rel.fromCard === 'many' && rel.toCard === 'many' && <div className="banner">两端都有重复值。系统会按「存在对应关系」处理；去重以分组粒度为准，跨组汇总不一定可相加。请确认基数和业务口径，通常更推荐通过一张不重复的中间表来连。</div>}
        <div className="prop-row" style={{ marginTop: 12 }}>
          <span>启用这条关联</span>
          <Toggle checked={rel.active} onChange={(v) => patch((r) => (r.active = v))} />
        </div>
        <Button
          variant="ghost"
          icon={<Trash2 size={14} />}
          onClick={() => {
            change((d) => {
              d.model.relationships = d.model.relationships.filter((r) => r.id !== rel.id);
            });
            onClose();
          }}
        >
          删除这条关联
        </Button>
      </div>
    </div>
  );
}

function TablePanel({ table, onClose }: { table: ModelTable; onClose: () => void }) {
  const [dictionary, setDictionary] = useState(false);
  const change = useEditor((s) => s.change);
  const patch = (fn: (t: ModelTable) => void, key?: string) =>
    change((d) => {
      const t = d.model.tables.find((x) => x.id === table.id);
      if (t) fn(t);
    }, key);
  const remove = async () => {
    const state = useEditor.getState();
    const used = tableUsage(state, table.id);
    const names = measuresUsingTable(state.model, table.id).map((m) => `「${m.name}」`);
    const measureText = names.length ? `以下 ${names.length} 个度量值引用了这张表，会被一起删除：${names.slice(0, 5).join("、")}${names.length > 5 ? " 等" : ""}。` : "";
    const ok = await confirmDialog({
      title: `从模型里移除「${table.label || table.name}」？`,
      body: (used ? `报表里有 ${used} 处用到了这张表的字段，移除后这些字段会一起从视觉对象和筛选里去掉。` : '只是从这个报表的模型里移除。') + measureText + '数据库里的表不受影响，可撤销。',
      okText: '移除',
      danger: true,
    });
    if (!ok) return;
    removeTable(table.id);
    onClose();
  };
  return (
    <div className="model-panel">
      <div className="pane-head">
        <span>表属性</span>
        <IconButton label="关闭" size="sm" onClick={onClose}>
          <X size={14} />
        </IconButton>
      </div>
      <div className="model-panel-body">
        <Button onClick={() => setDictionary(true)}>字段整理 / 按注释起名</Button>
        {dictionary && <FieldDictionary table={table} onClose={() => setDictionary(false)} />}
        <div className="prop-col">
          <span>显示名</span>
          <CommitInput value={table.label ?? ''} placeholder={table.name} onCommit={(v) => patch((t) => (t.label = v.trim() || undefined))} />
        </div>
        <div className="fmt-note">
          数据库里的名字：{table.schema}.{table.name}
        </div>
        <div className="prop-col"><span>表的说明</span><textarea className="input" rows={3} value={table.description ?? ''} placeholder={table.comment || '补充这张表的用途'} onChange={(e) => patch((t) => (t.description = e.target.value || undefined), `table-desc:${table.id}`)} /></div>
        <div className="prop-col">
          <span>字段（可改显示名、隐藏不用的字段）</span>
          <div className="col-list">
            {table.columns.map((c) => (
              <div key={c.name} className={cx('col-edit', c.hidden && 'hidden-col')}>
                <span className="ficon">
                  <TypeIcon dataType={c.dataType} />
                </span>
                <CommitInput
                  value={c.label ?? ''}
                  placeholder={c.name}
                  title={`${c.name}（${c.dbType}）${c.comment ? `\n${c.comment}` : ''}`}
                  onCommit={(v) => patch((t) => void (t.columns.find((x) => x.name === c.name)!.label = v.trim() || undefined))}
                />
                <IconButton label={c.hidden ? '取消隐藏' : '在字段列表里隐藏'} size="sm" onClick={() => patch((t) => void (t.columns.find((x) => x.name === c.name)!.hidden = c.hidden ? undefined : true))}>
                  {c.hidden ? <EyeOff size={13} /> : <Eye size={13} />}
                </IconButton>
              </div>
            ))}
          </div>
        </div>
        {table.columns.some((c) => c.comment && !c.label) && (
          <Button
            variant="ghost"
            onClick={() =>
              patch((t) => {
                const labels = deriveColumnNames(t.columns);
                for (const c of t.columns) if (!c.label) c.label = labels.get(c.name);
              })
            }
          >
            按注释起名（只填空白）
          </Button>
        )}
        <Button variant="ghost" icon={<Trash2 size={14} />} onClick={remove}>
          从模型里移除这张表
        </Button>
      </div>
    </div>
  );
}

export function ModelView({ onAddTables }: { onAddTables: () => void }) {
  const model = useEditor((s) => s.model);
  const change = useEditor((s) => s.change);
  const datasourceId = useEditor((s) => s.datasourceId);
  const [nodes, setNodes, onNodesChange] = useNodesState<TableNode>([]);
  const [selRel, setSelRel] = useState<string | null>(null);
  const [selTable, setSelTable] = useState<string | null>(null);
  const [detecting, setDetecting] = useState(false);
  const [flow, setFlow] = useState<ReactFlowInstance<TableNode, RelEdge> | null>(null);
  const narrow = useSyncExternalStore(subscribeModelWidth, isModelNarrow);
  const layout = narrow ? 'narrow' : 'wide';
  const [mapVisibility, setMapVisibility] = useState({ narrow: false, wide: true });
  const hasMap = model.tables.length > 6;
  const mapVisible = mapVisibility[layout];
  const mapId = useId();
  const [search, setSearch] = useState('');
  const [navigation, setNavigation] = useState<'tables' | 'relationships'>('tables');
  const [relationshipSearch, setRelationshipSearch] = useState('');
  const [relationshipFocus, setRelationshipFocus] = useState(false);
  const searchInput = useRef<HTMLInputElement>(null);
  const searchResults = useRef<HTMLDivElement>(null);
  const searchHintId = useId();
  const relationTrigger = useRef<HTMLButtonElement | null>(null);
  const relationshipItems = useMemo(() => relationshipNavigation(model.tables, model.relationships, relationshipSearch), [model.tables, model.relationships, relationshipSearch]);
  const [focusTable, setFocusTable] = useState<string | null>(null);
  const focus = model.tables.find((t) => t.id === focusTable);
  const neighborhood = useMemo(() => {
    const tables = new Set<string>();
    const relationships = new Set<string>();
    if (focus) {
      tables.add(focus.id);
      for (const r of model.relationships) {
        if (r.fromTable === focus.id || r.toTable === focus.id) {
          tables.add(r.fromTable);
          tables.add(r.toTable);
          relationships.add(r.id);
        }
      }
    }
    return { tables, relationships };
  }, [focus, model.relationships]);
  const matches = useMemo(() => {
    const terms = search.trim().toLocaleLowerCase().split(/\s+/).filter(Boolean);
    return model.tables.filter((t) => {
      const text = `${t.schema}.${t.name} ${t.label ?? ''}`.toLocaleLowerCase();
      return terms.every((term) => text.includes(term));
    });
  }, [model.tables, search]);
  const selectTable = (id: string, locate = false) => {
    setRelationshipFocus(false);
    setSelTable(id);
    setSelRel(null);
    setNodes((cur) => cur.map((n) => ({ ...n, selected: n.id === id })));
    if (focus) setFocusTable(id);
    if (locate) void flow?.fitView({ nodes: [{ id }], padding: 0.35, maxZoom: 1, duration: 300 });
  };
  const displayNodes = useMemo(() => nodes.map((n) => ({
    ...n,
    className: focus && !neighborhood.tables.has(n.id) ? 'model-table-dimmed' : undefined,
  })), [nodes, focus, neighborhood]);

  const linkedBy = useMemo(() => {
    const m = new Map<string, Set<string>>();
    const add = (t: string, c: string) => {
      const s = m.get(t);
      if (s) s.add(c);
      else m.set(t, new Set([c]));
    };
    for (const r of model.relationships) {
      add(r.fromTable, r.fromColumn);
      add(r.toTable, r.toColumn);
    }
    return m;
  }, [model.relationships]);

  // 模型变了就同步到画布上的节点；位置以模型里保存的为准
  useEffect(() => {
    setNodes((cur) => {
      const selected = new Set(cur.filter((n) => n.selected).map((n) => n.id));
      return model.tables.map((t) => ({
        id: t.id,
        type: 'table' as const,
        position: { x: t.x, y: t.y },
        data: { table: t, linked: [...(linkedBy.get(t.id) ?? [])] },
        selected: selected.has(t.id),
        width: NODE_W,
      }));
    });
  }, [model.tables, linkedBy, setNodes]);

  const pos = useMemo(() => new Map(nodes.map((n) => [n.id, n.position.x])), [nodes]);
  const edges = useMemo<RelEdge[]>(
    () =>
      model.relationships.map((r) => {
        // 两张表谁在左，线就从它的右边出、接到另一张的左边；上下叠着的两张表都从右边走，免得线穿过表
        const fx = pos.get(r.fromTable) ?? 0;
        const tx = pos.get(r.toTable) ?? 0;
        const stacked = Math.abs(fx - tx) < NODE_W * 0.8;
        const leftToRight = fx <= tx;
        return {
          id: r.id,
          type: 'rel' as const,
          source: r.fromTable,
          target: r.toTable,
          sourceHandle: `${r.fromColumn}|${stacked || leftToRight ? 'r' : 'l'}`,
          targetHandle: `${r.toColumn}|${stacked || !leftToRight ? 'r' : 'l'}`,
          data: { rel: r, dimmed: !!focus && !neighborhood.relationships.has(r.id) },
          selected: r.id === selRel,
        };
      }),
    [model.relationships, pos, selRel, focus, neighborhood],
  );

  const colInfo = (tableId: string, column: string) => {
    const t = useEditor.getState().model.tables.find((x) => x.id === tableId)!;
    return { schema: t.schema, name: t.name, column };
  };

  const onConnect = useCallback(
    (c: Connection) => {
      if (!c.source || !c.target || !c.sourceHandle || !c.targetHandle || c.source === c.target) return;
      const fromColumn = c.sourceHandle.replace(/\|[lr]$/, '');
      const toColumn = c.targetHandle.replace(/\|[lr]$/, '');
      const cur = useEditor.getState().model.relationships;
      const dup = cur.some(
        (r) => (r.fromTable === c.source && r.fromColumn === fromColumn && r.toTable === c.target && r.toColumn === toColumn) || (r.fromTable === c.target && r.fromColumn === toColumn && r.toTable === c.source && r.toColumn === fromColumn),
      );
      if (dup) return toast('这两个字段之间已经有关联了');
      const rel: Relationship = { id: uid('rel'), fromTable: c.source, fromColumn, fromCard: 'many', toTable: c.target, toColumn, toCard: 'one', active: true };
      change((d) => void d.model.relationships.push(rel));
      setRelationshipFocus(false);
      setSelRel(rel.id);
      setSelTable(null);
      // 查一下两端的值有没有重复，自动判断哪边是「一」哪边是「多」
      api.cardinality(datasourceId, colInfo(c.source, fromColumn), colInfo(c.target, toColumn)).then(
        (r) =>
          useEditor.getState().change((d) => {
            const x = d.model.relationships.find((y) => y.id === rel.id);
            if (x) {
              x.fromCard = r.a;
              x.toCard = r.b;
            }
          }, `rel:${rel.id}`),
        () => toast('没能自动判断两端是「一」还是「多」，请在右侧手动确认', 'error'),
      );
    },
    [change, datasourceId],
  );

  const autoDetect = async () => {
    setDetecting(true);
    try {
      const m = useEditor.getState().model;
      const { foreignKeys } = await api.columns(datasourceId, m.tables.map((t) => ({ schema: t.schema, name: t.name })));
      const found = relationshipsFromKeys(m.tables, foreignKeys);
      const has = (a: string, ac: string, b: string, bc: string) =>
        [...m.relationships, ...found].some((r) => (r.fromTable === a && r.fromColumn === ac && r.toTable === b && r.toColumn === bc) || (r.fromTable === b && r.fromColumn === bc && r.toTable === a && r.toColumn === ac));
      // 没有外键约束的库：按命名猜（订单表里的 customer_id ↔ 客户表的 id / customer_id），再查数据确认「一」的那端确实不重复
      const candidates: { a: ModelTable; ac: string; b: ModelTable; bc: string }[] = [];
      for (const b of m.tables) {
        const base = singular(b.name);
        const key = b.columns.find((c) => normalize(c.name) === `${base}id`) ?? b.columns.find((c) => normalize(c.name) === 'id');
        if (!key) continue;
        for (const a of m.tables) {
          if (a.id === b.id) continue;
          const fk = a.columns.find((c) => normalize(c.name) === `${base}id` && c.dataType === key.dataType);
          if (fk && !has(a.id, fk.name, b.id, key.name)) candidates.push({ a, ac: fk.name, b, bc: key.name });
        }
      }
      for (const c of candidates.slice(0, 40)) {
        try {
          const r = await api.cardinality(datasourceId, { schema: c.a.schema, name: c.a.name, column: c.ac }, { schema: c.b.schema, name: c.b.name, column: c.bc });
          if (r.b === 'one') found.push({ id: uid('rel'), fromTable: c.a.id, fromColumn: c.ac, fromCard: r.a, toTable: c.b.id, toColumn: c.bc, toCard: 'one', active: true });
        } catch {
          /* 这一对查不了就跳过 */
        }
      }
      const before = m.relationships.length;
      addTables([], found);
      const added = useEditor.getState().model.relationships.length - before;
      toast(added ? `自动连上了 ${added} 条关联，请检查是否符合预期` : '没有发现新的关联，可以手动从字段拖线', added ? 'success' : 'info');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setDetecting(false);
    }
  };

  const autoLayout = () => {
    change((d) => {
      const degree = new Map<string, number>();
      for (const r of d.model.relationships) {
        degree.set(r.fromTable, (degree.get(r.fromTable) ?? 0) + 1);
        degree.set(r.toTable, (degree.get(r.toTable) ?? 0) + 1);
      }
      const sorted = [...d.model.tables].sort((a, b) => (degree.get(b.id) ?? 0) - (degree.get(a.id) ?? 0));
      const cols = Math.max(2, Math.min(5, Math.ceil(Math.sqrt(sorted.length))));
      const heights = new Array(cols).fill(40);
      for (const t of sorted) {
        let c = 0;
        for (let i = 1; i < cols; i++) if (heights[i] < heights[c]) c = i;
        t.x = 40 + c * (NODE_W + 90);
        t.y = heights[c];
        heights[c] += 70 + Math.min(t.columns.length, COLLAPSED) * 27 + 40;
      }
    });
  };

  const rel = model.relationships.find((r) => r.id === selRel);
  const table = model.tables.find((t) => t.id === selTable);
  const diagnostics = useMemo(() => modelDiagnostics(model, selTable ?? undefined), [model, selTable]);
  const findingTables = navigation === 'tables';

  function enterResults(e: KeyboardEvent<HTMLInputElement>) {
    if (!isNavigatorKey(e) || (e.key !== 'ArrowDown' && e.key !== 'Enter')) return;
    const first = searchResults.current?.querySelector<HTMLButtonElement>('button:enabled');
    if (first) {
      e.preventDefault();
      first.focus();
    }
  }

  function moveInResults(e: KeyboardEvent<HTMLDivElement>) {
    if (!isNavigatorKey(e) || !(e.target instanceof HTMLButtonElement)) return;
    const rows = Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('button:enabled'));
    const index = rows.indexOf(e.target);
    if (index < 0) return;
    let next: HTMLElement | null;
    switch (e.key) {
      case 'ArrowDown': next = rows[Math.min(index + 1, rows.length - 1)]; break;
      case 'ArrowUp': next = index === 0 ? searchInput.current : rows[index - 1]; break;
      case 'Home': next = rows[0]; break;
      case 'End': next = rows[rows.length - 1]; break;
      case 'Escape': next = searchInput.current; break;
      default: return;
    }
    e.preventDefault();
    e.stopPropagation();
    next?.focus();
  }

  function closeRelationship() {
    setSelRel(null);
    setRelationshipFocus(false);
    if (relationshipFocus) {
      const trigger = relationTrigger.current;
      if (trigger?.isConnected && !trigger.disabled) trigger.focus();
      else searchInput.current?.focus();
    }
  }

  return (
    <div className="model-view model-navigation-view">
      <aside className="model-navigator" aria-label="模型表导航">
        <div className="model-navigation-switch" role="group" aria-label="模型导航类型">
          <button type="button" aria-pressed={navigation === 'tables'} onClick={() => setNavigation('tables')}>表 · {model.tables.length}</button>
          <button type="button" aria-pressed={navigation === 'relationships'} onClick={() => setNavigation('relationships')}>关联 · {model.relationships.length}</button>
        </div>
        {findingTables && <div className="model-nav-heading"><strong>模型表</strong><span>{model.tables.length}</span></div>}
        <label className="model-nav-search">
          <span>{findingTables ? '搜索表' : '搜索关联'}</span>
          <input ref={searchInput} type="search"
            aria-label={findingTables ? '按架构、表名或显示名搜索表' : '按表、字段、基数或状态搜索关联'}
            aria-describedby={searchHintId} placeholder={findingTables ? '架构、表名或显示名' : '表、字段、基数或状态'}
            value={findingTables ? search : relationshipSearch}
            onChange={e => (findingTables ? setSearch : setRelationshipSearch)(e.target.value)}
            onKeyDown={enterResults} />
        </label>
        <p className="model-nav-keys" id={searchHintId}>↓ / Enter 进入结果 · Esc 返回搜索</p>
        <div className="model-nav-count" role="status">
          {findingTables && <>{search.trim() ? `${matches.length} / ${model.tables.length} 张表` : `${model.tables.length} 张表`} · </>}
          {!findingTables && `${relationshipItems.length} / `}{model.relationships.length} 条关联
        </div>
        <div key={navigation} ref={searchResults} className={cx('model-nav-results', !findingTables && 'model-relationship-results')}
          aria-label={findingTables ? '表搜索结果' : '关联搜索结果'} onKeyDown={moveInResults}>
          {findingTables ? matches.map((t) => (
            <button key={t.id} type="button" className={cx('model-nav-table', selTable === t.id && 'is-selected')} aria-pressed={selTable === t.id} aria-label={`选择并定位 ${t.label || t.name}，${t.schema}.${t.name}`} onClick={() => selectTable(t.id, true)}>
              <Table2 size={15} aria-hidden="true" />
              <span><strong>{t.label || t.name}</strong><small>{t.schema}.{t.name}</small></span>
            </button>
          )) : relationshipItems.map(item => (
            <button key={item.rel.id} type="button" className={cx('model-nav-table model-nav-relationship', selRel === item.rel.id && 'is-selected')} disabled={!item.available} aria-pressed={selRel === item.rel.id} onClick={e => { relationTrigger.current = e.currentTarget; setRelationshipFocus(true); setSelRel(item.rel.id); setSelTable(null); }}>
              <span><strong>{item.fromLabel}</strong><small>→ {item.toLabel}</small><small>{item.cardinality} · {item.status}{!item.available ? ' · 端点表缺失' : ''}</small></span>
            </button>
          ))}
          {findingTables && !matches.length && <p className="model-nav-no-results">{model.tables.length ? '没有匹配的表' : '添加表后可在这里搜索和定位'}</p>}
          {!findingTables && !relationshipItems.length && <p className="model-nav-no-results">{model.relationships.length ? '没有匹配的关联' : '从字段连线建立关联后，可在这里查找'}</p>}
        </div>
        <div className="model-nav-focus">
          <button type="button" className="model-focus-toggle" aria-pressed={!!focus} disabled={!table && !focus} onClick={() => setFocusTable(focus ? null : table?.id ?? null)}> {focus ? '退出关联聚焦' : '聚焦所选表的关联'}</button>
          {focus ? <>
            <p title={focus.label || focus.name}>聚焦：{focus.label || focus.name}</p>
            <span role="status">{neighborhood.tables.size} 张表 · {neighborhood.relationships.size} 条直接关联</span>
            <button type="button" className="model-focus-clear" onClick={() => setFocusTable(null)} aria-label="清除关联聚焦，恢复所有表和关联的显示">清除聚焦</button>
          </> : <p>选择一张表，突出显示它与直接关联的表。</p>}
        </div>
        <details className="model-diagnostics">
          <summary>模型检查 · {diagnostics.length} 项提示</summary>
          <p>只读检查，不会修改关联或查询口径。选择表后检查从该表出发的同代价路径；不代表全部查询已验证。</p>
          <p>「一 / 多」来自模型配置，本检查不连接数据库验证唯一性。数据变化后请重新确认基数。</p>
          {diagnostics.length ? <ul>
            {diagnostics.slice(0, 30).map((item, index) => <li key={`${item.code}:${index}`} data-severity={item.severity}>
              <span className="model-diagnostic-level">{item.severity === 'error' ? '需修复' : '请检查'}</span>
              <span>{item.message}</span>
              {item.relationshipId && model.relationships.some((r) => r.id === item.relationshipId && model.tables.some((t) => t.id === r.fromTable) && model.tables.some((t) => t.id === r.toTable))
                ? <button type="button" onClick={() => { setRelationshipFocus(false); setSelRel(item.relationshipId!); setSelTable(null); }}>检查关联</button>
                : item.tableId && <button type="button" onClick={() => selectTable(item.tableId!, true)}>定位表</button>}
            </li>)}
          </ul> : <p>当前检查范围内未发现结构或路径问题。</p>}
          {diagnostics.length > 30 && <p>共 {diagnostics.length} 项，先显示前 30 项。处理后其余提示会继续显示。</p>}
        </details>
      </aside>
      <div className="model-canvas">
        <div className={cx('studio-model-summary', hasMap && 'has-minimap')}>
          <div><strong>关系工作室</strong><p>从字段连线建立关系。先核对基数，再用于汇总。</p></div>
          <span>{model.relationships.filter(r => r.active).length} 条启用关系 · {diagnostics.length} 项待检查</span>
          {hasMap && (
            <Button size="sm" className="model-minimap-toggle" aria-expanded={mapVisible} aria-controls={mapId}
              onClick={() => setMapVisibility(current => ({ ...current, [layout]: !current[layout] }))}>
              {mapVisible ? '收起小地图' : '显示小地图'}
            </Button>
          )}
          <div className="model-toolbar">
            <Button variant="primary" size="sm" icon={<Plus size={14} />} onClick={onAddTables}>
              添加表
            </Button>
            <Button size="sm" icon={<Waypoints size={14} />} onClick={autoDetect} loading={detecting} disabled={model.tables.length < 2}>
              自动检测关联
            </Button>
            <Button size="sm" icon={<LayoutGrid size={14} />} onClick={autoLayout} disabled={!model.tables.length}>
              整理布局
            </Button>
          </div>
        </div>
        <ReactFlow
          nodes={displayNodes}
          onInit={setFlow}
          edges={edges}
          nodeTypes={nodeTypes}
          edgeTypes={edgeTypes}
          onNodesChange={onNodesChange}
          onConnect={onConnect}
          connectionMode={ConnectionMode.Loose}
          onNodeDragStop={(_e, node) =>
            change((d) => {
              const t = d.model.tables.find((x) => x.id === node.id);
              if (t) {
                t.x = Math.round(node.position.x);
                t.y = Math.round(node.position.y);
              }
            })
          }
          onNodeClick={(_e, node) => selectTable(node.id)}
          onEdgeClick={(_e, edge) => {
            setRelationshipFocus(false);
            setSelRel(edge.id);
            setSelTable(null);
          }}
          onPaneClick={() => {
            setSelRel(null);
            setSelTable(null);
          }}
          deleteKeyCode={null}
          minZoom={0.2}
          maxZoom={1.6}
          fitView
          fitViewOptions={{ padding: 0.18, maxZoom: 1 }}
          proOptions={{ hideAttribution: true }}
          connectionLineStyle={{ stroke: '#2563c5', strokeWidth: 2 }}
          nodesConnectable
          elementsSelectable
        >
          <Background gap={20} size={1} color="#dce2eb" />
          <Controls showInteractive={false} position="bottom-left" />
          {hasMap && <div id={mapId} hidden={!mapVisible}>
            {mapVisible && <MiniMap pannable zoomable ariaLabel="模型小地图" position="bottom-right"
              style={narrow ? { width: 128, height: 96 } : undefined}
              nodeColor={(node) => focus && !neighborhood.tables.has(node.id) ? '#e2e8f0' : '#7da5df'} maskColor="rgba(244,246,249,0.7)" />}
          </div>}
        </ReactFlow>
        {!model.tables.length && (
          <div className="model-empty">
            <Empty icon={<Table2 size={26} />} title="先把要用的表加进来">
              <p>选好表以后，从一张表的字段拖一条线到另一张表的字段，就建立了关联。之后做图时系统按这些连线自己取数，不用写 SQL。</p>
              <Button variant="primary" icon={<Plus size={14} />} onClick={onAddTables}>
                添加表
              </Button>
            </Empty>
          </div>
        )}
        {model.tables.length > 1 && !model.relationships.length && <div className="model-tip">从一张表的字段拖到另一张表的字段上，就能把两张表连起来；也可以点「自动检测关联」。</div>}
      </div>
      {rel && <RelPanel rel={rel} focusOnOpen={relationshipFocus} onClose={closeRelationship} />}
      {table && !rel && <TablePanel table={table} onClose={() => setSelTable(null)} />}
    </div>
  );
}
