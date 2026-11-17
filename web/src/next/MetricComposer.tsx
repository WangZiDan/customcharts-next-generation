import { useState, type FormEvent } from "react";
import { metricAggregations, type LibraryModel, type MetricInput, type MetricPart } from "../../../shared/data-library.ts";
import { call } from "../api.ts";
import { Button, Modal } from "../ui.tsx";

const operators = [["", "单字段聚合"], ["+", "合计（+）"], ["-", "差值（−）"], ["*", "乘积（×）"], ["/", "比率（÷）"]] as const;
type Op = "" | NonNullable<MetricInput["operator"]>;
type Field = LibraryModel["tables"][number]["fields"][number] & { table: string; tableName: string };

function Operand({ label, fields, selection, agg, onSelect, onAgg }: {
  label: string; fields: Field[]; selection: number; agg: MetricPart["agg"];
  onSelect: (i: number) => void; onAgg: (a: MetricPart["agg"]) => void;
}) {
  return <fieldset className="metric-operand"><legend>{label}</legend><label>字段
    <select value={selection} onChange={e=>onSelect(Number(e.target.value))}>
      {fields.map((f,i)=><option key={i} value={i}>{f.tableName} / {f.name}</option>)}
    </select></label><label>汇总
    <select value={agg} onChange={e=>onAgg(e.target.value as MetricPart["agg"])}>
      {metricAggregations.map(([v,name])=><option key={v} value={v} disabled={fields[selection]?.type !== "number" && (v==="sum"||v==="avg")}>{name}</option>)}
    </select></label></fieldset>;
}
export function MetricComposer({ models, initial, onClose, onSaved }: {models: LibraryModel[]; initial: string; onClose():void; onSaved(saved: { modelId: string; id: string }):void}) {
  const available = models.filter(m=>m.tables.some(t=>t.fields.length));
  const [modelId,setModelId] = useState(available.some(m=>m.id===initial)?initial:available[0]?.id??"");
  const [name,setName]=useState("");
  const [first,setFirst]=useState(0), [second,setSecond]=useState(0);
  const [agg,setAgg]=useState<MetricPart["agg"]>("count"), [agg2,setAgg2]=useState<MetricPart["agg"]>("count");
  const [operator,setOperator]=useState<Op>("");
  const [busy,setBusy]=useState(false), [error,setError]=useState("");
  const chosen=available.find(m=>m.id===modelId);
  const fields=chosen?.tables.flatMap(t=>t.fields.map(f=>({...f,table:t.id,tableName:t.name})))??[];
  const select=(i:number,other=false)=>{
    (other?setSecond:setFirst)(i);
    if(fields[i]?.type!=="number"&&["sum","avg"].includes(other?agg2:agg)) (other?setAgg2:setAgg)("count");
  };
  const close=()=>{ if(!busy) onClose(); };
  const submit=async(e:FormEvent<HTMLFormElement>)=>{
    e.preventDefault();
    if (busy||!chosen||!fields[first]||!name.trim()) return;
    setBusy(true); setError("");
    const make=(i:number,a:MetricPart["agg"]):MetricPart=>({table:fields[i]!.table,column:fields[i]!.id,agg:a});
    const payload:MetricInput={revision:chosen.revision,name:name.trim(),left:make(first,agg),...(operator&&fields[second]?{operator,right:make(second,agg2)}:{})};
    try { const saved = await call<{ id: string; revision: number }>("POST",`/api/data-library/${encodeURIComponent(chosen.id)}/measures`,payload); onSaved({ modelId: chosen.id, id: saved.id }); }
    catch(ex){ setError(ex instanceof Error ? ex.message : "指标未保存"); }
    finally{ setBusy(false); }
  };
  return <Modal title="新建数据指标" onClose={close} width={580}>
    <form onSubmit={submit} className="metric-compose">
      <p>指标保存到所选看板的草稿模型。已发布页面不会改变，直到再次发布。</p>
      <label>看板模型<select value={modelId} onChange={e=>{setModelId(e.target.value);setFirst(0);setSecond(0);setAgg("count");setAgg2("count");}}>
        {available.map(m=><option key={m.id} value={m.id}>{m.name}</option>)}
      </select></label>
      <label>指标名称<input required maxLength={80} value={name} onChange={e=>setName(e.target.value)} placeholder="例如：订单金额" /></label>
      <label>口径类型<select value={operator} onChange={e=>setOperator(e.target.value as Op)}>{operators.map(([v,n])=><option key={v} value={v}>{n}</option>)}</select></label>
      {!!fields.length&&<Operand label={operator?"计算左侧":"聚合字段"} fields={fields} selection={first} agg={agg} onSelect={select} onAgg={setAgg}/>}
      {operator&&!!fields.length&&<Operand label="计算右侧" fields={fields} selection={second} agg={agg2} onSelect={i=>select(i,true)} onAgg={setAgg2}/>}
      {error&&<p role="alert" className="metric-compose-error">{error}</p>}
      <div className="metric-compose-actions"><Button disabled={busy} type="button" onClick={close}>取消</Button><Button disabled={busy||!fields.length||!name.trim()} type="submit" variant="primary">{busy?"保存中…":"保存到草稿模型"}</Button></div>
    </form>
  </Modal>;
}
