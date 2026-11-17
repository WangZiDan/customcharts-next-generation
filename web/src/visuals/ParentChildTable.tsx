import { ScrollableGrid } from "./ScrollableGrid.tsx";
import { Fragment, useEffect, useRef, useState } from "react";
import { ChevronDown, ChevronRight } from "lucide-react";
import type { Cell, Visual, VisualData } from "../../../shared/types.ts";
import { parentChildRelationship } from "../../../shared/visuals.ts";
import { api } from "../api.ts";
import { gridVars, TableVisual } from "./Grid.tsx";
import { ActiveFilters } from "./VisualHelp.tsx";
import { formatCell } from "./format.ts";
import { interactionFilters, queryRequest, useHost } from "./host.tsx";
import type { VisualFormat } from "./defaults.ts";
import type { ChartTheme } from "./theme.ts";
import "../styles/parent-child-table.css";

interface Props {
  visual: Visual;
  data: VisualData | null;
  loading: boolean;
  fmt: VisualFormat;
  theme: ChartTheme;
}

export function ParentChildTable(props: Props) {
  const host = useHost();
  const { visual, data, loading } = props;
  if (!parentChildRelationship(host.model, visual)) return <div className="parent-child-message" role="status">
    请选择模型中启用的直接一对多关联，一端为父表，多端为子表。
  </div>;
  if (!visual.wells.columns?.length || !visual.wells.children?.length) return <div className="parent-child-message" role="status">
    请在「父列」放入父表字段，在「子列」放入子表字段；展开父行时加载对应子表。
  </div>;
  // 父请求重取期间卸载行状态，旧子请求即使稍后完成也不会污染新查询。
  if (loading || !data) return <div className="parent-child-message" role="status">正在加载父表…</div>;
  return <ParentRows {...props} data={data} />;
}

type ChildState = { loading: boolean; data?: VisualData; error?: string };
function ParentRows({ visual, data, fmt, theme }: Props & { data: VisualData }) {
  const host = useHost();
  const interaction = interactionFilters(host, visual.id);
  const request = queryRequest(host, visual, interaction.extra, { drill: interaction.drill });
  // 包含模式、报表、模型、井、关联及所有筛选；刷新令牌强制失效。
  const scope = JSON.stringify([request, host.refreshToken]);
  return <ParentRowsScope key={scope} visual={visual} data={data} fmt={fmt} theme={theme} request={request} />;
}

function ParentRowsScope({ visual, data, fmt, theme, request }: Omit<Props, "loading"> & {
  data: VisualData;
  request: ReturnType<typeof queryRequest>;
}) {
  const host = useHost();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const [children, setChildren] = useState<Record<string, ChildState>>({});
  const cache = useRef(new Map<string, ChildState>());
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; }; }, []);
  const fields = data.main.fields;
  // 隐式补入的父关联键不作为用户配置列展示。
  const order = (visual.wells.columns ?? []).flatMap((item) => {
    const i = fields.findIndex((f) => f.itemId === item.id);
    return i >= 0 ? [i] : [];
  });
  const keys = data.parentChild?.parentKeys;
  const validKeys = !!keys && keys.length === data.main.rows.length;
  const load = (key: string, parent: Cell) => {
    if (cache.current.get(key)?.loading || cache.current.get(key)?.data) return;
    const pending = { loading: true };
    cache.current.set(key, pending);
    setChildren((s) => ({ ...s, [key]: pending }));
    api.query({ ...request, childParent: parent }).then((result) => {
      if (!alive.current) return;
      const state = { loading: false, data: result };
      cache.current.set(key, state);
      setChildren((s) => ({ ...s, [key]: state }));
    }, (error: unknown) => {
      if (!alive.current) return;
      const state = { loading: false, error: error instanceof Error ? error.message : "子表查询失败" };
      cache.current.set(key, state);
      setChildren((s) => ({ ...s, [key]: state }));
    });
  };
  return <ScrollableGrid label={`${fmt.title.text || "数据表"}，可滚动数据区域`} className="grid-wrap parent-child-table" style={gridVars(fmt, theme)} data-nodrag>
    {!validKeys && data.main.rows.length > 0 && <div className="parent-child-message" role="alert">父表未返回有效的关联键，暂时无法展开。请刷新，或联系管理员检查查询服务。</div>}
    <table className="grid-table">
      <thead><tr><th className="parent-child-toggle-head"><span className="sr-only">展开子表</span></th>
        {order.map((i) => <th key={fields[i]!.key} className={fields[i]!.dataType === "number" ? "num" : ""}>{fields[i]!.label}</th>)}
      </tr></thead>
      <tbody>
        {!data.main.rows.length && <tr><td colSpan={order.length + 1} className="grid-empty"><b>当前条件下没有数据</b><ActiveFilters visual={visual} /></td></tr>}
        {data.main.rows.map((row, ri) => {
          const parent = validKeys ? keys![ri] : undefined;
          const key = JSON.stringify(parent ?? null);
          const open = expanded.has(key);
          const state = children[key];
          const canExpand = parent !== undefined && parent !== null && parent !== "";
          const toggle = () => {
            if (!canExpand) return;
            setExpanded((s) => { const next = new Set(s); if (next.has(key)) next.delete(key); else next.add(key); return next; });
            if (!open) load(key, parent);
          };
          return <Fragment key={`${key}-${ri}`}>
            <tr className={canExpand ? "parent-child-parent-row" : ""} onClick={toggle}>
              <td className="parent-child-toggle-cell"><button type="button" className="parent-child-toggle" disabled={!canExpand}
                aria-expanded={open} aria-label={`${open ? "收起" : "展开"}第 ${ri + 1} 行子表`}
                title={canExpand ? "展开或收起子表" : "没有可关联的父键"}
                onClick={(e) => { e.stopPropagation(); toggle(); }}>{open ? <ChevronDown size={15} /> : <ChevronRight size={15} />}</button></td>
              {order.map((i) => <td key={fields[i]!.key} className={fields[i]!.dataType === "number" ? "num" : ""}>{formatCell(row[i] ?? null, fields[i]!)}</td>)}
            </tr>
            {open && <tr className="parent-child-detail"><td colSpan={order.length + 1}>
              <div className="parent-child-detail-body" role="region" aria-label={`第 ${ri + 1} 行子表`}>
                {state?.loading && <div className="parent-child-message" role="status">正在加载子表…</div>}
                {state?.error && <div className="parent-child-message" role="alert">子表加载失败：{state.error} <button type="button" onClick={() => canExpand && load(key, parent)}>重试</button></div>}
                {state?.data && <>
                  <TableVisual visual={{ ...visual, wells: { columns: visual.wells.children ?? [] }, sort: undefined }} data={state.data} fmt={fmt} theme={theme}
                    selected={host.selectedKeys(visual.id)} onPoint={(sel, additive) => host.select(visual.id, sel, additive)} onBlank={() => host.select(visual.id, null, false)} />
                  {state.data.warnings.map((warning, i) => <div className="grid-note" key={i}>{warning}</div>)}
                </>}
              </div>
            </td></tr>}
          </Fragment>;
        })}
      </tbody>
    </table>
    {data.main.truncated && <div className="grid-note">行数较多，只显示了前 {data.main.rows.length} 行</div>}
  </ScrollableGrid>;
}
