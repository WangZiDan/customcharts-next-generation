import type {
  AuthState,
  Card,
  Cell,
  DataSource,
  DataSourceInput,
  SystemDataset,
  SystemDatasetConfig,
  DbColumnInfo,
  DbForeignKey,
  DbKind,
  DbTableInfo,
  ModelDoc,
  PublishedReport,
  QueryRequest,
  ReportDoc,
  ReportFull,
  ReportSummary,
  Role,
  TableProfile,
  User,
  VisualData,
} from "../../shared/types.ts";

export class ApiError extends Error {
  status: number;
  /** 服务端给的出错类别（没有关联、超时、连不上……） */
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export async function call<T>(
  method: string,
  url: string,
  body?: unknown,
): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method,
      credentials: "same-origin",
      headers:
        body === undefined ? undefined : { "content-type": "application/json" },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError(0, "连不上服务器，请检查服务是否在运行");
  }
  const text = await res.text();
  let data: any = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    /* 不是 JSON */
  }
  if (!res.ok) {
    if (res.status === 401 && !url.startsWith("/api/auth/"))
      window.dispatchEvent(new Event("cc:unauthorized"));
    throw new ApiError(
      res.status,
      data?.error ?? `请求失败（${res.status}）`,
      typeof data?.code === "string" ? data.code : undefined,
    );
  }
  return data as T;
}

const get = <T>(url: string) => call<T>("GET", url);
const post = <T>(url: string, body: unknown = {}) => call<T>("POST", url, body);
const put = <T>(url: string, body: unknown) => call<T>("PUT", url, body);
const patch = <T>(url: string, body: unknown) => call<T>("PATCH", url, body);
const del = <T>(url: string) => call<T>("DELETE", url);

export const api = {
  parameterTargets: (id:string) => get<{reportId:string;pageId:string;name:string;field:{table:string;column:string};type:string}[]>(`/api/reports/${encodeURIComponent(id)}/parameter-targets`),
  prepareParameter: (id:string,body:unknown) => post<{token:string;reportId:string;pageId:string}>(`/api/reports/${encodeURIComponent(id)}/prepare-parameter`,body),
  resolveParameter: (id:string,token:string) => post<{pageId:string;expiresAt:number}>(`/api/reports/${encodeURIComponent(id)}/parameter-context`,{token}),
  analyzeReport: (id: string, body: { prompt: string; pageId: string }) =>
    post<import("../../shared/analysis.ts").AnalysisResponse>(`/api/reports/${encodeURIComponent(id)}/analysis`, body),
  refreshPage: (id: string, pageId: string, visualId: string) => post<{token:string;expiresAt:number;cooldownMs:number}>(`/api/reports/${encodeURIComponent(id)}/refresh-page`, {pageId,visualId}),
  publications: () =>
    get<import("../../shared/publications.ts").PublicationIndex>(
      "/api/publications",
    ),
  // 登录
  authState: () => get<AuthState>("/api/auth/state"),
  setup: (b: { username: string; displayName: string; password: string }) =>
    post<User>("/api/auth/setup", b),
  login: (b: { username: string; password: string }) =>
    post<User>("/api/auth/login", b),
  logout: () => post<{ ok: true }>("/api/auth/logout"),
  changePassword: (b: { oldPassword: string; newPassword: string }) =>
    post<{ ok: true }>("/api/auth/password", b),

  // 账号
  users: () => get<User[]>("/api/users"),
  createUser: (b: {
    username: string;
    displayName: string;
    role: Role;
    password: string;
  }) => post<User>("/api/users", b),
  updateUser: (
    id: string,
    b: Partial<{
      displayName: string;
      role: Role;
      disabled: boolean;
      password: string;
    }>,
  ) => patch<User>(`/api/users/${id}`, b),
  deleteUser: (id: string) => del<{ ok: true }>(`/api/users/${id}`),

  // 数据源
  dataSources: () => get<DataSource[]>("/api/datasources"),
  systemDataset: (id: string) =>
    get<SystemDataset>(`/api/system-datasets/${id}`),
  saveSystemDataset: (
    id: string,
    input: Pick<SystemDatasetConfig, "name" | "model" | "revision">,
  ) => put<SystemDataset>(`/api/system-datasets/${id}`, input),
  checkSystemDataset: (id: string) =>
    post<{ ok: true; tableCount: number }>(`/api/system-datasets/${id}/check`),
  createDataSource: (b: DataSourceInput) =>
    post<DataSource>("/api/datasources", b),
  updateDataSource: (id: string, b: DataSourceInput) =>
    put<DataSource>(`/api/datasources/${id}`, b),
  deleteDataSource: (id: string) => del<{ ok: true }>(`/api/datasources/${id}`),
  testDataSource: (input: DataSourceInput, id?: string) =>
    post<{ ok: true; version: string }>("/api/datasources/test", { id, input }),
  envCheck: (kind: DbKind, envVar: string) =>
    post<{ found: boolean; database?: string; hasUser?: boolean }>(
      "/api/datasources/env-check",
      { kind, envVar },
    ),
  tables: (id: string) => get<DbTableInfo[]>(`/api/datasources/${id}/tables`),
  columns: (id: string, tables: { schema: string; name: string }[]) =>
    post<{
      columns: Record<string, DbColumnInfo[]>;
      foreignKeys: DbForeignKey[];
    }>(`/api/datasources/${id}/columns`, { tables }),
  preview: (id: string, t: { schema: string; name: string }, limit = 100) =>
    post<{ columns: string[]; rows: Cell[][] }>(
      `/api/datasources/${id}/preview`,
      { ...t, limit },
    ),
  commonColumns: (id: string) =>
    get<{ names: string[] }>(`/api/datasources/${id}/common-columns`),
  profile: (
    id: string,
    t: { schema: string; name: string },
    columns: string[] = [],
  ) => post<TableProfile>(`/api/datasources/${id}/profile`, { ...t, columns }),
  cardinality: (
    id: string,
    a: { schema: string; name: string; column: string },
    b: { schema: string; name: string; column: string },
  ) =>
    post<{ a: Card; b: Card }>(`/api/datasources/${id}/cardinality`, { a, b }),

  // 报表
  reports: () => get<ReportSummary[]>("/api/reports"),
  createReport: (b: {
    name: string;
    datasourceId: string;
    template?: string;
  }) => post<ReportFull>("/api/reports", b),
  report: (id: string) => get<ReportFull>(`/api/reports/${id}`),
  saveReport: (
    id: string,
    b: { name?: string; model?: ModelDoc; doc?: ReportDoc; revision?: number },
  ) => put<{ updatedAt: string; dirty: boolean; revision?: number }>(`/api/reports/${id}`, b),
  deleteReport: (id: string) => del<{ ok: true }>(`/api/reports/${id}`),
  duplicateReport: (id: string) =>
    post<ReportFull>(`/api/reports/${id}/duplicate`),
  publish: (
    id: string,
    b: {
      visibility: "all" | "users";
      viewerIds: string[];
      allowExport: boolean;
      menu?: import("../../shared/publications.ts").PublicationMenuOptions;
    },
  ) => post<ReportFull>(`/api/reports/${id}/publish`, b),
  unpublish: (id: string) => post<ReportFull>(`/api/reports/${id}/unpublish`),
  published: (id: string) =>
    get<PublishedReport>(`/api/reports/${id}/published`),
  review: (id: string) => get<PublishedReport>(`/api/reports/${id}/review`),

  // 取数
  query: (b: QueryRequest) => post<VisualData>("/api/query", b),
};
