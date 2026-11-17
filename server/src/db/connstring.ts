// 把数据源配置变成可以直接连库的参数。
// 两种来源：界面上逐项填的字段（密码加密存放），或服务器环境变量里的整条连接串。
import { execFileSync } from 'node:child_process';
import type { DbKind } from '../../../shared/types.ts';
import { decryptSecret } from '../crypto.ts';
import type { StoredDataSource } from '../store.ts';
import { DIALECTS } from './dialect.ts';

export interface ConnConfig {
  kind: DbKind;
  host: string;
  port: number;
  /** SQL Server 命名实例 */
  instance?: string;
  database: string;
  user: string;
  password: string;
  ssl: boolean;
  /** pg 的 SSL Mode=Prefer：先试加密，不行再退回明文 */
  sslPrefer?: boolean;
  trustServerCertificate: boolean;
}

const envCache = new Map<string, { value: string | undefined; at: number }>();

/** 读环境变量。Windows 上进程可能早于变量设置而启动，所以读不到时再去查一次用户级/系统级变量。 */
export function readEnvVar(name: string): string | undefined {
  if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) throw new Error('环境变量名只能包含字母、数字和下划线');
  const direct = process.env[name];
  if (direct) return direct;
  if (process.platform !== 'win32') return undefined;
  const hit = envCache.get(name);
  if (hit && Date.now() - hit.at < 60_000) return hit.value;
  let value: string | undefined;
  try {
    const script =
      `[Console]::OutputEncoding=[Text.Encoding]::UTF8; ` +
      `$v=[Environment]::GetEnvironmentVariable('${name}','User'); ` +
      `if(-not $v){$v=[Environment]::GetEnvironmentVariable('${name}','Machine')}; [Console]::Out.Write($v)`;
    const out = execFileSync('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', script], {
      encoding: 'utf8',
      timeout: 15_000,
      windowsHide: true,
    });
    value = out.trim() || undefined;
  } catch {
    value = undefined;
  }
  envCache.set(name, { value, at: Date.now() });
  return value;
}

const truthy = (v: string | undefined) => !!v && /^(true|yes|1|on|require|required|mandatory|strict|verify-?ca|verify-?full)$/i.test(v.trim());

/** 解析连接串：支持 URL 写法和 .NET 那种 `Key=Value;` 写法（Npgsql / SqlClient / MySqlConnector） */
export function parseConnString(kind: DbKind, raw: string): ConnConfig {
  const text = raw.trim();
  const dialect = DIALECTS[kind];
  const cfg: ConnConfig = {
    kind,
    host: 'localhost',
    port: dialect.defaultPort,
    database: '',
    user: '',
    password: '',
    ssl: false,
    trustServerCertificate: false,
  };

  if (kind === 'sqlite') {
    cfg.database = text;
    return cfg;
  }

  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(text)) {
    const url = new URL(text);
    cfg.host = decodeURIComponent(url.hostname);
    if (url.port) cfg.port = Number(url.port);
    cfg.database = decodeURIComponent(url.pathname.replace(/^\//, ''));
    cfg.user = decodeURIComponent(url.username);
    cfg.password = decodeURIComponent(url.password);
    const mode = url.searchParams.get('sslmode') ?? url.searchParams.get('ssl') ?? url.searchParams.get('encrypt') ?? undefined;
    cfg.ssl = truthy(mode);
    cfg.sslPrefer = /^prefer$/i.test(mode ?? '');
    cfg.trustServerCertificate = truthy(url.searchParams.get('trustServerCertificate') ?? undefined) || /^require$/i.test(mode ?? '');
    return cfg;
  }

  const kv = new Map<string, string>();
  for (const part of text.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const key = part.slice(0, i).trim().toLowerCase().replace(/[\s_]/g, '');
    let val = part.slice(i + 1).trim();
    if ((val.startsWith('"') && val.endsWith('"')) || (val.startsWith("'") && val.endsWith("'"))) val = val.slice(1, -1);
    kv.set(key, val);
  }
  const pick = (...keys: string[]) => {
    for (const k of keys) {
      const v = kv.get(k);
      if (v !== undefined) return v;
    }
    return undefined;
  };

  let host = pick('host', 'server', 'datasource', 'address', 'addr', 'networkaddress');
  if (host) {
    host = host.replace(/^tcp:/i, '');
    // SQL Server：host,port 或 host\instance
    const comma = host.lastIndexOf(',');
    if (comma > 0) {
      cfg.port = Number(host.slice(comma + 1));
      host = host.slice(0, comma);
    }
    const slash = host.indexOf('\\');
    if (slash > 0) {
      cfg.instance = host.slice(slash + 1);
      host = host.slice(0, slash);
    }
    cfg.host = host === '.' || host === '(local)' ? 'localhost' : host;
  }
  const port = pick('port');
  if (port) cfg.port = Number(port);
  cfg.database = pick('database', 'initialcatalog', 'db') ?? '';
  cfg.user = pick('username', 'userid', 'uid', 'user') ?? '';
  cfg.password = pick('password', 'pwd') ?? '';
  const sslMode = pick('sslmode', 'ssl', 'encrypt', 'usessl');
  cfg.ssl = truthy(sslMode);
  cfg.sslPrefer = /^(prefer|preferred)$/i.test(sslMode ?? '');
  cfg.trustServerCertificate = truthy(pick('trustservercertificate')) || /^(require|required)$/i.test(sslMode ?? '');
  return cfg;
}

export function resolveConn(ds: StoredDataSource): ConnConfig {
  if (ds.mode === 'env') {
    if (!ds.envVar) throw new Error('没有填写环境变量名');
    const raw = readEnvVar(ds.envVar);
    if (!raw) throw new Error(`服务器上没有找到环境变量 ${ds.envVar}`);
    return parseConnString(ds.kind, raw);
  }
  return {
    kind: ds.kind,
    host: ds.host || 'localhost',
    port: ds.port || DIALECTS[ds.kind].defaultPort,
    database: ds.database ?? '',
    user: ds.user ?? '',
    password: ds.secretEnc ? decryptSecret(ds.secretEnc) : '',
    ssl: !!ds.ssl,
    trustServerCertificate: !!ds.trustServerCertificate,
  };
}
