// 三种数据库的连接、取数和读表结构。对外统一成 Driver。
import pg from "pg";
import { openExternalSqlite } from "./sqlite-external.ts";
import { mysqlReadonlyQuery } from "./mysql-readonly.ts";
import mssqlLib from "mssql";
import mysqlLib from "mysql2/promise";
import type {
  Cell,
  DataType,
  DbColumnInfo,
  DbForeignKey,
  DbKind,
  DbTableInfo,
} from "../../../shared/types.ts";
import { config } from "../config.ts";
import { sha256 } from "../crypto.ts";
import type { StoredDataSource } from "../store.ts";
import { resolveConn, type ConnConfig } from "./connstring.ts";

export interface TableName {
  schema: string;
  name: string;
}

export interface QueryResult {
  columns: string[];
  rows: Cell[][];
}

export interface Driver {
  cacheKey?: string;
  kind: DbKind;
  query(sql: string, params?: unknown[]): Promise<QueryResult>;
  listTables(): Promise<DbTableInfo[]>;
  /** 键是 `schema.name` */
  listColumns(tables: TableName[]): Promise<Record<string, DbColumnInfo[]>>;
  listForeignKeys(): Promise<DbForeignKey[]>;
  serverVersion(): Promise<string>;
  close(): Promise<void>;
}

export const tableKey = (t: TableName) => `${t.schema}.${t.name}`;

/** 避免大库一次枚举所有表时超过数据库参数限制。 */
export async function listColumnsBatched(
  driver: Pick<Driver, "listColumns">,
  tables: TableName[],
): Promise<Record<string, DbColumnInfo[]>> {
  const columns: Record<string, DbColumnInfo[]> = {};
  for (let i = 0; i < tables.length; i += 250)
    Object.assign(columns, await driver.listColumns(tables.slice(i, i + 250)));
  return columns;
}

const pad = (n: number, len = 2) => String(n).padStart(len, "0");

/** 把驱动返回的各种值统一成 JSON 里能放的简单值 */
function toCell(v: unknown): Cell {
  if (v === null || v === undefined) return null;
  if (typeof v === "string" || typeof v === "boolean") return v;
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "bigint") {
    const n = Number(v);
    return Number.isSafeInteger(n) ? n : v.toString();
  }
  if (v instanceof Date) {
    if (Number.isNaN(v.getTime())) return null;
    const d = `${v.getUTCFullYear()}-${pad(v.getUTCMonth() + 1)}-${pad(v.getUTCDate())}`;
    const hasTime =
      v.getUTCHours() ||
      v.getUTCMinutes() ||
      v.getUTCSeconds() ||
      v.getUTCMilliseconds();
    if (!hasTime) return d;
    const t = `${pad(v.getUTCHours())}:${pad(v.getUTCMinutes())}:${pad(v.getUTCSeconds())}`;
    return v.getUTCMilliseconds()
      ? `${d} ${t}.${pad(v.getUTCMilliseconds(), 3)}`
      : `${d} ${t}`;
  }
  if (Buffer.isBuffer(v))
    return v.length <= 16
      ? `0x${v.toString("hex")}`
      : `0x${v.subarray(0, 16).toString("hex")}…`;
  try {
    return JSON.stringify(v);
  } catch {
    return String(v);
  }
}

const safeInt = (text: string): number | string => {
  const n = Number(text);
  return Number.isSafeInteger(n) ? n : text;
};

const pairsWhere = (
  tables: TableName[],
  schemaCol: string,
  nameCol: string,
  ph: (i: number) => string,
) => {
  const params: string[] = [];
  const parts = tables.map((t) => {
    params.push(t.schema, t.name);
    return `(${schemaCol} = ${ph(params.length - 1)} AND ${nameCol} = ${ph(params.length)})`;
  });
  return { where: parts.length ? parts.join(" OR ") : "1 = 0", params };
};

/** listTables 的一行：schema、表名、表或视图、估计行数、注释 */
const tableRow = (r: Cell[]): DbTableInfo => ({
  schema: String(r[0]),
  name: String(r[1]),
  kind: r[2] as "table" | "view",
  estRows: r[3] === null || r[3] === undefined ? null : Number(r[3]),
  comment: typeof r[4] === "string" && r[4].trim() ? r[4].trim() : undefined,
});

const group = (
  rows: Cell[][],
  make: (r: Cell[]) => DbColumnInfo,
): Record<string, DbColumnInfo[]> => {
  const out: Record<string, DbColumnInfo[]> = {};
  for (const r of rows) (out[`${r[0]}.${r[1]}`] ??= []).push(make(r));
  return out;
};

// ---------------------------------------------------------------- PostgreSQL
function pgDataType(category: string, typname: string): DataType {
  if (category === "N")
    return typname.startsWith("reg") || typname === "oid" ? "other" : "number";
  if (category === "B") return "boolean";
  if (category === "D")
    return typname === "date"
      ? "date"
      : typname.startsWith("timestamp")
        ? "datetime"
        : "other";
  if (category === "S" || category === "E") return "string";
  if (
    typname === "uuid" ||
    typname === "inet" ||
    typname === "cidr" ||
    typname === "macaddr"
  )
    return "string";
  return "other";
}

async function openPostgres(cfg: ConnConfig): Promise<Driver> {
  // 日期时间保持数据库给出的文本，避免被转成本机时区；bigint / numeric 转成数字
  const raw = (v: string) => v;
  const types = {
    getTypeParser(oid: number, format?: any) {
      if (
        oid === 1082 ||
        oid === 1114 ||
        oid === 1184 ||
        oid === 1083 ||
        oid === 1266
      )
        return raw;
      if (oid === 20) return safeInt;
      if (oid === 1700) return (v: string) => Number(v);
      return (pg.types.getTypeParser as any)(oid, format);
    },
  };
  const make = (ssl: pg.PoolConfig["ssl"]) => {
    const pool = new pg.Pool({
      host: cfg.host,
      port: cfg.port,
      database: cfg.database || undefined,
      user: cfg.user,
      password: cfg.password,
      ssl,
      max: 6,
      idleTimeoutMillis: 30_000,
      connectionTimeoutMillis: 15_000,
      application_name: "customcharts",
      types: types as any,
    });
    pool.on("error", () => {});
    return pool;
  };
  // 只查不写：每条连接第一次使用前先设成只读，并加语句超时
  const prepared = new WeakSet<object>();
  const run = async (p: pg.Pool, text: string, values: unknown[] = []) => {
    const client = await p.connect();
    try {
      if (!prepared.has(client)) {
        await client.query(
          `SET default_transaction_read_only = on; SET statement_timeout = ${config.queryTimeoutMs}`,
        );
        prepared.add(client);
      }
      return await client.query({
        text,
        values: values as any[],
        rowMode: "array",
      });
    } finally {
      client.release();
    }
  };

  let pool: pg.Pool;
  if (cfg.sslPrefer) {
    pool = make({ rejectUnauthorized: false });
    try {
      await run(pool, "SELECT 1");
    } catch (e: any) {
      await pool.end().catch(() => {});
      if (!/SSL/i.test(String(e?.message))) throw e;
      pool = make(false);
      await run(pool, "SELECT 1");
    }
  } else {
    pool = make(
      cfg.ssl ? { rejectUnauthorized: !cfg.trustServerCertificate } : false,
    );
    await run(pool, "SELECT 1");
  }

  const query = async (
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult> => {
    const res = await run(pool, sql, params);
    return {
      columns: res.fields.map((f) => f.name),
      rows: (res.rows as unknown[][]).map((r) => r.map(toCell)),
    };
  };
  const ph = (i: number) => `$${i}`;

  return {
    kind: "postgres",
    query,
    async listTables() {
      const { rows } = await query(`
        SELECT n.nspname, c.relname,
               CASE WHEN c.relkind IN ('v','m') THEN 'view' ELSE 'table' END,
               CASE WHEN c.relkind IN ('r','m') AND c.reltuples >= 0 THEN c.reltuples::bigint ELSE NULL END,
               obj_description(c.oid, 'pg_class')
        FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
        WHERE c.relkind IN ('r','p','v','m','f')
          AND n.nspname NOT IN ('pg_catalog','information_schema') AND left(n.nspname, 3) <> 'pg_'
          AND NOT c.relispartition
          AND has_schema_privilege(n.oid, 'USAGE') AND has_table_privilege(c.oid, 'SELECT')
        ORDER BY 1, 2`);
      return rows.map(tableRow);
    },
    async listColumns(tables) {
      const { where, params } = pairsWhere(
        tables,
        "n.nspname",
        "c.relname",
        ph,
      );
      const { rows } = await query(
        `SELECT n.nspname, c.relname, a.attname, format_type(a.atttypid, a.atttypmod), t.typcategory, t.typname,
                a.attnotnull, col_description(c.oid, a.attnum)
         FROM pg_attribute a
         JOIN pg_class c ON c.oid = a.attrelid
         JOIN pg_namespace n ON n.oid = c.relnamespace
         JOIN pg_type t ON t.oid = a.atttypid
         WHERE a.attnum > 0 AND NOT a.attisdropped AND (${where})
         ORDER BY n.nspname, c.relname, a.attnum`,
        params,
      );
      return group(rows, (r) => ({
        name: String(r[2]),
        dbType: String(r[3]),
        dataType: pgDataType(String(r[4]), String(r[5])),
        nullable: !r[6],
        comment: r[7] ? String(r[7]) : undefined,
      }));
    },
    async listForeignKeys() {
      const { rows } = await query(`
        SELECT ns.nspname, cl.relname, att.attname, fns.nspname, fcl.relname, fatt.attname
        FROM pg_constraint con
        JOIN pg_class cl ON cl.oid = con.conrelid JOIN pg_namespace ns ON ns.oid = cl.relnamespace
        JOIN pg_class fcl ON fcl.oid = con.confrelid JOIN pg_namespace fns ON fns.oid = fcl.relnamespace
        JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = con.conkey[1]
        JOIN pg_attribute fatt ON fatt.attrelid = con.confrelid AND fatt.attnum = con.confkey[1]
        WHERE con.contype = 'f' AND array_length(con.conkey, 1) = 1`);
      return rows.map(fkRow);
    },
    async serverVersion() {
      const { rows } = await query("SHOW server_version");
      return `PostgreSQL ${rows[0]?.[0] ?? ""}`;
    },
    async close() {
      await pool.end().catch(() => {});
    },
  };
}

const fkRow = (r: Cell[]): DbForeignKey => ({
  schema: String(r[0]),
  table: String(r[1]),
  column: String(r[2]),
  refSchema: String(r[3]),
  refTable: String(r[4]),
  refColumn: String(r[5]),
});

// ---------------------------------------------------------------- SQL Server
function mssqlDataType(t: string): DataType {
  switch (t) {
    case "int":
    case "bigint":
    case "smallint":
    case "tinyint":
    case "decimal":
    case "numeric":
    case "money":
    case "smallmoney":
    case "float":
    case "real":
      return "number";
    case "bit":
      return "boolean";
    case "date":
      return "date";
    case "datetime":
    case "datetime2":
    case "smalldatetime":
    case "datetimeoffset":
      return "datetime";
    case "char":
    case "varchar":
    case "nchar":
    case "nvarchar":
    case "uniqueidentifier":
      return "string";
    default:
      return "other";
  }
}

function mssqlTypeText(
  t: string,
  maxLength: number,
  precision: number,
  scale: number,
): string {
  if (t === "decimal" || t === "numeric") return `${t}(${precision},${scale})`;
  if (t === "nvarchar" || t === "nchar")
    return `${t}(${maxLength < 0 ? "max" : maxLength / 2})`;
  if (t === "varchar" || t === "char" || t === "varbinary")
    return `${t}(${maxLength < 0 ? "max" : maxLength})`;
  return t;
}

async function openMssql(cfg: ConnConfig): Promise<Driver> {
  const pool = new mssqlLib.ConnectionPool({
    server: cfg.host,
    port: cfg.instance ? undefined : cfg.port,
    database: cfg.database || undefined,
    user: cfg.user,
    password: cfg.password,
    options: {
      encrypt: cfg.ssl,
      trustServerCertificate: cfg.trustServerCertificate || !cfg.ssl,
      instanceName: cfg.instance,
      useUTC: true,
      appName: "customcharts",
    },
    pool: { max: 6, min: 0, idleTimeoutMillis: 30_000 },
    requestTimeout: config.queryTimeoutMs,
    connectionTimeout: 15_000,
  } as mssqlLib.config);
  pool.on("error", () => {});
  await pool.connect();

  const query = async (
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult> => {
    const req = pool.request();
    req.arrayRowMode = true;
    params.forEach((v, i) => {
      const name = `p${i + 1}`;
      if (v === null || v === undefined)
        req.input(name, mssqlLib.NVarChar, null);
      else if (typeof v === "number") {
        if (!Number.isInteger(v)) req.input(name, mssqlLib.Float, v);
        else if (Math.abs(v) <= 2147483647) req.input(name, mssqlLib.Int, v);
        else req.input(name, mssqlLib.BigInt, v);
      } else if (typeof v === "boolean") req.input(name, mssqlLib.Bit, v);
      else req.input(name, mssqlLib.NVarChar, String(v));
    });
    const res: any = await req.query(sql);
    const meta: any[] = Array.isArray(res.columns?.[0])
      ? res.columns[0]
      : (res.recordset?.columns ?? []);
    return {
      columns: meta.map((c) => String(c.name)),
      rows: ((res.recordset ?? []) as unknown[][]).map((r) => r.map(toCell)),
    };
  };
  const ph = (i: number) => `@p${i}`;

  return {
    kind: "mssql",
    query,
    async listTables() {
      const { rows } = await query(`
        SELECT s.name, o.name, CASE WHEN o.type = 'V' THEN 'view' ELSE 'table' END,
               (SELECT SUM(p.rows) FROM sys.partitions p WHERE p.object_id = o.object_id AND p.index_id IN (0, 1)),
               (SELECT CAST(ep.value AS nvarchar(4000)) FROM sys.extended_properties ep
                 WHERE ep.class = 1 AND ep.major_id = o.object_id AND ep.minor_id = 0 AND ep.name = 'MS_Description')
        FROM sys.objects o JOIN sys.schemas s ON s.schema_id = o.schema_id
        WHERE o.type IN ('U', 'V') AND o.is_ms_shipped = 0
        ORDER BY 1, 2`);
      return rows.map(tableRow);
    },
    async listColumns(tables) {
      const { where, params } = pairsWhere(tables, "s.name", "o.name", ph);
      const { rows } = await query(
        `SELECT s.name, o.name, c.name, TYPE_NAME(c.system_type_id), c.max_length, c.precision, c.scale, c.is_nullable,
                CAST(ep.value AS nvarchar(4000))
         FROM sys.columns c
         JOIN sys.objects o ON o.object_id = c.object_id
         JOIN sys.schemas s ON s.schema_id = o.schema_id
         LEFT JOIN sys.extended_properties ep
           ON ep.class = 1 AND ep.major_id = c.object_id AND ep.minor_id = c.column_id AND ep.name = 'MS_Description'
         WHERE ${where}
         ORDER BY s.name, o.name, c.column_id`,
        params,
      );
      return group(rows, (r) => {
        const t = String(r[3]);
        return {
          name: String(r[2]),
          dbType: mssqlTypeText(t, Number(r[4]), Number(r[5]), Number(r[6])),
          dataType: mssqlDataType(t),
          nullable: !!r[7],
          comment: r[8] ? String(r[8]) : undefined,
        };
      });
    },
    async listForeignKeys() {
      const { rows } = await query(`
        SELECT ps.name, pt.name, pc.name, rs.name, rt.name, rc.name
        FROM sys.foreign_key_columns fkc
        JOIN sys.tables pt ON pt.object_id = fkc.parent_object_id JOIN sys.schemas ps ON ps.schema_id = pt.schema_id
        JOIN sys.columns pc ON pc.object_id = fkc.parent_object_id AND pc.column_id = fkc.parent_column_id
        JOIN sys.tables rt ON rt.object_id = fkc.referenced_object_id JOIN sys.schemas rs ON rs.schema_id = rt.schema_id
        JOIN sys.columns rc ON rc.object_id = fkc.referenced_object_id AND rc.column_id = fkc.referenced_column_id
        WHERE (SELECT COUNT(*) FROM sys.foreign_key_columns x WHERE x.constraint_object_id = fkc.constraint_object_id) = 1`);
      return rows.map(fkRow);
    },
    async serverVersion() {
      const { rows } = await query(
        `SELECT CAST(SERVERPROPERTY('ProductVersion') AS nvarchar(50))`,
      );
      return `SQL Server ${rows[0]?.[0] ?? ""}`;
    },
    async close() {
      await pool.close().catch(() => {});
    },
  };
}

// ---------------------------------------------------------------- MySQL
function mysqlDataType(dataType: string, columnType: string): DataType {
  switch (dataType) {
    case "tinyint":
      return columnType.startsWith("tinyint(1)") ? "boolean" : "number";
    case "smallint":
    case "mediumint":
    case "int":
    case "bigint":
    case "decimal":
    case "float":
    case "double":
    case "year":
      return "number";
    case "date":
      return "date";
    case "datetime":
    case "timestamp":
      return "datetime";
    case "char":
    case "varchar":
    case "tinytext":
    case "text":
    case "mediumtext":
    case "longtext":
    case "enum":
    case "set":
      return "string";
    default:
      return "other";
  }
}

const MYSQL_SYSTEM = `('information_schema','mysql','performance_schema','sys')`;

async function openMysql(cfg: ConnConfig): Promise<Driver> {
  const pool = mysqlLib.createPool({
    host: cfg.host,
    port: cfg.port,
    database: cfg.database || undefined,
    user: cfg.user,
    password: cfg.password,
    ssl: cfg.ssl
      ? { rejectUnauthorized: !cfg.trustServerCertificate }
      : undefined,
    connectionLimit: 6,
    queueLimit: 30,
    connectTimeout: 15_000,
    charset: "utf8mb4",
    decimalNumbers: true,
    dateStrings: true,
    supportBigNumbers: true,
    bigNumberStrings: false,
  });
  // Every borrow is initialized before use; failed settings never permit the business query.
  const query = async (
    sql: string,
    params: unknown[] = [],
  ): Promise<QueryResult> => {
    const conn = await pool.getConnection();
    try {
      const [rows, fields] = await mysqlReadonlyQuery(conn, sql, params, config.queryTimeoutMs);
      return {
        columns: ((fields ?? []) as any[]).map((f) => String(f.name)),
        rows: (rows as unknown[][]).map((r) => r.map(toCell)),
      };
    } catch (error) {
      // Includes initialization/timeout failures. Do not return an uncertain session to the pool.
      conn.destroy();
      throw error;
    } finally { conn.release(); }
  };
  try { await query("SELECT 1"); }
  catch (error) { await pool.end().catch(() => {}); throw error; }
  const ph = () => "?";
  const scope = cfg.database ? " AND TABLE_SCHEMA = ?" : "";
  const scopeParams = cfg.database ? [cfg.database] : [];

  return {
    kind: "mysql",
    query,
    async listTables() {
      const { rows } = await query(
        `SELECT TABLE_SCHEMA, TABLE_NAME, CASE WHEN TABLE_TYPE = 'VIEW' THEN 'view' ELSE 'table' END, TABLE_ROWS,
                CASE WHEN TABLE_TYPE = 'VIEW' THEN NULL ELSE TABLE_COMMENT END
         FROM information_schema.TABLES
         WHERE TABLE_SCHEMA NOT IN ${MYSQL_SYSTEM}${scope}
         ORDER BY 1, 2`,
        scopeParams,
      );
      return rows.map(tableRow);
    },
    async listColumns(tables) {
      const { where, params } = pairsWhere(
        tables,
        "TABLE_SCHEMA",
        "TABLE_NAME",
        ph,
      );
      const { rows } = await query(
        `SELECT TABLE_SCHEMA, TABLE_NAME, COLUMN_NAME, DATA_TYPE, COLUMN_TYPE, IS_NULLABLE, COLUMN_COMMENT
         FROM information_schema.COLUMNS
         WHERE ${where}
         ORDER BY TABLE_SCHEMA, TABLE_NAME, ORDINAL_POSITION`,
        params,
      );
      return group(rows, (r) => ({
        name: String(r[2]),
        dbType: String(r[4]),
        dataType: mysqlDataType(
          String(r[3]).toLowerCase(),
          String(r[4]).toLowerCase(),
        ),
        nullable: String(r[5]).toUpperCase() === "YES",
        comment: r[6] ? String(r[6]) : undefined,
      }));
    },
    async listForeignKeys() {
      const { rows } = await query(
        `SELECT k.TABLE_SCHEMA, k.TABLE_NAME, k.COLUMN_NAME, k.REFERENCED_TABLE_SCHEMA, k.REFERENCED_TABLE_NAME, k.REFERENCED_COLUMN_NAME
         FROM information_schema.KEY_COLUMN_USAGE k
         WHERE k.REFERENCED_TABLE_NAME IS NOT NULL
           AND k.TABLE_SCHEMA NOT IN ${MYSQL_SYSTEM}${scope.replace("TABLE_SCHEMA", "k.TABLE_SCHEMA")}
           AND (SELECT COUNT(*) FROM information_schema.KEY_COLUMN_USAGE x
                WHERE x.CONSTRAINT_SCHEMA = k.CONSTRAINT_SCHEMA AND x.CONSTRAINT_NAME = k.CONSTRAINT_NAME
                  AND x.TABLE_NAME = k.TABLE_NAME) = 1`,
        scopeParams,
      );
      return rows.map(fkRow);
    },
    async serverVersion() {
      const { rows } = await query("SELECT VERSION()");
      return `MySQL ${rows[0]?.[0] ?? ""}`;
    },
    async close() {
      await pool.end().catch(() => {});
    },
  };
}

// ---------------------------------------------------------------- 连接池
export function openDriver(cfg: ConnConfig): Promise<Driver> {
  if (cfg.kind === "postgres") return openPostgres(cfg);
  if (cfg.kind === "mssql") return openMssql(cfg);
  if (cfg.kind === "mysql") return openMysql(cfg);
  if (cfg.kind === "sqlite") return openExternalSqlite(cfg);
  throw new Error("不支持的数据源类型");
}

const pools = new Map<string, { sig: string; driver: Promise<Driver> }>();

/** 每个数据源一个连接池；配置变了就换新的 */
export function driverFor(ds: StoredDataSource): Promise<Driver> {
  const cfg = resolveConn(ds);
  const sig = sha256(JSON.stringify(cfg));
  const hit = pools.get(ds.id);
  if (hit && hit.sig === sig) return hit.driver;
  if (hit) hit.driver.then((d) => d.close()).catch(() => {});
  const driver = openDriver(cfg).then((driver) => {
    driver.cacheKey = sig;
    return driver;
  });
  pools.set(ds.id, { sig, driver });
  driver.catch(() => {
    if (pools.get(ds.id)?.driver === driver) pools.delete(ds.id);
  });
  return driver;
}

export function dropDriver(id: string): void {
  const hit = pools.get(id);
  if (hit) hit.driver.then((d) => d.close()).catch(() => {});
  pools.delete(id);
}

export async function closeAllDrivers(): Promise<void> {
  const all = [...pools.values()];
  pools.clear();
  await Promise.all(
    all.map((p) => p.driver.then((d) => d.close()).catch(() => {})),
  );
}

/** 出错的大致原因，界面按它给出下一步怎么办 */
export function dbErrorCode(e: unknown): "timeout" | "connect" | "query" {
  const err = e as any;
  const code = err?.code ? String(err.code) : "";
  const msg = String(err?.originalError?.message ?? err?.message ?? e);
  if (
    err?.name === "ConnectionError" ||
    /connect(ion|ing)?[^\n]*(timeout|timed out)|timeout[^\n]*(connect|acquir)|Failed to connect|Connection terminated/i.test(
      msg,
    )
  )
    return "connect";
  if (
    code === "57014" ||
    code === "ETIMEOUT" ||
    code === "ER_QUERY_TIMEOUT" ||
    code === "ER_QUERY_INTERRUPTED" ||
    /statement timeout|timeout|timed out|maximum statement execution time/i.test(
      msg,
    )
  )
    return "timeout";
  if (
    [
      "ECONNREFUSED",
      "ENOTFOUND",
      "ETIMEDOUT",
      "ESOCKET",
      "ELOGIN",
      "ECONNRESET",
      "28P01",
      "3D000",
      "ER_ACCESS_DENIED_ERROR",
      "ER_BAD_DB_ERROR",
    ].includes(code) ||
    /ECONNREFUSED|ENOTFOUND|getaddrinfo|Login failed|password authentication failed|Access denied|Connection terminated/i.test(
      msg,
    )
  )
    return "connect";
  return "query";
}

/** 把驱动抛出的错误整理成给人看的一句话，不带连接串和密码 */
export function dbErrorMessage(e: unknown): string {
  const err = e as any;
  const code = err?.code ? String(err.code) : "";
  const msg = String(err?.originalError?.message ?? err?.message ?? e);
  if (code === "ECONNREFUSED" || /ECONNREFUSED/.test(msg))
    return "连不上数据库：对方拒绝连接，请检查主机和端口";
  if (code === "ENOTFOUND" || /ENOTFOUND|getaddrinfo/.test(msg))
    return "连不上数据库：找不到这个主机名";
  if (
    code === "ETIMEDOUT" ||
    code === "ETIMEOUT" ||
    /timeout|timed out/i.test(msg)
  )
    return "数据库响应超时";
  if (
    code === "28P01" ||
    code === "ELOGIN" ||
    code === "ER_ACCESS_DENIED_ERROR" ||
    /password authentication failed|Login failed|Access denied/i.test(msg)
  )
    return "登录数据库失败：用户名或密码不对";
  if (code === "3D000" || code === "ER_BAD_DB_ERROR") return "数据库不存在";
  if (/^(?:外部 SQLite 未启用|外部 SQLite 不允许符号链接|不允许访问平台内部文件|SQLite 文件|SQLite 查询|SQLite 数据源|SQLite 工作进程|外部 SQLite 目录必须)/.test(msg))
    return msg.slice(0, 400);
  if (/^环境变量 /.test(msg)) return "连接串环境变量不可用，请检查数据源设置";
  return "数据库操作失败，请核对连接、权限与表结构";
}
