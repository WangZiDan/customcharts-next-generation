import { boxSummary } from "./boxplot.ts";
// 把一个视觉对象（图、表格、矩阵、切片器……）的字段井配置翻译成查询并取回数据。
import type {
  Cell,
  DataType,
  DateGrain,
  FieldRef,
  FilterDef,
  MatrixSet,
  MeasureExpr,
  NumberFormat,
  ResultField,
  Visual,
  VisualData,
  WellItem,
} from "../../../shared/types.ts";
import {
  AGG_LABELS,
  GRAIN_LABELS,
  VISUAL_WELLS,
  aggsFor,
  applyDrill,
  defaultAgg,
  isDateType,
  isDimItem,
  parentChildRelationship,
} from "../../../shared/visuals.ts";
import {
  compareCells,
  runSpec,
  sortRows,
  type RunCtx,
  type RunOrder,
  type RunSpec,
} from "./run.ts";

import { QueryError, validateMeasureExpr } from "./sql.ts";
import { statusMetricFields } from "../../../shared/status-card.ts";
import { itemFields } from "../../../shared/access.ts";
import { missingMeasureFields } from "../../../shared/measure-health.ts";

interface RDim {
  key: string;
  item: WellItem;
  well: string;
  field: FieldRef;
  grain?: DateGrain | "raw";
  label: string;
  dataType: DataType;
  /** 原始列是不是日期（按年月分组后 dataType 会变成文本） */
  isDate: boolean;
}

interface RMeasure {
  key: string;
  item: WellItem;
  well: string;
  expr: MeasureExpr;
  label: string;
  dataType: DataType;
  format?: NumberFormat;
}

const LIMITS = {
  categories: 1000,
  legendCategories: 300,
  legendRows: 20_000,
  pie: 200,
  treemap: 500,
  scatter: 5000,
  table: 1000,
  matrix: 20_000,
  slicer: 2000,
  /** 导出表格时最多取多少行 */
  exportRows: 100_000,
};

export interface QueryOpts {
  childParent?: Cell;
  /** 下钻到第几级；不传表示没有打开下钻 */
  drill?: number;
  /** 导出表格：行数上限放宽到 LIMITS.exportRows */
  exportRows?: boolean;
}

function resolve(
  ctx: RunCtx,
  visual: Visual,
): { dims: RDim[]; measures: RMeasure[] } {
  const dims: RDim[] = [];
  const measures: RMeasure[] = [];
  for (const well of VISUAL_WELLS[visual.type] ?? []) {
    for (const item of visual.wells?.[well.key] ?? []) {
      if (item.kind === "measure") {
        const def = ctx.model.measures.find((m) => m.id === item.measureId);
        if (!def) {
          ctx.warnings.add("有度量值已被删除，已忽略");
          continue;
        }
        const lost = missingMeasureFields(ctx.model, def);
        if (lost.length)
          throw new QueryError(
            `指标「${def.name}」引用的字段${lost.map((f) => `「${f.column}」`).join("、")}已不在模型里`,
            "missing_field",
          );
        measures.push({
          key: `m:${item.id}`,
          item,
          well: well.key,
          expr: def.expr,
          label: item.label || def.name,
          dataType: "number",
          format: item.format ?? def.format,
        });
        continue;
      }
      const table = ctx.model.tables.find((t) => t.id === item.field?.table);
      const column = table?.columns.find((c) => c.name === item.field?.column);
      if (!table || !column || !item.field) {
        ctx.warnings.add("有字段已不在模型里，已忽略");
        continue;
      }
      const base = item.label || column.label || column.name;
      if (isDimItem(item, well)) {
        const isDate = isDateType(column.dataType);
        const grained = isDate && !!item.grain && item.grain !== "raw";
        dims.push({
          key: `d:${item.id}`,
          item,
          well: well.key,
          field: item.field,
          grain: grained ? item.grain : undefined,
          label:
            item.label ||
            (grained ? `${base}（${GRAIN_LABELS[item.grain!]}）` : base),
          dataType: grained ? "string" : column.dataType,
          isDate,
        });
      } else {
        const allowed = aggsFor(column.dataType);
        const agg =
          item.agg && item.agg !== "none" && allowed.includes(item.agg)
            ? item.agg
            : allowed.includes(defaultAgg(column))
              ? defaultAgg(column)
              : allowed[0]!;
        measures.push({
          key: `m:${item.id}`,
          item,
          well: well.key,
          expr: { t: "agg", agg, field: item.field },
          label:
            item.label ||
            (agg === "sum" ? base : `${base}（${AGG_LABELS[agg]}）`),
          dataType: agg === "min" || agg === "max" ? column.dataType : "number",
          format: item.format ?? column.format,
        });
      }
    }
  }
  return { dims, measures };
}

const fieldsOf = (dims: RDim[], measures: RMeasure[]): ResultField[] => [
  ...dims.map((d): ResultField => ({
    key: d.key,
    itemId: d.item.id,
    well: d.well,
    label: d.label,
    role: "dim",
    dataType: d.dataType,
    field: d.field,
    grain: d.grain,
  })),
  ...measures.map((m): ResultField => ({
    key: m.key,
    itemId: m.item.id,
    well: m.well,
    label: m.label,
    role: "measure",
    dataType: m.dataType,
    format: m.format,
  })),
];

const specOf = (
  dims: RDim[],
  measures: RMeasure[],
  filters: FilterDef[],
  order: RunOrder[],
  limit: number,
): RunSpec => ({
  dims: dims.map((d) => ({ key: d.key, field: d.field, grain: d.grain })),
  measures: measures.map((m) => ({ key: m.key, expr: m.expr })),
  filters,
  order,
  limit,
});

const tupleKey = (r: Cell[], n: number) => JSON.stringify(r.slice(0, n));

export async function queryVisual(
  ctx: RunCtx,
  source: Visual,
  baseFilters: FilterDef[],
  search?: string,
  opts: QueryOpts = {},
): Promise<VisualData> {
  const started = Date.now();
  if (
    opts.childParent !== undefined &&
    (source.type !== "parentChildTable" ||
      (opts.childParent !== null &&
        !["string", "number", "boolean"].includes(typeof opts.childParent)) ||
      (typeof opts.childParent === "number" && !Number.isFinite(opts.childParent)))
  ) throw new QueryError("父键格式不对或组件不支持展开");
  if (source.type === "parentChildTable") {
    const relation = parentChildRelationship(ctx.model, source);
    if (!relation) throw new QueryError("父子表需要启用的直接一对多关系");
    for (const [well, field] of [["columns", relation.parent], ["children", relation.child]] as const) {
      for (const item of source.wells[well] ?? []) {
        const refs = itemFields(item, ctx.model);
        if (!refs.length || refs.some((f) => f.table !== field.table))
          throw new QueryError("父列和子列必须分别来自关系的父表和子表");
      }
    }
    const child = opts.childParent !== undefined;
    const well = child ? "children" : "columns";
    const selected = structuredClone(source.wells[well] ?? []);
    if (!selected.length) throw new QueryError(child ? "请配置子列" : "请配置父列");
    let key = selected.find((i) => i.kind === "column" &&
      i.field?.table === relation.parent.table && i.field.column === relation.parent.column &&
      (!i.agg || i.agg === "none") && (!i.grain || i.grain === "raw"));
    if (!child && !key) {
      let id = "_parentKey";
      while (selected.some((i) => i.id === id)) id += "_";
      key = { id, kind: "column", field: relation.parent, agg: "none", grain: "raw" };
      selected.push(key);
    }
    if (child && opts.childParent === null) {
      const { dims, measures } = resolve(ctx, { ...source, type: "table", wells: { columns: selected } });
      return { main: { fields: fieldsOf(dims, measures), rows: [], truncated: false }, warnings: [], ms: Date.now() - started };
    }
    if (child && opts.childParent === "")
      throw new QueryError("父关系键不能为空字符串");
    const parentFilter: FilterDef[] = child ? [{
      id: "_childParent", field: relation.child, op: "in", values: [opts.childParent!],
    }] : [];
    const data = await queryVisual(
      { ...ctx, mandatoryFilters: [...(ctx.mandatoryFilters ?? []), ...parentFilter] },
      { ...source, type: "table", wells: { columns: selected } },
      baseFilters, search, { exportRows: opts.exportRows },
    );
    if (!child) {
      const index = data.main.fields.findIndex((f) => f.itemId === key!.id);
      data.parentChild = { parentKeys: data.main.rows.map((r) => r[index] ?? null) };
    }
    data.ms = Date.now() - started;
    return data;
  }
  // 下钻时只按当前这一级的字段分组，上面几级点中的值由调用方作为筛选条件带进来
  const visual = applyDrill(ctx.model, source, opts.drill);
  const { dims, measures } = resolve(ctx, visual);
  const filters = [...baseFilters, ...(visual.filters ?? [])];
  const out: VisualData = {
    main: { fields: [], rows: [], truncated: false },
    warnings: [],
    ms: 0,
  };
  const dimsOf = (...wells: string[]) =>
    dims.filter((d) => wells.includes(d.well));
  const measuresOf = (...wells: string[]) =>
    measures.filter((m) => wells.includes(m.well));

  /** 用户指定的排序落在哪个分组或度量值上 */
  const sortTarget = (ds: RDim[], ms: RMeasure[]): RunOrder | null => {
    const s = visual.sort;
    if (!s) return null;
    const di = ds.findIndex((d) => d.item.id === s.itemId);
    if (di >= 0) return { dim: di, dir: s.dir };
    const mi = ms.findIndex((m) => m.item.id === s.itemId);
    if (mi >= 0) return { measure: mi, dir: s.dir };
    return null;
  };
  const topTarget = (ms: RMeasure[]): { order: RunOrder; n: number } | null => {
    const t = visual.topN;
    if (!t || !(t.n > 0)) return null;
    const mi = ms.findIndex((m) => m.item.id === t.itemId);
    if (mi < 0) return null;
    return {
      order: { measure: mi, dir: t.dir === "bottom" ? "asc" : "desc" },
      n: Math.floor(t.n),
    };
  };
  const allDimsAsc = (n: number): RunOrder[] =>
    Array.from({ length: n }, (_v, i) => ({ dim: i, dir: "asc" as const }));

  /** 一组分类 + 若干度量值：排序、前 N 都在这里处理 */
  const categorical = async (
    ds: RDim[],
    ms: RMeasure[],
    fallback: RunOrder[],
    max: number,
  ) => {
    const sort = sortTarget(ds, ms);
    const top = topTarget(ms);
    const order = top ? [top.order] : sort ? [sort] : fallback;
    const res = await runSpec(
      ctx,
      specOf(ds, ms, filters, order, top ? top.n : max),
    );
    // 取前 N 之后，再按用户要的方式排
    if (top) sortRows(res.rows, sort ? [sort] : fallback, ds.length);
    out.main = {
      fields: fieldsOf(ds, ms),
      rows: res.rows,
      truncated: top ? false : res.truncated,
    };
  };

  switch (visual.type) {
    case "columnClustered":
    case "columnStacked":
    case "column100":
    case "barClustered":
    case "barStacked":
    case "bar100":
    case "line":
    case "area":
    case "areaStacked":
    case "combo": {
      const axis = dimsOf("axis");
      const legend = dimsOf("legend");
      let ms = measuresOf("values", "lineValues");
      if (legend.length) ms = ms.slice(0, 1);
      if (!axis.length && !legend.length && !ms.length) break;
      const lineLike =
        visual.type === "line" ||
        visual.type === "area" ||
        visual.type === "areaStacked";
      const first = axis[0];
      const axisOrdered =
        !!first && (first.isDate || first.dataType === "number");
      const fallback: RunOrder[] = !axis.length
        ? allDimsAsc(legend.length)
        : lineLike || axisOrdered || !ms.length
          ? allDimsAsc(axis.length)
          : [{ measure: 0, dir: "desc" }];

      if (!legend.length || !axis.length) {
        await categorical(
          [...axis, ...legend],
          ms,
          fallback,
          LIMITS.categories,
        );
        break;
      }

      // 有图例：先定出要显示哪些分类、什么顺序，再取「分类 × 图例」的明细
      const sort = sortTarget(axis, ms);
      const top = topTarget(ms);
      const rankOrder = top ? [top.order] : sort ? [sort] : fallback;
      const cats = await runSpec(
        ctx,
        specOf(
          axis,
          ms,
          filters,
          rankOrder,
          top ? top.n : LIMITS.legendCategories,
        ),
      );
      if (top) sortRows(cats.rows, sort ? [sort] : fallback, axis.length);
      const rank = new Map(
        cats.rows.map((r, i) => [tupleKey(r, axis.length), i]),
      );
      const restrict = top || cats.truncated;
      const detailFilters =
        restrict && axis.length === 1
          ? [
              ...filters,
              {
                id: "_cat",
                field: axis[0]!.field,
                grain: axis[0]!.grain,
                op: "in" as const,
                values: cats.rows.map((r) => r[0] ?? null),
              },
            ]
          : filters;
      const detail = await runSpec(
        ctx,
        specOf([...axis, ...legend], ms, detailFilters, [], LIMITS.legendRows),
      );
      const rows = detail.rows.filter((r) =>
        rank.has(tupleKey(r, axis.length)),
      );
      rows.sort((a, b) => {
        const d =
          rank.get(tupleKey(a, axis.length))! -
          rank.get(tupleKey(b, axis.length))!;
        return (
          d || compareCells(a[axis.length] ?? null, b[axis.length] ?? null)
        );
      });
      out.main = {
        fields: fieldsOf([...axis, ...legend], ms),
        rows,
        truncated: (!top && cats.truncated) || detail.truncated,
      };
      break;
    }

    case "pie":
    case "donut":
    case "funnel":
    case "treemap": {
      const axis = dimsOf("axis");
      const ms = measuresOf("values").slice(0, 1);
      if (!axis.length && !ms.length) break;
      const fallback: RunOrder[] = ms.length
        ? [{ measure: 0, dir: "desc" }]
        : allDimsAsc(axis.length);
      await categorical(
        axis,
        ms,
        fallback,
        visual.type === "treemap" ? LIMITS.treemap : LIMITS.pie,
      );
      break;
    }

    case "trendKpi": {
      const ds = dimsOf("axis"), ms = measuresOf("values");
      if (["axis", "values"].some(key => visual.wells[key]?.length !== 1) ||
          ds.length !== 1 || !ds[0]!.isDate || ms.length !== 1 ||
          dims.length !== 1 || measures.length !== 1 || ms[0]!.dataType !== "number")
        throw new QueryError("趋势指标卡需要一个日期字段及一个数值度量");
      // Fixed chronological semantics: sorts/top-N must not hide the latest period.
      const res = await runSpec(ctx, specOf(ds, ms, [...filters,
        { id: "_trend_date", field: ds[0]!.field, grain: ds[0]!.grain, op: "notNull", values: [] }],
        [{ dim: 0, dir: "desc" }], 120));
      sortRows(res.rows, allDimsAsc(1), 1);
      out.main = { fields: fieldsOf(ds, ms), rows: res.rows.map(row => [row[0] ?? null,
        typeof row[1] === "number" && Number.isFinite(row[1]) ? row[1] : null]), truncated: res.truncated };
      break;
    }

    case "heatmap": {
      const x = dimsOf("x"), y = dimsOf("y"), ms = measuresOf("values");
      if (["x", "y", "values"].some(key => visual.wells[key]?.length !== 1) ||
          x.length !== 1 || y.length !== 1 || ms.length !== 1 ||
          dims.length !== 2 || measures.length !== 1 || ms[0]!.dataType !== "number")
        throw new QueryError("热力图需要 X、Y 各一个类别字段及一个数值度量");
      const ds = [...x, ...y];
      const sort = sortTarget(ds, ms), top = topTarget(ms);
      const limit = Math.min(5000, top?.n ?? 5000);
      const res = await runSpec(ctx, specOf(ds, ms, filters, top ? [top.order] : sort ? [sort] : allDimsAsc(2), limit));
      if (top) sortRows(res.rows, sort ? [sort] : allDimsAsc(2), 2);
      // Keep sparse cells and null measures intact; never manufacture zero cells.
      out.main = { fields: fieldsOf(ds, ms), rows: res.rows.map(row => [row[0] ?? null, row[1] ?? null, typeof row[2] === "number" && Number.isFinite(row[2]) ? row[2] : null]), truncated: res.truncated && (!top || top.n > 5000) };
      break;
    }

    case "rankingCard": {
      const ds = dimsOf("axis"), ms = measuresOf("values");
      if (ds.length !== 1 || dims.length !== 1 || ms.length !== 1 || measures.length !== 1 || visual.wells.axis?.length !== 1 || visual.wells.values?.length !== 1 || ms[0]!.dataType !== "number" || ms[0]!.expr.t !== "agg")
        throw new QueryError("排名卡需要1个类别和1个直接字段数值聚合（暂不支持计算度量）");
      const config = visual.format?.ranking;
      const limit = typeof config?.count === "number" && Number.isFinite(config.count) ? Math.max(1, Math.min(20, Math.floor(config.count))) : 5;
      const res = await runSpec(ctx, specOf(ds, ms, filters, [{ measure: 0, dir: config?.direction === "asc" ? "asc" : "desc" }, { dim: 0, dir: "asc" }], limit));
      if (res.truncated) ctx.warnings.add(`排名卡最多${limit}类；并列按类别升序，边界并列可能截断`);
      if (res.rows.some(row => typeof row[1] !== "number" || !Number.isFinite(row[1]))) ctx.warnings.add("排名值缺失或非有限的类别不排位，不补零");
      out.main = { fields: fieldsOf(ds, ms), rows: res.rows, truncated: res.truncated };
      break;
    }

    case "boxplot": {
      const groups=dimsOf("axis"),samples=dimsOf("samples"),item=visual.wells.samples?.[0];
      if(groups.length>1 || (visual.wells.axis?.length??0)>1 || samples.length!==1 || visual.wells.samples?.length!==1 || dims.length!==groups.length+1 || measures.length || !item || item.kind!=="column" || (item.agg && item.agg!=="none") || (item.grain && item.grain!=="raw") || samples[0]!.dataType!=="number" || groups.some(g=>g.field.table!==samples[0]!.field.table))
        throw new QueryError("箱线图需要一个原始数值字段（不汇总），最多一个同表分组");
      const sample=samples[0]!, ds=[...groups,sample];
      const count:RMeasure={key:"box:count",item,well:"samples",expr:{t:"agg",agg:"count",field:sample.field},label:"频数",dataType:"number"};
      const res=await runSpec(ctx,specOf(ds,[count],filters,allDimsAsc(ds.length),2000));
      if(res.truncated)throw new QueryError("箱线图超过2000个唯一组值，拒绝使用部分样本，请缩小范围");
      const buckets=new Map<string,{group:Cell,pairs:{value:number,count:number}[]}>();let total=0,missing=false;
      for(const row of res.rows){
        const group=groups.length?row[0]??null:"全部样本",key=JSON.stringify([typeof group,group]);
        if(!buckets.has(key))buckets.set(key,{group,pairs:[]});
        if(buckets.size>20)throw new QueryError("箱线图最多20组，请缩小范围");
        const raw=row[groups.length],value=typeof raw==="number"?raw:typeof raw==="string" && raw.trim()!==""?Number(raw):NaN;
        if(!Number.isFinite(value)){missing=true;continue;}
        const count=row[groups.length+1];
        if(typeof count!=="number" || !Number.isSafeInteger(count) || count<1)throw new QueryError("箱线图样本频数无效");
        total+=count;if(total>10000)throw new QueryError("箱线图超过10000个有效样本，拒绝部分统计，请缩小范围");
        buckets.get(key)!.pairs.push({value,count});
      }
      if(missing)ctx.warnings.add("存在缺失/非有限样本，已排除、不补零（缺失行数未统计）");
      const groupField:ResultField=groups.length?fieldsOf(groups,[])[0]!:{key:"box:all",itemId:"box:all",well:"axis",role:"dim",label:"分组",dataType:"string"};
      out.main={fields:[groupField,...["下须","Q1","中位数","Q3","上须","有效样本数","异常数"].map((label,i):ResultField=>({key:"box:"+i,itemId:item.id,well:"samples",role:"measure",label,dataType:"number",format:i<5?item.format??ctx.model.tables.find(t=>t.id===sample.field.table)?.columns.find(c=>c.name===sample.field.column)?.format:{decimals:0,unit:"none"}}))],rows:[...buckets.values()].map(b=>[b.group,...boxSummary(b.pairs)]),truncated:false};
      break;
    }

    case "sankey": {
      const x=dimsOf("x"),y=dimsOf("y"),ms=measuresOf("values");
      if (["x","y","values"].some(k=>visual.wells[k]?.length!==1) || x.length!==1 || y.length!==1 || dims.length!==2 || ms.length!==1 || measures.length!==1 || ms[0]!.dataType!=="number")
        throw new QueryError("桑基图需要来源、目标各1个类别和1个数值权重");
      const ds=[...x,...y];
      const res=await runSpec(ctx,specOf(ds,ms,filters,allDimsAsc(2),100));
      if(res.truncated) ctx.warnings.add("桑基图仅前100组（类别升序），不是完整流量");
      if(res.rows.some(r=>r[0]==null || r[1]==null || typeof r[2]!=="number" || !Number.isFinite(r[2]) || r[2]<=0)) ctx.warnings.add("桑基图略去缺失类别、缺失/非正权重，不补零");
      out.main={fields:fieldsOf(ds,ms),rows:res.rows,truncated:res.truncated};
      break;
    }

    case "waterfall": {
      const ds = dimsOf("axis"), ms = measuresOf("values");
      if (ds.length !== 1 || dims.length !== 1 || ms.length !== 1 || measures.length !== 1 || visual.wells.axis?.length !== 1 || visual.wells.values?.length !== 1 || ms[0]!.dataType !== "number")
        throw new QueryError("瀑布图需要1个有序类别和1个数值变化度量");
      const res = await runSpec(ctx, specOf(ds, ms, filters, allDimsAsc(1), 100));
      if (res.rows.some(row => typeof row[1] !== "number" || !Number.isFinite(row[1]))) ctx.warnings.add("瀑布图存在缺失值：累计在首个缺失处停止，不补零，不显示完整总计");
      if (res.truncated) ctx.warnings.add("瀑布图仅前100类（类别升序），不是完整范围，不显示完整总计");
      out.main = { fields: fieldsOf(ds, ms), rows: res.rows, truncated: res.truncated };
      break;
    }

    case "radar": {
      const ds = dimsOf("axis"), ms = measuresOf("values");
      if (ds.length > 1 || dims.length !== ds.length || (visual.wells.axis?.length ?? 0) > 1 || ms.length < 3 || ms.length > 8 || measures.length !== ms.length || visual.wells.values?.length !== ms.length || ms.some(m => m.dataType !== "number"))
        throw new QueryError("雷达图需要3–8个数值指标和最多1个比较类别");
      const res = await runSpec(ctx, specOf(ds, ms, filters, allDimsAsc(ds.length), ds.length ? 12 : 1));
      const invalid = res.rows.filter(row => row.slice(ds.length).some(v => typeof v !== "number" || !Number.isFinite(v))).length;
      if (invalid) ctx.warnings.add(`雷达图有 ${invalid} 个类别指标不完整，未绘制完整多边形；缺失值不补零`);
      if (res.truncated) ctx.warnings.add("雷达图仅显示按类别排序的前12类，请筛选缩小范围；不是按指标排名");
      out.main = { fields: fieldsOf(ds, ms), rows: res.rows, truncated: res.truncated };
      break;
    }

    case "bubble":
    case "scatter": {
      const ds = [...dimsOf("axis"), ...dimsOf("legend")];
      const ms = [
        ...measuresOf("x"),
        ...measuresOf("y"),
        ...measuresOf("size"),
      ];
      if (visual.type === "bubble" && (["x","y","size"].some(key => visual.wells[key]?.length !== 1 || measuresOf(key).length !== 1) || ms.length !== 3 || measures.length !== 3 || dimsOf("axis").length > 1 || dimsOf("legend").length > 1 || ms.some(m => m.dataType !== "number") || ds.length !== dims.length || ds.length > 2))
        throw new QueryError("气泡图需要 X、Y、面积各一个数值度量；明细与图例各最多一个类别");
      if (!ms.length) break;
      const res = await runSpec(
        ctx,
        specOf(ds, ms, filters, allDimsAsc(ds.length), LIMITS.scatter),
      );
      if (visual.type === "bubble") {
        const invalid = res.rows.filter(row => row.slice(ds.length, ds.length + 3).some(v => typeof v !== "number" || !Number.isFinite(v)) || Number(row[ds.length + 2]) <= 0).length;
        if (invalid) ctx.warnings.add(`气泡图有 ${invalid} 行缺少有限数值或面积不大于零，未绘制；原始查询值保持不变`);
      }
      out.main = {
        fields: fieldsOf(ds, ms),
        rows: res.rows,
        truncated: res.truncated,
      };
      break;
    }

    case "statusCard": {
      const ms = measuresOf("values");
      const metric = ms[0];
      const item = visual.wells.values?.[0];
      const invalid = () => new QueryError("状态卡需要一个有数据字段的数值指标");
      if (!item || !metric || visual.wells.values!.length !== 1 || ms.length !== 1 ||
          metric.dataType !== "number" || Object.entries(visual.wells).some(([key, items]) => key !== "values" && items.length)) throw invalid();
      if (item.kind === "column") {
        const column = ctx.model.tables.find(t => t.id === item.field?.table)?.columns.find(c => c.name === item.field?.column);
        if (column?.dataType !== "number" || metric.expr.t !== "agg" || (item.agg && item.agg !== metric.expr.agg)) throw invalid();
      } else if (item.kind !== "measure") throw invalid();
      validateMeasureExpr(metric.expr);
      const fields = statusMetricFields(metric.expr, ctx.model);
      if (!fields.length) throw invalid();
      const spec = specOf([], ms, filters, [], 1);
      // COUNT can return zero even without any non-NULL inputs. Check observations
      // in the same authorized aggregate, and expose only the requested metric.
      for (const field of fields) spec.measures.push({key: "observed:" + spec.measures.length, expr: {t: "agg", agg: "count", field}});
      const result = await runSpec(ctx, spec);
      out.main = {fields: fieldsOf([], ms), truncated: false, rows: result.rows.map(([value, ...counts]) => [
        counts.some(n => typeof n === "number" && n > 0) && typeof value === "number" && Number.isFinite(value) ? value : null,
      ])};
      break;
    }

    case "progressCard": {
      const actual = measuresOf("values"), target = measuresOf("target"), ms = [...actual, ...target];
      if (["values", "target"].some(key => visual.wells[key]?.length !== 1) ||
          actual.length !== 1 || target.length !== 1 || dims.length || measures.length !== 2 || ms.some(m => m.dataType !== "number"))
        throw new QueryError("目标进度卡需要实际值、目标值各一个数值度量（相同业务单位）");
      const res = await runSpec(ctx, specOf([], ms, filters, [], 1));
      out.main = { fields: fieldsOf([], ms), rows: res.rows, truncated: false };
      break;
    }

    case "gauge":
    case "card":
    case "multiCard":
    case "flowCard": {
      const ms = measuresOf("values", "target", "sub");
      if (!ms.length) break;
      const res = await runSpec(ctx, specOf([], ms, filters, [], 1));
      out.main = { fields: fieldsOf([], ms), rows: res.rows, truncated: false };
      break;
    }

    case "colorCards":
    case "table": {
      const ds = dimsOf(visual.type === "colorCards" ? "fields" : "columns");
      const ms = measuresOf(
        visual.type === "colorCards" ? "fields" : "columns",
      );
      if (!ds.length && !ms.length) break;
      const sort = sortTarget(ds, ms);
      const order: RunOrder[] = sort
        ? [sort]
        : ds.length
          ? [{ dim: 0, dir: "asc" }]
          : [];
      const [res, totals] = await Promise.all([
        runSpec(
          ctx,
          specOf(
            ds,
            ms,
            filters,
            order,
            opts.exportRows ? LIMITS.exportRows : LIMITS.table,
          ),
        ),
        ds.length && ms.length
          ? runSpec(ctx, specOf([], ms, filters, [], 1))
          : null,
      ]);
      out.main = {
        fields: fieldsOf(ds, ms),
        rows: res.rows,
        truncated: res.truncated,
      };
      if (totals) out.totals = totals.rows[0];
      break;
    }

    case "matrix": {
      const rowDims = dimsOf("rows");
      const colDims = dimsOf("columns");
      const ms = measuresOf("values");
      if (!rowDims.length && !colDims.length && !ms.length) break;
      const fm = visual.format?.matrix ?? {};
      const r = rowDims.length;
      const c = colDims.length;
      const rowLevels = new Set<number>([r, 0]);
      const colLevels = new Set<number>([c, 0]);
      if (fm.rowSubtotals !== false)
        for (let i = 1; i < r; i++) rowLevels.add(i);
      if (fm.colSubtotals !== false)
        for (let i = 1; i < c; i++) colLevels.add(i);
      const jobs: Promise<MatrixSet & { truncated: boolean }>[] = [];
      for (const rl of rowLevels) {
        for (const cl of colLevels) {
          const ds = [...rowDims.slice(0, rl), ...colDims.slice(0, cl)];
          if (!ds.length && !ms.length) continue;
          jobs.push(
            runSpec(
              ctx,
              specOf(ds, ms, filters, allDimsAsc(ds.length), LIMITS.matrix),
            ).then((res) => ({
              rowLevel: rl,
              colLevel: cl,
              rows: res.rows,
              truncated: res.truncated,
            })),
          );
        }
      }
      const sets = await Promise.all(jobs);
      const detail = sets.find((s) => s.rowLevel === r && s.colLevel === c);
      out.main = {
        fields: fieldsOf([...rowDims, ...colDims], ms),
        rows: detail?.rows ?? [],
        truncated: sets.some((s) => s.truncated),
      };
      out.matrix = {
        rowDims: r,
        colDims: c,
        sets: sets.map(({ rowLevel, colLevel, rows }) => ({
          rowLevel,
          colLevel,
          rows,
        })),
      };
      break;
    }

    case "slicer": {
      const d = dimsOf("axis")[0];
      if (!d) break;
      const style = visual.format?.slicer?.style ?? "list";
      if (style === "between") {
        // 范围切片器只需要这一列的最小值和最大值
        const mk = (agg: "min" | "max"): RMeasure => ({
          key: `m:${agg}`,
          item: d.item,
          well: "axis",
          expr: { t: "agg", agg, field: d.field },
          label: agg,
          dataType: d.dataType,
        });
        const ms = [mk("min"), mk("max")];
        const res = await runSpec(ctx, specOf([], ms, filters, [], 1));
        out.main = {
          fields: fieldsOf([], ms),
          rows: res.rows,
          truncated: false,
        };
        break;
      }
      const fs = search?.trim()
        ? [
            ...filters,
            {
              id: "_search",
              field: d.field,
              grain: d.grain,
              op: "contains" as const,
              values: [search.trim()],
            },
          ]
        : filters;
      const res = await runSpec(
        ctx,
        specOf(
          [d],
          [],
          fs,
          [{ dim: 0, dir: visual.sort?.dir ?? "asc" }],
          LIMITS.slicer,
        ),
      );
      out.main = {
        fields: fieldsOf([d], []),
        rows: res.rows,
        truncated: res.truncated,
      };
      break;
    }

    case "text":
    default:
      break;
  }

  out.warnings = [...ctx.warnings];
  out.ms = Date.now() - started;
  return out;
}
