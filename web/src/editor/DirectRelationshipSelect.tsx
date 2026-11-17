import type { ModelDoc, Visual } from "../../../shared/types.ts";
import { parentChildRelationship } from "../../../shared/visuals.ts";
import { Select } from "../ui.tsx";

/** 只列出模型中可用的直接一对多关联，自动识别父、子方向。 */
export function DirectRelationshipSelect({ model, value, onChange }: {
  model: ModelDoc;
  value: string;
  onChange: (id: string) => void;
}) {
  const options = model.relationships.flatMap((r) => {
    const pair = parentChildRelationship(model, { parentChild: { relationshipId: r.id } } as Visual);
    if (!pair) return [];
    const label = (f: { table: string; column: string }) => {
      const t = model.tables.find((t) => t.id === f.table)!;
      const c = t.columns.find((c) => c.name === f.column)!;
      return `${t.label || t.name}.${c.label || c.name}`;
    };
    return [{ value: r.id, label: `${label(pair.parent)} → ${label(pair.child)}` }];
  });
  return <div className="parent-child-config">
    <label>父子关联
    <Select value={value} onChange={onChange} options={[
      { value: "", label: "请选择模型中的直接一对多关联" },
      ...(value && !options.some((o) => o.value === value)
        ? [{ value, label: "原关联已失效，请重新选择" }] : []),
      ...options,
    ]} />
    </label>
    <p className="muted">一端为父表，多端为子表。父列和子列分别使用对应表的字段或度量。父行默认收起，展开时才加载子表，并继承当前筛选。</p>
    <p className="muted">要逐条展示子记录，请把子表 ID 放入子列；相同子维度会合并分组。</p>
    {!options.length && <p role="status">没有可用关联，请先在模型视图建立并启用直接一对多关联。</p>}
  </div>;
}
