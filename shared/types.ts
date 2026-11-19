// 前后端共用的数据结构。只放类型和纯数据，不放运行时依赖。

export type DbKind = "postgres" | "mssql" | "mysql" | "sqlite";
export type DataType =
  "number" | "string" | "date" | "datetime" | "boolean" | "other";
export type Agg = "sum" | "avg" | "min" | "max" | "count" | "countDistinct";
export type DateGrain = "year" | "quarter" | "month" | "day";
export type Role = "editor" | "viewer";
export type Cell = string | number | boolean | null;

// ---------- 账号 ----------
export interface User {
  id: string;
  username: string;
  displayName: string;
  role: Role;
  disabled: boolean;
  createdAt: string;
  canDesign?: boolean;
  homeReportId?: string | null;
}

// ---------- 数据源 ----------
export interface DataSource {
  id: string;
  category?: "database" | "system";
  name: string;
  kind: DbKind;
  /** fields：逐项填写；env：连接串放在服务器环境变量里，这里只记变量名 */
  mode: "fields" | "env";
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  hasPassword?: boolean;
  envVar?: string;
  ssl?: boolean;
  trustServerCertificate?: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DataSourceInput {
  name: string;
  kind: DbKind;
  mode: "fields" | "env";
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  /** 不传表示沿用已保存的密码 */
  password?: string;
  envVar?: string;
  ssl?: boolean;
  trustServerCertificate?: boolean;
}

/** 系统数据集的默认模型只影响新建看板；已有看板保留各自的模型。 */
export interface SystemDatasetConfig {
  name: string;
  model: ModelDoc;
  revision: number;
  updatedAt: string;
}

export interface SystemDataset extends SystemDatasetConfig {
  source: DataSource;
}

export interface DbTableInfo {
  schema: string;
  name: string;
  kind: "table" | "view";
  estRows: number | null;
  /** 数据库里这张表的注释 */
  comment?: string;
  label?: string;
  description?: string;
}

export interface DbColumnInfo {
  name: string;
  dbType: string;
  dataType: DataType;
  nullable: boolean;
  comment?: string;
  label?: string;
  description?: string;
  hidden?: boolean;
}

export interface DbForeignKey {
  schema: string;
  table: string;
  column: string;
  refSchema: string;
  refTable: string;
  refColumn: string;
}

// ---------- 模型 ----------
export interface NumberFormat {
  /** null/undefined = 自动 */
  decimals?: number | null;
  thousands?: boolean;
  unit?: "none" | "auto" | "k" | "wan" | "m" | "yi";
  percent?: boolean;
  prefix?: string;
  suffix?: string;
}

export interface ModelColumn {
  name: string;
  dbType: string;
  dataType: DataType;
  nullable: boolean;
  comment?: string;
  /** 显示名，空则用列名 */
  label?: string;
  /** 自己写的说明；空则用数据库里的注释 */
  description?: string;
  /** 在很多张表里都出现的技术字段（同步时间、删除标记这类），字段列表里收在最后一组 */
  tech?: boolean;
  hidden?: boolean;
  /** 拖到「值」时默认的汇总方式；none = 不汇总 */
  defaultAgg?: Agg | "none";
  format?: NumberFormat;
}

export interface ModelTable {
  id: string;
  schema: string;
  name: string;
  kind: "table" | "view";
  label?: string;
  /** 数据库里这张表的注释 */
  comment?: string;
  /** 自己写的说明；空则用数据库里的注释 */
  description?: string;
  columns: ModelColumn[];
  x: number;
  y: number;
  estRows?: number | null;
}

export type Card = "one" | "many";

export interface Relationship {
  id: string;
  fromTable: string;
  fromColumn: string;
  fromCard: Card;
  toTable: string;
  toColumn: string;
  toCard: Card;
  active: boolean;
}

export interface FieldRef {
  table: string;
  column: string;
}

export type MeasureExpr =
  | { t: "agg"; agg: Agg; field: FieldRef }
  | { t: "op"; op: "+" | "-" | "*" | "/"; a: MeasureExpr; b: MeasureExpr }
  | { t: "num"; v: number };

export interface MeasureDef {
  id: string;
  name: string;
  /** 度量值挂在哪张表下面显示 */
  table: string;
  expr: MeasureExpr;
  format?: NumberFormat;
}

export interface ModelDoc {
  tables: ModelTable[];
  relationships: Relationship[];
  measures: MeasureDef[];
}

// ---------- 报表 ----------
export type VisualType =
  | "columnClustered"
  | "columnStacked"
  | "column100"
  | "barClustered"
  | "barStacked"
  | "bar100"
  | "line"
  | "area"
  | "areaStacked"
  | "combo"
  | "pie"
  | "donut"
  | "actionButton"
  | "trendKpi"
  | "rankingCard"
  | "progressCard"
  | "statusCard"
  | "heatmap"
  | "scatter"
  | "bubble"
  | "boxplot"
  | "sankey"
  | "waterfall"
  | "radar"
  | "funnel"
  | "treemap"
  | "gauge"
  | "card"
  | "multiCard"
  | "table"
  | "parentChildTable"
  | "matrix"
  | "slicer"
  | "text"
  | "flowCard"
  | "colorCards";

export interface WellItem {
  id: string;
  kind: "column" | "measure";
  field?: FieldRef;
  measureId?: string;
  /** 列作为「值」时的汇总方式；none 表示当作维度分组 */
  agg?: Agg | "none";
  grain?: DateGrain | "raw";
  label?: string;
  format?: NumberFormat;
}

export type FilterOp =
  | "in"
  | "notIn"
  | "eq"
  | "ne"
  | "gt"
  | "gte"
  | "lt"
  | "lte"
  | "between"
  | "contains"
  | "notContains"
  | "startsWith"
  | "isNull"
  | "notNull";

export interface FilterDef {
  id: string;
  field: FieldRef;
  grain?: DateGrain | "raw";
  op: FilterOp;
  values: Cell[];
}

export interface SortDef {
  itemId: string;
  dir: "asc" | "desc";
}

export interface TopNDef {
  n: number;
  itemId: string;
  dir: "top" | "bottom";
}

export interface ButtonAppearance {
  label: string;
  icon?: "arrow" | "none";
  background?: string;
  color?: string;
  fontSize?: number;
}
export interface NavigateButtonAction extends ButtonAppearance {
  kind: "navigate";
  pageId: string;
  carry: { source: FieldRef; target: FieldRef }[];
}
export interface DialogButtonAction extends ButtonAppearance {
  kind: "dialog";
  title: string;
  body: string;
}
export interface ExcelButtonAction extends ButtonAppearance {
  kind: "exportExcel";
  targetVisualId: string;
}
export interface PdfButtonAction extends ButtonAppearance { kind: "exportPdf" }
export interface LinkButtonAction extends ButtonAppearance { kind: "externalLink"; url: string }
export interface ReportButtonAction extends ButtonAppearance { kind: "reportLink"; reportId: string }
export interface ResetButtonAction extends ButtonAppearance { kind: "resetPageFilters" }
export interface RefreshButtonAction extends ButtonAppearance { kind: "refreshPageData" }
export interface PageFilterButtonAction extends ButtonAppearance { kind: "applyPageFilter"; carry: {source:FieldRef;target:FieldRef}[] }
export interface ReportParameterButtonAction extends ButtonAppearance { kind: "reportParameter"; reportId:string; pageId:string; sourceVisualId:string }
export type ButtonAction = ReportParameterButtonAction | PageFilterButtonAction | NavigateButtonAction | DialogButtonAction | ExcelButtonAction | PdfButtonAction | LinkButtonAction | ReportButtonAction | ResetButtonAction | RefreshButtonAction;

export interface Visual {
  /** Page-local designer selection group. No query, permission, or published layout semantics. */
  groupId?: string;
  /** Designer-only position/size guard; not an access permission. Missing means unlocked. */
  positionLocked?: boolean;
  buttonAction?: ButtonAction;
  /** 使用模型中启用的直接一对多关系；one 端为父，many 端为子。 */
  parentChild?: { relationshipId: string };
  cardTemplate?: import("./card-template.ts").CardTemplate;
  rowLink?: { pageId: string; carry: { itemId: string; target: FieldRef }[] };
  /** 作者补充的口径说明，发布后可查看 */
  description?: string;
  id: string;
  type: VisualType;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  wells: Record<string, WellItem[]>;
  filters: FilterDef[];
  sort?: SortDef;
  topN?: TopNDef;
  /** 只存和默认值不同的部分 */
  format: Record<string, any>;
  /** 切片器当前选择（随报表保存，发布后作为默认值） */
  slicer?: { values?: Cell[]; range?: [Cell, Cell] };
}

export type LinkSide = "top" | "right" | "bottom" | "left";

export interface LinkEnd {
  /** 连在哪个视觉对象上 */
  id: string;
  side: LinkSide;
}

/** 两个视觉对象之间的一条连线（画流程用） */
export interface LinkDef {
  id: string;
  from: LinkEnd;
  to: LinkEnd;
  /** 线型，默认折线 */
  type?: "straight" | "step" | "curve";
  /** 箭头，默认只在终点 */
  arrow?: "none" | "end" | "both";
  color?: string;
  width?: number;
  dash?: boolean;
  label?: string;
}

/** 流程卡片「按数值变色」的一条规则：主内容的数值满足条件时，把颜色用到指定的位置 */
export interface FlowRule {
  id: string;
  op: "lt" | "lte" | "gt" | "gte" | "eq" | "between";
  value: number | null;
  value2?: number | null;
  target: "fill" | "stroke" | "main";
  color: string;
}

export interface Page {
  /** Explicit single inbound key; never an authorization grant. */
  acceptParameter?: FieldRef;
  id: string;
  name: string;
  width: number;
  height: number;
  background?: string;
  visuals: Visual[];
  filters: FilterDef[];
  links?: LinkDef[];
}

export interface ReportTheme {
  mode: "light" | "dark";
  palette: string;
}

export interface ReportDoc {
  pages: Page[];
  theme: ReportTheme;
  filters: FilterDef[];
}

export interface ReportSummary {
  permissions?: import("./access.ts").BoardAction[];
  id: string;
  name: string;
  datasourceId: string;
  datasourceName: string;
  datasourceKind: DbKind | null;
  updatedAt: string;
  publishedAt: string | null;
  visibility: "all" | "users";
  /** 草稿和已发布版本不一致 */
  dirty: boolean;
  pageCount: number;
  visualCount: number;
}

export interface ReportFull {
  revision?: number;
  publicationMenu?: import("./publications.ts").PublicationMenuOptions;
  permissions?: import("./access.ts").BoardAction[];
  id: string;
  name: string;
  datasourceId: string;
  datasourceName: string;
  datasourceKind: DbKind | null;
  model: ModelDoc;
  doc: ReportDoc;
  updatedAt: string;
  publishedAt: string | null;
  visibility: "all" | "users";
  viewerIds: string[];
  /** 发布后是否允许查看者导出（编辑者始终可以） */
  allowExport: boolean;
  dirty: boolean;
}

/** 查看者拿到的已发布版本 */
export interface PublishedReport {
  /** Opaque session-bound export authority fingerprint, never grants access. */
  exportContext?: string;
  publicationMenu?: import("./publications.ts").PublicationMenuOptions;
  permissions?: import("./access.ts").BoardAction[];
  id: string;
  name: string;
  model: ModelDoc;
  doc: ReportDoc;
  publishedAt: string;
  /** 当前登录的人能不能导出 */
  allowExport: boolean;
}

// ---------- 查询 ----------
export interface ResultField {
  key: string;
  /** 对应哪个字段井里的哪一项 */
  itemId: string;
  well: string;
  label: string;
  role: "dim" | "measure";
  dataType: DataType;
  format?: NumberFormat;
  field?: FieldRef;
  grain?: DateGrain | "raw";
}

export interface ResultSet {
  fields: ResultField[];
  rows: Cell[][];
  truncated: boolean;
}

export interface MatrixSet {
  rowLevel: number;
  colLevel: number;
  rows: Cell[][];
}

export interface NavigationFilterRange { start: number; count: number; }

export interface VisualData {
  /** A carried page filter was actually skipped; display-only, no identities or values. */
  navigationFilterSkipped?: true;
  /** 父查询的原始关系键，与 main.rows 同序。子查询不返回此项。 */
  parentChild?: { parentKeys: Cell[] };
  main: ResultSet;
  /** 无分组的总计（表格的合计行等） */
  totals?: Cell[];
  matrix?: {
    rowDims: number;
    colDims: number;
    sets: MatrixSet[];
  };
  warnings: string[];
  /** 仅编辑者可见：系统生成的 SQL */
  sql?: string[];
  ms: number;
}

export interface QueryRequest {
  /** Display provenance within extra. Never used to add, remove, alter or authorize filters. */
  navigationFilterRange?: NavigationFilterRange;
  navigationContext?: string;
  refreshContext?: string;
  /** Optional opaque authority binding for guarded PDF queries; never grants access. */
  exportContext?: string;
  reportId: string;
  mode: "draft" | "published";
  pageId: string;
  visualId: string;
  /** 草稿模式下由编辑器直接带上当前（可能尚未保存的）内容 */
  model?: ModelDoc;
  visual?: Visual;
  pageFilters?: FilterDef[];
  reportFilters?: FilterDef[];
  /** 交互产生的筛选：切片器选择、点图联动 */
  extra: FilterDef[];
  /** 切片器搜索框 */
  search?: string;
  /** 下钻到第几级（0 起）；不传表示没有打开下钻 */
  drill?: number;
  /** 父子表展开：不传查父行，传入原始父关系键查子行；null 返回空行，空字符串拒绝。 */
  childParent?: Cell;
  /** 导出表格用：取当前筛选条件下的全部行，而不是只取画面上显示的那些 */
  exportRows?: boolean;
}

/** 一个字段的示例值统计（按表的前若干行） */
export interface ColumnProfile {
  /** 看名字像密码、密钥这类，没有取值 */
  sensitive?: boolean;
  /** 统计了多少行 */
  n: number;
  nulls: number;
  /** 不同的值有多少个 */
  distinct: number;
  /** 最常见的几个值和出现次数 */
  top: { v: Cell; k: number }[];
  min?: Cell;
  max?: Cell;
}

export interface TableProfile {
  /** 按前多少行统计的 */
  sampled: number;
  columns: Record<string, ColumnProfile>;
}

export interface AuthState {
  needsSetup: boolean;
  user: User | null;
}
