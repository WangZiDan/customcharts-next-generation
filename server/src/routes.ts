import { randomBytes } from "node:crypto";
import { createReportParameters, type ParameterLease } from "./report-parameter.ts";
import { acceptedParameter, parameterColumn, parameterValue } from "../../shared/report-parameter.ts";
import { isButtonAction } from "../../shared/button-action.ts";
import { createPageRefresh } from "./page-refresh.ts";
import { planLocalAnalysis } from "./engine/local-analysis.ts";
import { summarizeAnalysis } from "../../shared/analysis.ts";
import type { FastifyInstance, FastifyReply, FastifyRequest } from "fastify";
import type {
  AuthState,
  Cell,
  DataSource,
  DataSourceInput,
  DbKind,
  FilterDef,
  ModelDoc,
  PublishedReport,
  QueryRequest,
  ReportDoc,
  ReportFull,
  ReportSummary,
  Role,
  TableProfile,
  User,
  Visual,
} from "../../shared/types.ts";
import { validNavigationFilterRange } from "../../shared/navigation-filter-range.ts";
import { commonColumnNames, isSensitiveColumn } from "../../shared/naming.ts";
import { catalogMeasure, outlineModel, type LibraryModel, type MetricInput } from "../../shared/data-library.ts";
import { config } from "./config.ts";
import {
  encryptSecret,
  hashPassword,
  newId,
  newToken,
  sha256,
  exportContextMac,
  verifyPassword,
} from "./crypto.ts";
import { parseConnString, readEnvVar, resolveConn } from "./db/connstring.ts";
import { externalSqlitePath } from "./db/sqlite-external.ts";
import { DIALECTS } from "./db/dialect.ts";
import {
  dbErrorCode,
  dbErrorMessage,
  driverFor,
  dropDriver,
  listColumnsBatched,
  openDriver,
  tableKey,
  type TableName,
} from "./db/drivers.ts";
import { profileColumn } from "./engine/profile.ts";
import { clearQueryCache } from "./engine/run.ts";
import { QueryError, validateMeasureExpr } from "./engine/sql.ts";
import { queryVisual, type QueryOpts } from "./engine/visual.ts";
import { createQueryBudget, QueryBusyError } from "./engine/query-budget.ts";
import {
  getStore,
  publishedDatasource,
  type Store,
  type StoredDataSource,
  type StoredReport,
  type StoredUser,
} from "./store.ts";
import { registerTextileRoutes } from "./textile/routes.ts";
import { getTextileStore, type TextileStore } from "./textile/store.ts";
import { AccessStore, readPolicy } from "./access.ts";
import {
  deniedField,
  mergeScopedDoc,
  scopedDoc,
  scopedModel,
  scopedVisual,
  type BoardAction,
  type EffectiveAccess,
} from "../../shared/access.ts";
import {
  TEXTILE_SOURCE,
  textileDataset,
  textileTemplateDoc,
} from "./textile/dataset.ts";
import { registerRecordRoutes } from "./textile/record-routes.ts";
import { textileDashboardDoc } from "./textile/dashboard-template.ts";
import { validateCardTemplates } from "../../shared/card-template.ts";
import { readDatasetModel, textileDatasetConfig } from "./system-datasets.ts";
import {
  accountAccess,
  saveAccountAccess,
  AccountAccessConflict,
  editablePolicy,
} from "./account-access.ts";
import { isBusinessMutation } from "./presentation.ts";
import { presentationDoc } from "../../shared/presentation.ts";
import type { PublicationIndex } from "../../shared/publications.ts";
import { menuOptions, readMenu } from "./publications.ts";

export class HttpError extends Error {
  status: number;
  /** 出错的类别（没有关联、超时、连不上……），界面按它给出下一步怎么办 */
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const COOKIE = process.env.CC_SESSION_COOKIE_NAME || "cc_session";
if (!/^cc_session(?:_[a-z0-9]{1,24})?$/.test(COOKIE))
  throw new Error("CC_SESSION_COOKIE_NAME must be cc_session or cc_session_<lowercase suffix>");
const KINDS: DbKind[] = ["postgres", "mssql", "mysql", "sqlite"];

function validateModelMeasures(model: unknown): asserts model is ModelDoc {
  if (!model || typeof model !== "object")
    throw new HttpError(400, "模型格式不对");
  const m = model as Partial<ModelDoc>;
  if (!Array.isArray(m.tables) || !Array.isArray(m.relationships) ||
      !Array.isArray(m.measures) || m.measures.length > 500)
    throw new HttpError(400, "模型格式不对或度量值过多");
  try {
    for (const measure of m.measures) validateMeasureExpr(measure?.expr);
  } catch (e) {
    if (e instanceof QueryError) throw new HttpError(400, e.message, e.code);
    throw e;
  }
}
const now = () => new Date().toISOString();

const publicUser = (u: StoredUser): User => ({
  id: u.id,
  username: u.username,
  displayName: u.displayName,
  role: u.role,
  disabled: u.disabled,
  createdAt: u.createdAt,
});

const publicDataSource = (d: StoredDataSource): DataSource => ({
  id: d.id,
  category: d.id === TEXTILE_SOURCE.id ? "system" : "database",
  name: d.name,
  kind: d.kind,
  mode: d.mode,
  host: d.host,
  port: d.port,
  database: d.database,
  user: d.user,
  hasPassword: !!d.secretEnc,
  envVar: d.envVar,
  ssl: d.ssl,
  trustServerCertificate: d.trustServerCertificate,
  createdAt: d.createdAt,
  updatedAt: d.updatedAt,
});

const str = (v: unknown, max = 200): string =>
  typeof v === "string" ? v.trim().slice(0, max) : "";

function checkPassword(pw: unknown): string {
  if (typeof pw !== "string" || pw.length < 8)
    throw new HttpError(400, "密码至少 8 位");
  if (pw.length > 200) throw new HttpError(400, "密码太长");
  return pw;
}

function checkUsername(name: unknown): string {
  const s = str(name, 40);
  if (!/^[A-Za-z0-9_.\-一-龥]{2,40}$/.test(s))
    throw new HttpError(
      400,
      "用户名为 2–40 位，只能用字母、数字、汉字和 . _ -",
    );
  return s;
}

function emptyDoc(): ReportDoc {
  return {
    pages: [
      {
        id: newId("p"),
        name: "第 1 页",
        width: 1280,
        height: 720,
        visuals: [],
        filters: [],
      },
    ],
    theme: { mode: "light", palette: "default" },
    filters: [],
  };
}

const FILTER_OPS = new Set([
  "in",
  "notIn",
  "eq",
  "ne",
  "gt",
  "gte",
  "lt",
  "lte",
  "between",
  "contains",
  "notContains",
  "startsWith",
  "isNull",
  "notNull",
]);
const GRAINS = new Set(["year", "quarter", "month", "day", "raw"]);

/** 交互筛选来自浏览器，逐项检查后再用 */
function sanitizeFilters(input: unknown): FilterDef[] {
  if (!Array.isArray(input)) return [];
  if (input.length > 200) throw new HttpError(400, "筛选条件太多");
  return input.map((f: any, i): FilterDef => {
    if (
      !f ||
      typeof f !== "object" ||
      typeof f.field?.table !== "string" ||
      typeof f.field?.column !== "string"
    )
      throw new HttpError(400, "筛选条件格式不对");
    if (!FILTER_OPS.has(f.op)) throw new HttpError(400, "筛选条件格式不对");
    const values: Cell[] = Array.isArray(f.values) ? f.values : [];
    if (values.length > 5000) throw new HttpError(400, "筛选的值太多");
    for (const v of values) {
      if (
        v !== null &&
        typeof v !== "string" &&
        typeof v !== "number" &&
        typeof v !== "boolean"
      )
        throw new HttpError(400, "筛选条件格式不对");
    }
    return {
      // A client marker only opts into stricter disconnected-filter handling.
      // Never retain arbitrary client IDs or use this marker to grant access.
      id: typeof f.id === "string" && f.id.startsWith("nav_button_") ? `nav_button_x${i}` : `x${i}`,
      field: { table: f.field.table, column: f.field.column },
      grain: GRAINS.has(f.grain) ? f.grain : undefined,
      op: f.op,
      values,
    };
  });
}

export function registerRoutes(
  app: FastifyInstance,
  overrides: {
    store?: Store;
    driverFor?: typeof driverFor;
    textileStore?: TextileStore;
    accessStore?: AccessStore;
    /** 仅供旧版数据兼容性测试；正式服务始终只展示业务数据。 */
    allowBusinessWrites?: boolean;
  } = {},
): void {
  const store = overrides.store ?? getStore();
  const accessStore =
    overrides.accessStore ??
    new AccessStore(overrides.store ? ":memory:" : undefined);
  if (!overrides.accessStore)
    app.addHook("onClose", async () => accessStore.close());
  const business = () => overrides.textileStore ?? getTextileStore();
  const externalDriver = overrides.driverFor ?? driverFor;
  const getDriver: typeof driverFor = (ds) =>
    ds.id === TEXTILE_SOURCE.id
      ? Promise.resolve(textileDataset(business()))
      : externalDriver(ds);
  const describeUser = (u: StoredUser) => {
    const target = accessStore.home(u),
      r = target ? store.getReport(target) : null;
    return {
      ...publicUser(u),
      canDesign: accessStore.canDesign(u, store.listReports()),
      homeReportId:
        r?.published && accessStore.effective(u, r).actions.includes("view")
          ? r.id
          : null,
    };
  };

  // ------------------------------------------------------------ 登录态
  const currentUser = (req: FastifyRequest): StoredUser | null => {
    const token = req.cookies[COOKIE];
    if (!token) return null;
    const u = store.getSessionUser(sha256(token));
    return u && !u.disabled ? u : null;
  };
  const requireUser = (req: FastifyRequest): StoredUser => {
    const u = currentUser(req);
    if (!u) throw new HttpError(401, "请先登录");
    return u;
  };
  const requireEditor = (req: FastifyRequest): StoredUser => {
    const u = requireUser(req);
    if (u.role !== "editor")
      throw new HttpError(403, "只有管理员可以管理数据源、模型和系统设置");
    return u;
  };
  if (!overrides.allowBusinessWrites)
    app.addHook("preHandler", async (req) => {
      if (isBusinessMutation(req.method, req.routeOptions.url ?? "")) {
        requireUser(req);
        throw new HttpError(
          405,
          "本工具只做自定义展示，业务数据请在来源系统中维护",
        );
      }
    });
  registerTextileRoutes(app, {
    // 兼容旧记录的读取与导出；写入由统一 hook 拦截。
    accountStore: store,
    driverFor: getDriver,
    requireUser,
    requireEditor,
    textileStore: overrides.textileStore,
    restrictLegacyUser: (u) =>
      u.role !== "editor" && accessStore.hasManagedPolicies(),
  });
  const startSession = (
    req: FastifyRequest,
    reply: FastifyReply,
    userId: string,
  ) => {
    const token = newToken();
    const maxAge = config.sessionDays * 86400;
    store.createSession(
      sha256(token),
      userId,
      new Date(Date.now() + maxAge * 1000).toISOString(),
    );
    reply.setCookie(COOKIE, token, {
      path: "/",
      httpOnly: true,
      sameSite: "lax",
      secure: process.env.CC_SECURE_COOKIES === "1" || req.protocol === "https",
      maxAge,
    });
  };

  // 登录失败次数限制：同一用户名或同一来源连续错 5 次，锁 1 分钟
  const fails = new Map<string, { n: number; until: number }>();
  const blocked = (key: string) => (fails.get(key)?.until ?? 0) > Date.now();
  const noteFail = (key: string) => {
    const f = fails.get(key) ?? { n: 0, until: 0 };
    f.n += 1;
    if (f.n >= 5) {
      f.until = Date.now() + 60_000;
      f.n = 0;
    }
    fails.set(key, f);
  };

  app.get("/api/auth/state", async (req): Promise<AuthState> => {
    const u = currentUser(req);
    return {
      needsSetup: store.countUsers() === 0,
      user: u ? describeUser(u) : null,
    };
  });

  app.post("/api/auth/setup", async (req, reply) => {
    if (store.countUsers() > 0) throw new HttpError(400, "已经初始化过了");
    const b = req.body as any;
    const username = checkUsername(b?.username);
    const user = store.createUser({
      username,
      displayName: str(b?.displayName, 60) || username,
      role: "editor",
      passwordHash: hashPassword(checkPassword(b?.password)),
    });
    startSession(req, reply, user.id);
    return publicUser(user);
  });

  app.post("/api/auth/login", async (req, reply) => {
    const b = req.body as any;
    const username = str(b?.username, 40);
    const keys = [`u:${username.toLowerCase()}`, `ip:${req.ip}`];
    if (keys.some(blocked))
      throw new HttpError(429, "尝试次数过多，请 1 分钟后再试");
    const u = store.getUserByName(username);
    if (
      !u ||
      u.disabled ||
      typeof b?.password !== "string" ||
      !verifyPassword(b.password, u.passwordHash)
    ) {
      keys.forEach(noteFail);
      throw new HttpError(401, "用户名或密码不对");
    }
    keys.forEach((k) => fails.delete(k));
    startSession(req, reply, u.id);
    return publicUser(u);
  });

  app.post("/api/auth/logout", async (req, reply) => {
    const token = req.cookies[COOKIE];
    if (token) store.deleteSession(sha256(token));
    reply.clearCookie(COOKIE, { path: "/" });
    return { ok: true };
  });

  app.post("/api/auth/password", async (req, reply) => {
    const u = requireUser(req);
    const b = req.body as any;
    if (
      typeof b?.oldPassword !== "string" ||
      !verifyPassword(b.oldPassword, u.passwordHash)
    )
      throw new HttpError(400, "原密码不对");
    store.updateUser(u.id, {
      passwordHash: hashPassword(checkPassword(b?.newPassword)),
    });
    store.deleteUserSessions(u.id);
    startSession(req, reply, u.id);
    return { ok: true };
  });

  // ------------------------------------------------------------ 账号管理
  const editorCount = () =>
    store.listUsers().filter((x) => x.role === "editor" && !x.disabled).length;

  app.get("/api/users", async (req) => {
    requireEditor(req);
    return store.listUsers().map(publicUser);
  });

  app.post("/api/users", async (req) => {
    requireEditor(req);
    const b = req.body as any;
    const username = checkUsername(b?.username);
    if (store.getUserByName(username))
      throw new HttpError(400, "这个用户名已经有人用了");
    const role: Role = b?.role === "editor" ? "editor" : "viewer";
    const user = store.createUser({
      username,
      displayName: str(b?.displayName, 60) || username,
      role,
      passwordHash: hashPassword(checkPassword(b?.password)),
    });
    return publicUser(user);
  });

  app.patch("/api/users/:id", async (req) => {
    const me = requireEditor(req);
    const { id } = req.params as { id: string };
    const target = store.getUser(id);
    if (!target) throw new HttpError(404, "账号不存在");
    const b = req.body as any;
    const patch: Parameters<typeof store.updateUser>[1] = {};
    if (typeof b?.displayName === "string")
      patch.displayName = str(b.displayName, 60) || target.displayName;
    if (b?.role === "editor" || b?.role === "viewer") patch.role = b.role;
    if (typeof b?.disabled === "boolean") patch.disabled = b.disabled;
    if (b?.password !== undefined)
      patch.passwordHash = hashPassword(checkPassword(b.password));
    const losesEditor =
      target.role === "editor" &&
      !target.disabled &&
      (patch.role === "viewer" || patch.disabled === true);
    if (losesEditor && (target.id === me.id || editorCount() <= 1))
      throw new HttpError(
        400,
        "至少要保留一个可用的编辑者，也不能停用或降级自己",
      );
    store.updateUser(id, patch);
    if (patch.disabled || patch.passwordHash) store.deleteUserSessions(id);
    return publicUser(store.getUser(id)!);
  });

  app.delete("/api/users/:id", async (req) => {
    const me = requireEditor(req);
    const { id } = req.params as { id: string };
    if (id === me.id) throw new HttpError(400, "不能删除自己");
    store.deleteUser(id);
    return { ok: true };
  });

  // ------------------------------------------------------------ 数据源
  const getDs = (id: string): StoredDataSource => {
    if (id === TEXTILE_SOURCE.id) return systemSource();
    const ds = store.getDataSource(id);
    if (!ds) throw new HttpError(404, "数据源不存在");
    return ds;
  };

  /** 把表单输入合到已有记录上（密码留空表示不改） */
  const applyInput = (
    base: StoredDataSource | null,
    b: DataSourceInput,
  ): StoredDataSource => {
    if (!KINDS.includes(b?.kind)) throw new HttpError(400, "请选择数据库类型");
    const name = str(b.name, 80);
    if (!name) throw new HttpError(400, "请给数据源起个名字");
    const mode = b.mode === "env" ? "env" : "fields";
    const t = now();
    const ds: StoredDataSource = {
      id: base?.id ?? newId("ds"),
      name,
      kind: b.kind,
      mode,
      secretEnc: null,
      createdAt: base?.createdAt ?? t,
      updatedAt: t,
    };
    if (b.kind === "sqlite") {
      if (mode !== "fields") throw new HttpError(400, "外部 SQLite 请使用文件模式");
      const file = str(b.database, 260);
      if (!file || b.database?.trim() !== file) throw new HttpError(400, "请填写有效的 SQLite 文件名");
      try { externalSqlitePath(file); }
      catch (error) { throw new HttpError(400, dbErrorMessage(error)); }
      ds.database = file;
      return ds;
    }
    if (mode === "env") {
      const envVar = str(b.envVar, 120);
      if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(envVar))
        throw new HttpError(400, "环境变量名只能包含字母、数字和下划线");
      ds.envVar = envVar;
    } else {
      ds.host = str(b.host, 255);
      if (!ds.host) throw new HttpError(400, "请填写主机");
      const port = Number(b.port);
      ds.port =
        Number.isInteger(port) && port > 0 && port < 65536
          ? port
          : DIALECTS[b.kind].defaultPort;
      ds.database = str(b.database, 128);
      ds.user = str(b.user, 128);
      ds.ssl = !!b.ssl;
      ds.trustServerCertificate = !!b.trustServerCertificate;
      if (typeof b.password === "string" && b.password.length)
        ds.secretEnc = encryptSecret(b.password);
      else if (base?.mode === "fields" && base.kind === b.kind) ds.secretEnc = base.secretEnc;
    }
    return ds;
  };

  app.get("/api/datasources", async (req) => {
    requireEditor(req);
    return [systemSource(), ...store.listDataSources()].map(publicDataSource);
  });

  function systemSource(): StoredDataSource {
    const configuration = textileDatasetConfig(store);
    return {
      ...TEXTILE_SOURCE,
      name: configuration.name,
      updatedAt: configuration.updatedAt,
    };
  }
  const systemId = (req: FastifyRequest) => {
    requireEditor(req);
    if ((req.params as { id: string }).id !== TEXTILE_SOURCE.id)
      throw new HttpError(404, "系统数据集不存在");
  };
  app.get("/api/system-datasets/:id", async (req) => {
    systemId(req);
    return {
      ...textileDatasetConfig(store),
      source: publicDataSource(systemSource()),
    };
  });
  app.put("/api/system-datasets/:id", async (req) => {
    systemId(req);
    const input = req.body as any;
    const current = textileDatasetConfig(store);
    if (input?.revision !== current.revision)
      throw new HttpError(
        409,
        "系统数据集已被其他管理员修改，请重新打开后再保存",
      );
    if (
      typeof input.name !== "string" ||
      !input.name.trim() ||
      input.name.length > 120
    )
      throw new HttpError(400, "数据集名称应为1到120个字符");
    let model: ModelDoc;
    try {
      model = readDatasetModel(input.model);
    } catch (error) {
      throw new HttpError(
        400,
        error instanceof Error ? error.message : "字段配置不正确",
      );
    }
    store.saveSystemDataset(TEXTILE_SOURCE.id, {
      name: input.name.trim(),
      model,
      revision: current.revision + 1,
      updatedAt: now(),
    });
    return {
      ...textileDatasetConfig(store),
      source: publicDataSource(systemSource()),
    };
  });
  app.post("/api/system-datasets/:id/check", async (req) => {
    systemId(req);
    const tables = await textileDataset(business()).listTables();
    return { ok: true, tableCount: tables.length };
  });

  app.post("/api/datasources", async (req) => {
    requireEditor(req);
    const ds = applyInput(null, req.body as DataSourceInput);
    store.saveDataSource(ds);
    return publicDataSource(ds);
  });

  app.put("/api/datasources/:id", async (req) => {
    requireEditor(req);
    const { id } = req.params as { id: string };
    if (id === TEXTILE_SOURCE.id)
      throw new HttpError(
        400,
        "请在系统数据集的「配置与字段」中管理这个数据集",
      );
    const ds = applyInput(getDs(id), req.body as DataSourceInput);
    store.saveDataSource(ds);
    dropDriver(id);
    clearQueryCache(id);
    return publicDataSource(ds);
  });

  app.delete("/api/datasources/:id", async (req) => {
    requireEditor(req);
    const { id } = req.params as { id: string };
    if (id === TEXTILE_SOURCE.id)
      throw new HttpError(
        400,
        "这是保留历史数据的系统数据集，显示配置在「配置与字段」中管理",
      );
    const used = store.listReports().filter((r) => r.datasourceId === id || (r.published && publishedDatasource(r) === id));
    if (used.length)
      throw new HttpError(
        400,
        `还有 ${used.length} 个报表在用这个数据源，不能删除`,
      );
    store.deleteDataSource(id);
    dropDriver(id);
    return { ok: true };
  });

  app.post("/api/datasources/test", async (req) => {
    requireEditor(req);
    const b = req.body as { id?: string; input: DataSourceInput };
    if (b?.id === TEXTILE_SOURCE.id) {
      await textileDataset(business()).listTables();
      return { ok: true, version: "系统数据集可用" };
    }
    const ds = applyInput(b.id ? getDs(b.id) : null, b.input);
    try {
      const driver = await openDriver(resolveConn(ds));
      try {
        return { ok: true, version: await driver.serverVersion() };
      } finally {
        await driver.close();
      }
    } catch (e) {
      throw new HttpError(400, dbErrorMessage(e));
    }
  });

  /** 环境变量模式下，帮用户确认变量存在、能解析（不回显内容） */
  app.post("/api/datasources/env-check", async (req) => {
    requireEditor(req);
    const b = req.body as { kind: DbKind; envVar: string };
    if (!KINDS.includes(b?.kind) || b.kind === "sqlite")
      throw new HttpError(400, "这个数据库类型不支持连接串环境变量");
    const raw = readEnvVar(str(b?.envVar, 120));
    if (!raw) return { found: false };
    const cfg = parseConnString(b.kind, raw);
    return { found: true, database: cfg.database, hasUser: !!cfg.user };
  });

  const withDriver = async <T>(
    id: string,
    fn: (
      driver: Awaited<ReturnType<typeof driverFor>>,
      ds: StoredDataSource,
    ) => Promise<T>,
  ): Promise<T> => {
    const ds = getDs(id);
    try {
      return await fn(await getDriver(ds), ds);
    } catch (e) {
      if (e instanceof HttpError) throw e;
      throw new HttpError(400, dbErrorMessage(e), dbErrorCode(e));
    }
  };

  app.get("/api/datasources/:id/tables", async (req) => {
    requireEditor(req);
    const { id } = req.params as { id: string };
    return withDriver(id, async (d) => {
      const tables = await d.listTables();
      if (id !== TEXTILE_SOURCE.id) return tables;
      const model = textileDatasetConfig(store).model;
      return tables.map((t) => {
        const defaults = model.tables.find(
          (m) => m.schema === t.schema && m.name === t.name,
        );
        return {
          ...t,
          label: defaults?.label,
          description: defaults?.description,
        };
      });
    });
  });

  const tableNames = (input: unknown): TableName[] => {
    if (!Array.isArray(input) || input.length > 500)
      throw new HttpError(400, "表的列表不对");
    return input.map((t: any) => ({
      schema: str(t?.schema, 128),
      name: str(t?.name, 128),
    }));
  };

  app.post("/api/datasources/:id/columns", async (req) => {
    requireEditor(req);
    const { id } = req.params as { id: string };
    const tables = tableNames((req.body as any)?.tables);
    return withDriver(id, async (d) => {
      const [columns, foreignKeys] = await Promise.all([
        listColumnsBatched(d, tables),
        d.listForeignKeys().catch(() => []),
      ]);
      if (id === TEXTILE_SOURCE.id) {
        const defaults = textileDatasetConfig(store).model;
        for (const table of tables) {
          const configured = defaults.tables.find(
            (t) => t.schema === table.schema && t.name === table.name,
          );
          if (configured)
            columns[tableKey(table)] = structuredClone(configured.columns);
        }
      }
      return { columns, foreignKeys };
    });
  });

  app.post("/api/datasources/:id/preview", async (req) => {
    requireEditor(req);
    const { id } = req.params as { id: string };
    const b = req.body as any;
    const [t] = tableNames([b]);
    const limit = Math.min(Math.max(Number(b?.limit) || 100, 1), 500);
    return withDriver(id, async (d, ds) => {
      const dialect = DIALECTS[ds.kind];
      const { top, tail } = dialect.limit(limit);
      return d.query(
        `SELECT ${top}* FROM ${dialect.table(t!.schema, t!.name)}${tail}`,
      );
    });
  });

  /**
   * 在这个数据源的很多张表里都出现的字段名（同步时间、删除标记这类技术字段）。
   * 要读全部表的字段，结果缓存 10 分钟。
   */
  const commonCache = new Map<string, { at: number; names: string[] }>();
  app.get("/api/datasources/:id/common-columns", async (req) => {
    requireEditor(req);
    const { id } = req.params as { id: string };
    const key = `${id}\u0001${getDs(id).updatedAt}`;
    const hit = commonCache.get(key);
    if (hit && Date.now() - hit.at < 10 * 60_000) return { names: hit.names };
    return withDriver(id, async (d) => {
      const tables = await d.listTables();
      const cols = await listColumnsBatched(d, tables);
      const names = [
        ...commonColumnNames(
          tables.map((t) => ({
            columns: (cols[tableKey(t)] ?? []).map((c) => c.name),
          })),
        ),
      ];
      commonCache.set(key, { at: Date.now(), names });
      if (commonCache.size > 200)
        commonCache.delete(commonCache.keys().next().value!);
      return { names };
    });
  });

  /**
   * 字段的示例值：按表的前 1000 行统计每个字段最常见的值、空值、范围。
   * 名字或注释像密码、密钥的字段不取值。结果缓存 5 分钟。
   */
  const PROFILE_ROWS = 1000;
  const profileCache = new Map<string, { at: number; data: TableProfile }>();
  app.post("/api/datasources/:id/profile", async (req) => {
    requireEditor(req);
    const { id } = req.params as { id: string };
    const b = req.body as any;
    const [t] = tableNames([b]);
    const wanted = Array.isArray(b?.columns)
      ? (b.columns as unknown[])
          .map((c) => str(c, 128))
          .filter(Boolean)
          .slice(0, 300)
      : [];
    const key = JSON.stringify([
      id,
      getDs(id).updatedAt,
      t!.schema,
      t!.name,
      wanted,
    ]);
    const hit = profileCache.get(key);
    if (hit && Date.now() - hit.at < 5 * 60_000) return hit.data;
    return withDriver(id, async (d, ds) => {
      const dialect = DIALECTS[ds.kind];
      // 只认库里真有的字段，顺便拿到注释判断是不是敏感字段
      const known = (await d.listColumns([t!]))[tableKey(t!)] ?? [];
      const byName = new Map(known.map((c) => [c.name, c]));
      const cols = (wanted.length ? wanted : known.map((c) => c.name)).filter(
        (n) => byName.has(n),
      );
      const out: TableProfile = { sampled: 0, columns: {} };
      const readable = cols.filter((n) => {
        const c = byName.get(n)!;
        if (!isSensitiveColumn(c.name, c.comment)) return true;
        out.columns[n] = {
          sensitive: true,
          n: 0,
          nulls: 0,
          distinct: 0,
          top: [],
        };
        return false;
      });
      if (readable.length) {
        const { top, tail } = dialect.limit(PROFILE_ROWS);
        const res = await d.query(
          `SELECT ${top}${readable.map((n) => dialect.quote(n)).join(", ")} FROM ${dialect.table(t!.schema, t!.name)}${tail}`,
        );
        out.sampled = res.rows.length;
        readable.forEach((n, i) => {
          out.columns[n] = profileColumn(
            res.rows.map((r) => r[i] ?? null),
            byName.get(n)!.dataType,
          );
        });
      }
      profileCache.set(key, { at: Date.now(), data: out });
      if (profileCache.size > 200)
        profileCache.delete(profileCache.keys().next().value!);
      return out;
    });
  });

  /** 连线时自动判断两端是「一」还是「多」：这一列的非空值有没有重复 */
  app.post("/api/datasources/:id/cardinality", async (req) => {
    requireEditor(req);
    const { id } = req.params as { id: string };
    const b = req.body as any;
    const ends = [b?.a, b?.b].map((e: any) => ({
      schema: str(e?.schema, 128),
      name: str(e?.name, 128),
      column: str(e?.column, 128),
    }));
    return withDriver(id, async (d, ds) => {
      const dialect = DIALECTS[ds.kind];
      const side = async (e: {
        schema: string;
        name: string;
        column: string;
      }) => {
        const col = dialect.quote(e.column);
        try {
          const { rows } = await d.query(
            `SELECT COUNT(${col}), COUNT(DISTINCT ${col}) FROM ${dialect.table(e.schema, e.name)}`,
          );
          const [total, distinct] = rows[0] ?? [];
          return Number(total) === Number(distinct) ? "one" : "many";
        } catch {
          return "many";
        }
      };
      const [a, bb] = await Promise.all(ends.map((e) => side(e)));
      return { a, b: bb };
    });
  });

  // ------------------------------------------------------------ 报表
  const getReport = (id: string): StoredReport => {
    const r = store.getReport(id);
    if (!r) throw new HttpError(404, "报表不存在");
    return r;
  };
  const canView = (u: StoredUser, r: StoredReport) =>
    accessStore.effective(u, r).actions.includes("view");
  const requireAction = (
    req: FastifyRequest,
    r: StoredReport,
    action: BoardAction,
  ) => {
    const u = requireUser(req);
    if (!accessStore.effective(u, r).actions.includes(action))
      throw new HttpError(403, "你没有这项看板操作权限");
    return u;
  };
  // Inspect only target scope, never recurse through target link actions.
  const reportLinkAvailable = (u: StoredUser, id: string) => {
    const target = store.getReport(id);
    return !!target?.published && !!target.publishedAt && canView(u, target) &&
      scopedDoc(target.published.doc, target.published.model, accessStore.effective(u, target, "published")).pages.length > 0;
  };
  const safePublished = (u: StoredUser, r: StoredReport) => {
    const a = accessStore.effective(u, r, "published");
    const doc = presentationDoc(scopedDoc(r.published!.doc, r.published!.model, a));
    const allowed = new Map<string, boolean>();
    for (const page of doc.pages) {
      if (page.acceptParameter && !acceptedParameter(page,scopedModel(r.published!.model,a))) delete page.acceptParameter;
      for (const visual of page.visuals) {
        if (visual.buttonAction?.kind === "reportParameter") { try { parameterDetails(u,r,page.id,visual.id); } catch { delete visual.buttonAction; } }
      }
    }
    for (const page of doc.pages) for (const visual of page.visuals) {
      const action = visual.buttonAction;
      if (action?.kind !== "reportLink") continue;
      if (!allowed.has(action.reportId)) allowed.set(action.reportId, reportLinkAvailable(u, action.reportId));
      if (action.reportId === r.id || !allowed.get(action.reportId)) delete visual.buttonAction;
    }
    return {
      access: a,
      doc,
      model: scopedModel(r.published!.model, a),
    };
  };
  const parameterDetails = (u:StoredUser, source:StoredReport, pageId:string, buttonId:string) => {
    const fail=()=>{throw new HttpError(403,"跨看板参数配置当前不可用");};
    if(!source.published || !source.publishedAt) return fail();
    const sa=accessStore.effective(u,source,"published"); if(!sa.actions.includes("view"))return fail();
    const sp=scopedDoc(source.published.doc,source.published.model,sa).pages.find(p=>p.id===pageId);
    const button=sp?.visuals.find(v=>v.id===buttonId&&v.type==="actionButton"), action=button?.buttonAction;
    if(!isButtonAction(action)||action.kind!=="reportParameter"||action.reportId===source.id)return fail();
    const sv=sp!.visuals.find(v=>v.id===action.sourceVisualId), item=sv?.wells.axis?.[0];
    if(sv?.type!=="slicer"||sv.wells.axis?.length!==1||!item?.field||item.kind!=="column"||(item.grain&&item.grain!=="raw"))return fail();
    const target=store.getReport(action.reportId);
    if(!target?.published||!target.publishedAt||publishedDatasource(target)!==publishedDatasource(source))return fail();
    const ta=accessStore.effective(u,target,"published");if(!ta.actions.includes("view"))return fail();
    const tp=scopedDoc(target.published.doc,target.published.model,ta).pages.find(p=>p.id===action.pageId);
    if(!tp)return fail();
    const field=acceptedParameter(tp,scopedModel(target.published.model,ta)), column=parameterColumn(scopedModel(source.published.model,sa),item.field);
    if(!field||!column||parameterColumn(target.published.model,field)?.dataType!==column.dataType||!["number","string"].includes(column.dataType))return fail();
    return {source,target,sa,ta,sp:sp!,tp,sv,button:button!,sourceField:item.field,targetField:field,type:column.dataType};
  };
  const parameterBinding=(req:FastifyRequest,u:StoredUser,d:ReturnType<typeof parameterDetails>)=>JSON.stringify([sha256(req.cookies[COOKIE]!),u.id,u.role,d.source.id,d.source.publishedRev,d.source.publishedAt,publishedDatasource(d.source),d.sa,d.target.id,d.target.publishedRev,d.target.publishedAt,publishedDatasource(d.target),d.ta]);
  const parameters=createReportParameters();
  const verifyParameter=(req:FastifyRequest,token:unknown,targetId:string,pageId?:string) => {
    const lease=parameters.get(token);
    if(!lease||lease.targetId!==targetId||(pageId!==undefined&&lease.targetPage!==pageId))throw new HttpError(409,"跳转上下文已失效，请从来源重新打开","navigation_context_expired");
    const u=requireUser(req),d=parameterDetails(u,getReport(lease.sourceId),lease.sourcePage,lease.buttonId);
    if(parameterBinding(req,u,d)!==lease.binding)throw new HttpError(409,"跳转权限或发布已变化，请从来源重新打开","navigation_context_expired");
    return lease;
  };
  app.get("/api/reports/:id/parameter-targets",req=>{
    const source=getReport(str((req.params as {id:string}).id,200)),u=requireAction(req,source,"design");
    if(!source.published)return [];
    return store.listReports().flatMap(target=>{
      if(target.id===source.id||!target.published||!target.publishedAt||publishedDatasource(target)!==publishedDatasource(source))return [];
      const a=accessStore.effective(u,target,"published");if(!a.actions.includes("view"))return [];
      const model=scopedModel(target.published.model,a);
      return scopedDoc(target.published.doc,target.published.model,a).pages.flatMap(page=>{
        const field=acceptedParameter(page,model);if(!field)return [];
        return [{reportId:target.id,pageId:page.id,name:target.published!.name+" / "+page.name,field,type:parameterColumn(model,field)!.dataType}];
      });
    });
  });
  app.post("/api/reports/:id/parameter-context",req=>{
    const id=str((req.params as {id:string}).id,200),body=req.body as {token?:unknown};
    const lease=verifyParameter(req,body?.token,id);return {pageId:lease.targetPage,expiresAt:lease.expires};
  });
  const exportFingerprint = (req: FastifyRequest, u: StoredUser, r: StoredReport, access: EffectiveAccess) =>
    exportContextMac(JSON.stringify([
      "pdf-export-v1",sha256(req.cookies[COOKIE]!),u.id,u.role,r.id,r.publishedRev,r.publishedAt,publishedDatasource(r),access,
    ]));
  const isDirty = (r: StoredReport) =>
    !!r.published && r.publishedRev !== r.rev;
  registerRecordRoutes(app, {
    requireUser,
    report: getReport,
    access: accessStore,
    store: business,
  });
  const accessInput = <T>(fn: () => T): T => {
    try {
      return fn();
    } catch (e) {
      throw new HttpError(
        400,
        e instanceof Error ? e.message : "权限设置格式不对",
      );
    }
  };
  app.get("/api/access/groups", async (req) => {
    requireEditor(req);
    return accessStore.groups();
  });
  app.get("/api/access/accounts/:userId", async (req) => {
    requireEditor(req);
    const target = store.getUser((req.params as { userId: string }).userId);
    if (!target) throw new HttpError(404, "账号不存在");
    return accountAccess(store, accessStore, target);
  });
  app.put("/api/access/accounts/:userId", async (req) => {
    requireEditor(req);
    const target = store.getUser((req.params as { userId: string }).userId);
    if (!target) throw new HttpError(404, "账号不存在");
    try {
      const result = saveAccountAccess(
        store,
        accessStore,
        target,
        req.body as any,
      );
      clearQueryCache();
      return result;
    } catch (error) {
      throw new HttpError(
        error instanceof AccountAccessConflict ? 409 : 400,
        error instanceof Error ? error.message : "账号权限保存失败",
      );
    }
  });
  app.put("/api/access/groups/:id", async (req) => {
    requireEditor(req);
    const id = (req.params as any).id;
    const input = { ...(req.body as any), id };
    if (input.userIds?.some((key: string) => !store.getUser(key)))
      throw new HttpError(400, "权限组包含不存在的账号");
    return accessInput(() => accessStore.saveGroup(input));
  });
  app.delete("/api/access/groups/:id", async (req) => {
    requireEditor(req);
    accessStore.deleteGroup((req.params as any).id);
    return { ok: true };
  });
  app.get("/api/reports/:id/access", async (req) => {
    requireEditor(req);
    const r = getReport((req.params as any).id);
    if ((req.query as { explicit?: string }).explicit === "true")
      return editablePolicy(store, accessStore, r);
    return (
      accessStore.policy(r.id) ?? {
        reportId: r.id,
        revision: 0,
        enabled: false,
        grants: [],
      }
    );
  });
  app.put("/api/reports/:id/access", async (req) => {
    requireEditor(req);
    const r = getReport((req.params as any).id),
      input = accessInput(() =>
        readPolicy({ ...(req.body as any), reportId: r.id }),
      );
    for (const g of input.grants ?? []) {
      if (
        g.subject === "user"
          ? !store.getUser(g.subjectId)
          : !accessStore.groups().some((x) => x.id === g.subjectId)
      )
        throw new HttpError(400, "授权对象不存在");
      for (const f of [
        ...(g.deniedFields ?? []),
        ...(g.filters ?? []).map((x: any) => x.field),
      ])
        if (
          !r.model.tables.some(
            (t) =>
              t.id === f?.table && t.columns.some((c) => c.name === f.column),
          )
        )
          throw new HttpError(400, "权限字段不在当前模型中");
    }
    const saved = accessInput(() => accessStore.savePolicy(input));
    clearQueryCache();
    return saved;
  });
  app.put("/api/access/home/:userId", async (req) => {
    const u = requireUser(req),
      userId = (req.params as any).userId;
    if (u.role !== "editor" && u.id !== userId)
      throw new HttpError(403, "不能修改他人的默认看板");
    const target = store.getUser(userId);
    if (!target) throw new HttpError(404, "账号不存在");
    const reportId = (req.body as any)?.reportId ?? null;
    if (
      reportId &&
      (!store.getReport(reportId) || !canView(target, getReport(reportId)))
    )
      throw new HttpError(400, "默认看板须为该账号有权访问的看板");
    accessInput(() => accessStore.setHome(userId, reportId));
    return { ok: true };
  });
  app.get("/api/access/homes", async (req) => {
    requireEditor(req);
    return Object.fromEntries(
      store.listUsers().map((u) => [u.id, accessStore.home(u)]),
    );
  });

  const summary = (
    r: StoredReport,
    dsMap: Map<string, StoredDataSource>,
    published: boolean,
  ): ReportSummary => {
    const doc = published && r.published ? r.published.doc : r.doc;
    const datasourceId = published ? publishedDatasource(r) : r.datasourceId;
    const ds = dsMap.get(datasourceId);
    return {
      id: r.id,
      name: published && r.published ? r.published.name : r.name,
      datasourceId,
      datasourceName: ds?.name ?? "（数据源已删除）",
      datasourceKind: ds?.kind ?? null,
      updatedAt: r.updatedAt,
      publishedAt: r.publishedAt,
      visibility: r.visibility,
      dirty: isDirty(r),
      pageCount: doc.pages.length,
      visualCount: doc.pages.reduce((n, p) => n + p.visuals.length, 0),
    };
  };

  const full = (r: StoredReport): ReportFull => {
    const ds =
      r.datasourceId === TEXTILE_SOURCE.id
        ? systemSource()
        : store.getDataSource(r.datasourceId);
    return {
      publicationMenu: menuOptions(r.navigation, r.doc, r.name),
      revision: r.rev,
      id: r.id,
      name: r.name,
      datasourceId: r.datasourceId,
      datasourceName: ds?.name ?? "（数据源已删除）",
      datasourceKind: ds?.kind ?? null,
      model: r.model,
      doc: presentationDoc(r.doc),
      updatedAt: r.updatedAt,
      publishedAt: r.publishedAt,
      visibility: r.visibility,
      viewerIds: r.viewerIds,
      allowExport: r.allowExport,
      dirty: isDirty(r),
    };
  };

  app.get("/api/publications", async (req): Promise<PublicationIndex> => {
    const user = requireUser(req);
    const reports = store.listReports();
    return {
      canWork:
        user.role === "editor" ||
        reports.some((report) =>
          accessStore
            .effective(user, report)
            .actions.some(
              (action) => action === "design" || action === "publish",
            ),
        ),
      menus: reports
        .flatMap((report) => {
          if (
            !report.published ||
            !report.publishedAt ||
            !canView(user, report)
          )
            return [];
          const { doc } = safePublished(user, report);
          if (!doc.pages.length) return [];
          const options = menuOptions(
            report.published.menu,
            doc,
            report.published.name,
          );
          return [
            {
              reportId: report.id,
              ...options,
              publishedAt: report.publishedAt,
              pages: doc.pages.map((page) => ({
                id: page.id,
                name: page.name,
              })),
            },
          ];
        })
        .sort(
          (a, b) =>
            a.order - b.order ||
            a.name.localeCompare(b.name, "zh-CN") ||
            a.reportId.localeCompare(b.reportId),
        ),
    };
  });

  // Next's discoverability layer reads the same report-owned models and the same ACLs as the editor.
  app.get("/api/data-library", async (req): Promise<{ models: LibraryModel[]; limited: boolean }> => {
    const u = requireUser(req);
    const sourceNames = u.role === "editor"
      ? new Map([systemSource(), ...store.listDataSources()].map(d => [d.id, d.name]))
      : new Map<string, string>();
    const models: LibraryModel[] = [];
    for (const report of store.listReports()) {
      const effective = accessStore.effective(u, report);
      // A page/visual-scoped or view-only member must not discover unrelated schema.
      if (!effective.actions.includes("design") || effective.pageIds !== null || effective.visualIds !== null) continue;
      if (models.length === 100) return { models, limited: true };
      const model = scopedModel(report.model, effective);
      models.push({
        id: report.id, name: report.name, sourceName: sourceNames.get(report.datasourceId),
        updatedAt: report.updatedAt, revision: report.rev, isPublished: !!report.published, ...outlineModel(model),
      });
    }
    return { models, limited: false };
  });

  app.post("/api/data-library/:id/measures", async (req, reply) => {
    requireEditor(req); // Same permission as changing the data model in the existing report editor.
    const r = getReport((req.params as { id: string }).id);
    const b = req.body as Partial<MetricInput> | null;
    if (!Number.isSafeInteger(b?.revision) || b?.revision !== r.rev)
      throw new HttpError(409, "该模型已有新版本，请刷新目录后再配置指标", "revision_conflict");
    const measure = accessInput(() => catalogMeasure(b, r.model, newId("m")));
    validateMeasureExpr(measure.expr);
    r.model = { ...r.model, measures: [...r.model.measures, measure] };
    r.rev++;
    r.updatedAt = now();
    store.saveReport(r);
    return reply.status(201).send({ id: measure.id, revision: r.rev });
  });

  app.get("/api/reports", async (req) => {
    const u = requireUser(req);
    const dsMap = new Map(
      [systemSource(), ...store.listDataSources()].map((d) => [d.id, d]),
    );
    const all = store.listReports();
    return all
      .filter(
        (r) =>
          (!!r.published && canView(u, r)) ||
          accessStore
            .effective(u, r)
            .actions.some((a) => a === "design" || a === "publish"),
      )
      .map((r) => ({
        ...summary(
          r,
          dsMap,
          u.role !== "editor" &&
            !accessStore.effective(u, r).actions.includes("design"),
        ),
        permissions: accessStore.effective(u, r).actions,
        ...(u.role === "editor"
          ? {}
          : { datasourceName: "", datasourceId: "" }),
      }));
  });

  app.post("/api/reports", async (req) => {
    const u = requireEditor(req);
    const b = req.body as any;
    const ds = getDs(str(b?.datasourceId, 60));
    const r: StoredReport = {
      id: newId("r"),
      name: str(b?.name, 120) || "未命名看板",
      datasourceId: ds.id,
      model:
        ds.id === TEXTILE_SOURCE.id
          ? textileDatasetConfig(store).model
          : { tables: [], relationships: [], measures: [] },
      doc:
        ds.id === TEXTILE_SOURCE.id && b?.template === "textile-operations"
          ? textileDashboardDoc()
          : ds.id === TEXTILE_SOURCE.id && b?.template === "color-flow"
            ? textileTemplateDoc()
            : emptyDoc(),
      rev: 1,
      updatedAt: now(),
      createdBy: u.id,
      published: null,
      publishedRev: null,
      publishedAt: null,
      visibility: "users",
      viewerIds: [],
      allowExport: true,
    };
    store.saveReport(r);
    return full(r);
  });

  app.get("/api/reports/:id", async (req) => {
    const r = getReport((req.params as { id: string }).id),
      u = requireAction(req, r, "design"),
      a = accessStore.effective(u, r);
    return {
      ...full(r),
      publicationMenu: menuOptions(
        r.navigation,
        scopedDoc(r.doc, r.model, a),
        r.name,
      ),
      model: scopedModel(r.model, a),
      doc: presentationDoc(scopedDoc(r.doc, r.model, a)),
      permissions: a.actions,
    };
  });

  app.put("/api/reports/:id", async (req) => {
    const r = getReport((req.params as { id: string }).id);
    const u = requireAction(req, r, "design");
    const b = req.body as { name?: string; model?: ModelDoc; doc?: ReportDoc; revision?: number };
    if (b?.revision !== undefined && b.revision !== r.rev)
      throw new HttpError(409, "该看板在别处有更新。请保留当前修改并重新加载后再编辑", "revision_conflict");
    if (typeof b?.name === "string" && b.name.trim()) r.name = str(b.name, 120);
    if (b?.model) {
      if (
        u.role !== "editor" &&
        JSON.stringify(b.model) !==
          JSON.stringify(scopedModel(r.model, accessStore.effective(u, r)))
      )
        throw new HttpError(403, "只有管理员能更改数据模型");
      validateModelMeasures(b.model);
      if (u.role === "editor") r.model = b.model;
    }
    if (b?.doc) {
      accessInput(() => validateCardTemplates(b.doc!));
      if (!Array.isArray(b.doc.pages) || !b.doc.pages.length)
        throw new HttpError(400, "报表格式不对");
      r.doc =
        u.role === "editor"
          ? b.doc
          : accessInput(() =>
              mergeScopedDoc(
                r.doc,
                b.doc!,
                r.model,
                accessStore.effective(u, r),
              ),
            );
    }
    r.rev += 1;
    r.updatedAt = now();
    store.saveReport(r);
    return { updatedAt: r.updatedAt, dirty: isDirty(r), revision: r.rev };
  });

  app.delete("/api/reports/:id", async (req) => {
    requireEditor(req);
    store.deleteReport((req.params as { id: string }).id);
    return { ok: true };
  });

  app.post("/api/reports/:id/duplicate", async (req) => {
    const u = requireEditor(req);
    const src = getReport((req.params as { id: string }).id);
    const copy: StoredReport = {
      ...src,
      navigation: undefined,
      id: newId("r"),
      name: `${src.name} 副本`,
      rev: 1,
      updatedAt: now(),
      createdBy: u.id,
      published: null,
      publishedRev: null,
      publishedAt: null,
      visibility: "users",
      viewerIds: [],
      allowExport: true,
    };
    store.saveReport(copy);
    return full(copy);
  });

  app.put("/api/reports/:id/datasource", async (req) => {
    requireEditor(req);
    const r = getReport((req.params as { id: string }).id);
    const ds = getDs(str((req.body as any)?.datasourceId, 60));
    const old = store.getDataSource(r.datasourceId);
    if (old && old.kind !== ds.kind)
      throw new HttpError(400, "只能换成同一种数据库的数据源");
    // 旧快照未包含数据源，首次切换草稿时保留它原本使用的连接。
    if (r.published && !r.published.datasourceId)
      r.published.datasourceId = r.datasourceId;
    r.datasourceId = ds.id;
    r.rev += 1;
    r.updatedAt = now();
    store.saveReport(r);
    return full(r);
  });

  app.post("/api/reports/:id/publish", async (req) => {
    const r = getReport((req.params as { id: string }).id);
    const u = requireAction(req, r, "publish");
    const b = req.body as any;
    if (u.role === "editor") {
      if (b?.visibility === "users" || b?.visibility === "all")
        r.visibility = b.visibility;
      if (Array.isArray(b?.viewerIds))
        r.viewerIds = b.viewerIds
          .filter((x: unknown) => typeof x === "string")
          .slice(0, 2000);
      if (typeof b?.allowExport === "boolean") r.allowExport = b.allowExport;
    }
    if (b?.menu !== undefined) {
      const allowed =
        u.role === "editor"
          ? r.doc
          : scopedDoc(r.doc, r.model, accessStore.effective(u, r));
      r.navigation = accessInput(() => readMenu(b.menu, allowed, r.name));
    }
    const navigation = menuOptions(r.navigation, r.doc, r.name);
    r.navigation = navigation;
    r.published = {
      datasourceId: r.datasourceId,
      name: r.name,
      model: r.model,
      doc: presentationDoc(r.doc),
      menu: navigation,
    };
    r.publishedRev = r.rev;
    r.publishedAt = now();
    store.saveReport(r);
    const a = accessStore.effective(u, r);
    return {
      ...full(r),
      publicationMenu: menuOptions(
        r.navigation,
        scopedDoc(r.doc, r.model, a),
        r.name,
      ),
      model: scopedModel(r.model, a),
      doc: presentationDoc(scopedDoc(r.doc, r.model, a)),
      viewerIds: u.role === "editor" ? r.viewerIds : [],
      permissions: a.actions,
    };
  });

  app.post("/api/reports/:id/unpublish", async (req) => {
    const r = getReport((req.params as { id: string }).id);
    const u = requireAction(req, r, "publish");
    r.published = null;
    r.publishedRev = null;
    r.publishedAt = null;
    store.saveReport(r);
    const a = accessStore.effective(u, r);
    return {
      ...full(r),
      publicationMenu: menuOptions(
        r.navigation,
        scopedDoc(r.doc, r.model, a),
        r.name,
      ),
      model: scopedModel(r.model, a),
      doc: presentationDoc(scopedDoc(r.doc, r.model, a)),
      viewerIds: u.role === "editor" ? r.viewerIds : [],
      permissions: a.actions,
    };
  });

  app.get(
    "/api/reports/:id/published",
    async (req): Promise<PublishedReport> => {
      const u = requireUser(req);
      const r = getReport((req.params as { id: string }).id);
      if (!r.published || !r.publishedAt)
        throw new HttpError(404, "这个报表还没有发布");
      if (!canView(u, r)) throw new HttpError(403, "你没有查看这个报表的权限");
      const safe = safePublished(u, r);
      if (!safe.doc.pages.length)
        throw new HttpError(403, "这份看板没有可供你查看的页面");
      return {
        id: r.id,
        name: r.published.name,
        publicationMenu: menuOptions(
          r.published.menu,
          safe.doc,
          r.published.name,
        ),
        model: safe.model,
        doc: safe.doc,
        publishedAt: r.publishedAt,
        allowExport: safe.access.actions.includes("export"),
        // Server-keyed, session-bound comparison metadata; not a bearer capability.
        exportContext: safe.access.actions.includes("export") ? exportFingerprint(req,u,r,safe.access) : undefined,
        permissions: safe.access.actions,
      };
    },
  );

  // ------------------------------------------------------------ 取数
  app.get("/api/reports/:id/review", async (req): Promise<PublishedReport> => {
    const u = requireUser(req),
      r = getReport((req.params as any).id),
      a = accessStore.effective(u, r);
    if (!a.actions.some((x) => x === "design" || x === "publish"))
      throw new HttpError(403, "没有预览待发布设计的权限");
    return {
      id: r.id,
      name: r.name,
      model: scopedModel(r.model, a),
      doc: presentationDoc(scopedDoc(r.doc, r.model, a)),
      publishedAt: r.updatedAt,
      allowExport: a.actions.includes("export"),
      permissions: a.actions,
    };
  });
  // A query can outlive logout, revocation or a changed publication. Check again
  // immediately before returning results, rather than trusting its starting scope.
  const queryResponseGuard = (
    req: FastifyRequest, user: StoredUser, report: StoredReport,
    mode: "draft" | "published", initialAccess: EffectiveAccess,
  ) => {
    const scope = JSON.stringify(initialAccess);
    // Model/document writes increment rev; publish pins that rev. A same-tick
    // republish with the same rev/source has the same query content. Avoid
    // serializing the entire report for every visual; draft edits stay isolated.
    const selection = (r: StoredReport) => mode === "draft"
      ? JSON.stringify([r.rev, r.datasourceId])
      : JSON.stringify([r.publishedRev, r.publishedAt, publishedDatasource(r)]);
    const selected = selection(report);
    return () => {
      const current = requireUser(req);
      const latest = getReport(report.id);
      // Classification only: every changed context is still rejected before any data returns.
      // Identity, scope and datasource changes take priority even when revision also changed.
      const contextChanged = current.id !== user.id || current.role !== user.role ||
        JSON.stringify(accessStore.effective(current, latest, mode)) !== scope ||
        (mode === "draft" && latest.datasourceId !== report.datasourceId) ||
        (mode === "published" && !latest.published);
      if (contextChanged || selection(latest) !== selected)
        throw new HttpError(409, "查询期间设计、发布版本或权限已变化，请刷新后重试",
          !contextChanged && mode === "draft" && latest.rev !== report.rev
            ? "draft_revision_changed" : "query_context_changed");
    };
  };
  const queryBudget = createQueryBudget();
  const refreshGenerations = createPageRefresh();
  const refreshBinding = (req: FastifyRequest, u: StoredUser, r: StoredReport, pageId: string, a: EffectiveAccess) =>
    JSON.stringify([sha256(req.cookies[COOKIE]!),u.id,u.role,r.id,pageId,r.publishedRev,r.publishedAt,publishedDatasource(r),a]);
  app.post("/api/reports/:id/refresh-page", async (req) => {
    const u = requireUser(req), r = getReport((req.params as {id:string}).id);
    const body = req.body as {pageId?: unknown; visualId?: unknown};
    if (!r.published || !r.publishedAt || !canView(u,r)) throw new HttpError(403,"页面当前不可刷新");
    const safe = safePublished(u,r), pageId = str(body?.pageId,200), visualId = str(body?.visualId,200);
    const page = safe.doc.pages.find(p=>p.id===pageId);
    if (!page?.visuals.some(v=>v.id===visualId && v.type==="actionButton" && v.buttonAction?.kind==="refreshPageData")) throw new HttpError(403,"页面当前不可刷新");
    const lease = refreshGenerations.issue(u.id,refreshBinding(req,u,r,pageId,safe.access));
    if (!lease) throw new HttpError(429,"刷新过于频繁或服务繁忙，请至少10秒后重试","refresh_busy");
    return lease;
  });
  const executeReportQuery = async (
    req: FastifyRequest, u: StoredUser, r: StoredReport, datasourceId: string,
    effective: EffectiveAccess, model: ModelDoc, visual: Visual, filters: FilterDef[],
    verifyResponse: () => void, search?: string, opts?: QueryOpts, refreshPartition?: string,
    carriedForNotice?: ReadonlySet<FilterDef>,
  ) => {
    const ds = datasourceId === TEXTILE_SOURCE.id ? systemSource() : store.getDataSource(datasourceId);
    if (!ds) throw new HttpError(400, "这个报表的数据源已被删除");
    let skippedCarry = false;
    const ctx = {
      observeSkipped: carriedForNotice ? (skipped: readonly FilterDef[]) => {
        if (skipped.some(f => carriedForNotice.has(f))) skippedCarry = true;
      } : undefined,
      dsId: ds.id,
      model,
      driver: null as any,
      dialect: DIALECTS[ds.kind],
      sql: [] as string[],
      warnings: new Set<string>(),
      mandatoryFilters: effective.filters,
    };
    let data: Awaited<ReturnType<typeof queryVisual>>;
    try {
      ctx.driver =
        ds.id === TEXTILE_SOURCE.id
          ? textileDataset(business(), u)
          : await getDriver(ds);
      ctx.dsId +=
        ":" +
        u.id +
        ":" +
        (accessStore.policy(r.id)?.revision ?? 0) +
        ":" +
        (ctx.driver.cacheKey ?? "");
      if (refreshPartition) ctx.dsId += ":page-refresh:" + refreshPartition;
      data = await queryBudget.execute(ds.id, () => queryVisual(
        ctx, visual, filters, search, opts,
      ));
    } catch (e) {
      // Do not return a stale administrator's detailed driver error after revocation.
      verifyResponse();
      if (e instanceof HttpError) throw e;
      if (e instanceof QueryBusyError) throw new HttpError(429, e.message, "query_busy");
      if (e instanceof QueryError) throw new HttpError(400, e.message, e.code);
      const code = dbErrorCode(e);
      // Driver messages may contain SQL, connection strings or data values.
      req.log.warn({ sourceId: ds.id, category: code }, "query failed");
      if (code === "timeout")
        throw new HttpError(400, "查询超时了，数据太多", code);
      if (code === "connect")
        throw new HttpError(
          400,
          u.role === "editor" && visual.type !== "boxplot"
            ? dbErrorMessage(e)
            : "暂时连不上数据库，请稍后再试",
          code,
        );
      throw new HttpError(
        400,
        u.role === "editor" && visual.type !== "boxplot"
          ? `查询出错：${dbErrorMessage(e)}`
          : "查询出错，请联系报表作者",
        code,
      );
    }
    verifyResponse();
    if (skippedCarry) data.navigationFilterSkipped = true;
    if (u.role === "editor" && visual.type !== "boxplot") data.sql = ctx.sql;
    return data;
  };
  app.post("/api/reports/:id/analysis", async (req) => {
    const r = getReport((req.params as { id: string }).id);
    const u = requireAction(req, r, "design");
    const effective = accessStore.effective(u, r);
    // Ad-hoc generation must not widen an explicit component allowlist.
    if (effective.visualIds !== null)
      throw new HttpError(403, "组件范围受限的账号不能使用自由分析");
    const body = req.body as { prompt?: unknown; pageId?: unknown };
    if (typeof body?.prompt !== "string" || !body.prompt.trim() || body.prompt.length > 500 || typeof body.pageId !== "string")
      throw new HttpError(400, "请输入分析需求及有效页面");
    const page = r.doc.pages.find(p => p.id === body.pageId);
    if (!page || (effective.pageIds !== null && !effective.pageIds.includes(page.id)))
      throw new HttpError(403, "不能分析无权限页面");
    validateModelMeasures(r.model);
    const model = scopedModel(r.model, effective);
    const verifyResponse = queryResponseGuard(req, u, r, "draft", effective);
    const sourceRevision = r.rev;
    const sourcePolicy = JSON.stringify(effective);
    const plan = await planLocalAnalysis(body.prompt, model);
    // Optional model I/O can outlive a revocation, session invalidation or edit.
    const refreshed = getReport(r.id);
    const refreshedUser = requireAction(req, refreshed, "design");
    if (refreshed.rev !== sourceRevision || refreshed.datasourceId !== r.datasourceId ||
        JSON.stringify(accessStore.effective(refreshedUser, refreshed)) !== sourcePolicy)
      throw new HttpError(409, "分析期间设计或权限已变化，请刷新后重试");
    if (plan.status !== "ready" || !plan.visual) return { plan };
    const visual = scopedVisual(plan.visual, model, effective);
    if (!visual) throw new HttpError(403, "分析建议使用了无权限内容");
    const fixed = [...sanitizeFilters(r.doc.filters), ...sanitizeFilters(page.filters)]
      .map((f, i) => ({ ...f, id: `analysis-fixed-${i}` }));
    if (fixed.some(f => deniedField(effective, f.field)))
      throw new HttpError(403, "页面固定筛选使用了无权限字段，不能继续分析");
    // Fixed filters are mandatory: disconnected/empty predicates must fail closed.
    const analysisAccess = { ...effective, filters: [...effective.filters, ...fixed] };
    const data = await executeReportQuery(req, u, r, r.datasourceId, analysisAccess, r.model, visual, [], verifyResponse);
    // No raw rows, query SQL or provider request is included in the response.
    return { plan: { ...plan, visual }, report: summarizeAnalysis(data) };
  });
  app.post("/api/reports/:id/prepare-parameter",async(req)=>{
    const u=requireUser(req),source=getReport(str((req.params as {id:string}).id,200));
    const body=req.body as {pageId?:unknown;visualId?:unknown;value?:unknown;extra?:unknown};
    const d=parameterDetails(u,source,str(body?.pageId,200),str(body?.visualId,200));
    if(!parameterValue(d.type,body?.value)||!Array.isArray(body?.extra)||body.extra.length>20)throw new HttpError(400,"需要一个有效类型值及有限的当前筛选");
    if(body.extra.some((f:any)=>f?.grain&&f.grain!=="raw"))throw new HttpError(400,"不支持分组参数筛选");
    const extra=sanitizeFilters(body.extra);
    for(const f of extra){const col=parameterColumn(scopedModel(source.published!.model,d.sa),f.field);if(!col||!["eq","in"].includes(f.op)||(f.grain&&f.grain!=="raw")||f.values.length!==1||!parameterValue(col.dataType,f.values[0]))throw new HttpError(400,"当前筛选必须是可访问字段的单个未分组等值");}
    if(!parameters.admit(u.id))throw new HttpError(429,"跳转过于频繁或服务繁忙，请稍后重试");
    const binding=parameterBinding(req,u,d),check=()=>{const current=requireUser(req),latest=parameterDetails(current,getReport(source.id),d.sp.id,d.button.id);if(parameterBinding(req,current,latest)!==binding)throw new HttpError(409,"查询期间发布或权限变化");};
    const fixed=[...source.published!.doc.filters,...d.sp.filters,...d.sv.filters,...d.button.filters,...extra,{id:"candidate",field:d.sourceField,op:"eq" as const,values:[body.value]}].map((f,i)=>({...f,id:`parameter_source_${i}`}));
    if(fixed.some(f=>deniedField(d.sa,f.field)))throw new HttpError(403,"参数筛选字段不可访问");
    const data=await executeReportQuery(req,u,source,publishedDatasource(source),{...d.sa,filters:[...d.sa.filters,...fixed]},source.published!.model,d.sv,[],check,undefined,undefined,"parameter-proof-"+randomBytes(24).toString("hex"));
    const index=data.main.fields.findIndex(f=>f.role==="dim"&&f.field?.table===d.sourceField.table&&f.field.column===d.sourceField.column);
    if(index<0||data.main.truncated||data.main.rows.length!==1||data.main.rows[0]?.[index]!==body.value)throw new HttpError(403,"参数值不在当前授权来源范围内");
    check();
    const token=parameters.issue({sourceId:source.id,sourcePage:d.sp.id,buttonId:d.button.id,targetId:d.target.id,targetPage:d.tp.id,filter:{id:"parameter_target",field:d.targetField,op:"eq",values:[body.value]},binding});
    if(!token)throw new HttpError(429,"跳转上下文容量已满");
    return {token,reportId:d.target.id,pageId:d.tp.id};
  });
  app.post("/api/query", async (req) => {
    const u = requireUser(req);
    const b = req.body as QueryRequest;
    const r = getReport(str(b?.reportId, 60));
    let model: ModelDoc;
    let visual;
    let base: FilterDef[];
    const mode = b.mode === "draft" ? "draft" : "published";
    const effective = accessStore.effective(u, r, mode);
    if (mode === "draft") {
      if (!effective.actions.some((a) => a === "design" || a === "publish"))
        throw new HttpError(403, "没有草稿预览权限");
      if (effective.pageIds && !effective.pageIds.includes(b.pageId))
        throw new HttpError(403, "不能查询无权限页面");
      if (effective.visualIds && !effective.visualIds.includes(b.visualId))
        throw new HttpError(403, "不能查询无权限组件");
      model = u.role === "editor" ? (b.model ?? r.model) : r.model;
      if (b.model && u.role === "editor") validateModelMeasures(model);
      visual =
        (effective.actions.includes("design") ? b.visual : undefined) ??
        r.doc.pages
          .find((p) => p.id === b.pageId)
          ?.visuals.find((v) => v.id === b.visualId);
      if (visual) visual = scopedVisual(visual, model, effective) ?? undefined;
      base = [
        ...sanitizeFilters(b.reportFilters),
        ...sanitizeFilters(b.pageFilters),
        ...(!effective.actions.includes("design")
          ? [
              ...r.doc.filters,
              ...(r.doc.pages.find((p) => p.id === b.pageId)?.filters ?? []),
            ]
          : []),
      ];
    } else {
      // 查看者只能按已发布版本里存好的视觉对象取数，自己只能附加筛选
      if (!r.published) throw new HttpError(404, "这个报表还没有发布");
      if (!canView(u, r)) throw new HttpError(403, "你没有查看这个报表的权限");
      const page = safePublished(u, r).doc.pages.find((p) => p.id === b.pageId);
      visual = page?.visuals.find((v) => v.id === b.visualId);
      model = r.published.model;
      base = [...(r.published.doc.filters ?? []), ...(page?.filters ?? [])];
    }
    if (!visual) throw new HttpError(404, "视觉对象不存在");
    if (b.childParent !== undefined && (
      visual.type !== "parentChildTable" ||
      (b.childParent !== null && !["string", "number", "boolean"].includes(typeof b.childParent)) ||
      (typeof b.childParent === "number" && !Number.isFinite(b.childParent))
    )) throw new HttpError(400, "父键格式不对或组件不支持展开");
    if(b.navigationContext!==undefined&&(b.exportRows===true||b.exportContext!==undefined||b.refreshContext!==undefined))throw new HttpError(403,"参数受理模式暂不支持导出或回源代次");
    if (b.exportContext !== undefined) {
      if (mode !== "published" || !effective.actions.includes("export")) throw new HttpError(403, "PDF 导出权限已失效");
      if (typeof b.exportContext !== "string" || b.exportContext !== exportFingerprint(req,u,r,effective))
        throw new HttpError(409, "PDF 发布版本或权限已变化，请重新导出", "query_context_changed");
    }
    let navigation:ParameterLease|undefined;
    if(b.navigationContext!==undefined){if(mode!=="published")throw new HttpError(400,"跨看板参数仅供发布阅读");navigation=verifyParameter(req,b.navigationContext,r.id,b.pageId);}
    const verifyBase = queryResponseGuard(req,u,r,mode,effective);
    const verifyRefresh = () => {
      verifyBase();
      if(b.navigationContext!==undefined)verifyParameter(req,b.navigationContext,r.id,b.pageId);
      if (b.refreshContext !== undefined && (mode !== "published" || !refreshGenerations.valid(b.refreshContext,refreshBinding(req,u,r,b.pageId,effective))))
        throw new HttpError(409,"回源刷新已过期或不属于当前页面/会话，请重新点击回源刷新","refresh_context_expired");
    };
    verifyRefresh();
    const exportRows = b.exportRows === true;
    if (exportRows && !effective.actions.includes("export"))
      throw new HttpError(403, "这个看板不允许导出");
    const drill =
      typeof b.drill === "number" &&
      Number.isInteger(b.drill) &&
      b.drill >= 0 &&
      b.drill < 16
        ? b.drill
        : undefined;
    const extra = sanitizeFilters(b.extra);
    // sanitizeFilters validates one input -> one output, in order. Match actual objects,
    // not IDs/fields/values shared with ordinary, stored or mandatory filters.
    const range = mode === "published" && visual.type === "card" && !exportRows
      ? validNavigationFilterRange(b.navigationFilterRange, extra.length) : undefined;
    if ([...base, ...extra].some((f) => deniedField(effective, f.field)))
      throw new HttpError(403, "不能使用无权限字段筛选");
    return executeReportQuery(req, u, r,
      mode === "draft" ? r.datasourceId : publishedDatasource(r),
      navigation ? {...effective,filters:[...effective.filters,navigation.filter]} : effective, model, visual, [...base, ...extra],
      verifyRefresh,
      typeof b.search === "string" ? b.search.slice(0, 200) : undefined,
      { drill, exportRows, childParent: b.childParent },
      b.refreshContext,
      range ? new Set(extra.slice(range.start, range.start + range.count)) : undefined,
    );
  });
}
