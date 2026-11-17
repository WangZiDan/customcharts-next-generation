/** External SQLite files are administrator-mounted, never uploaded or opened by arbitrary path. */
import { lstatSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep, basename } from 'node:path';
import { Worker } from 'node:worker_threads';
import { config } from '../config.ts';
import type { Driver, QueryResult, TableName } from './drivers.ts';
import type { ConnConfig } from './connstring.ts';
import type { DbColumnInfo, DbForeignKey, DbTableInfo } from '../../../shared/types.ts';

let active = 0;
const MAX_ACTIVE = 4;
const MAX_PENDING = 64;
type QueuedOperation = { start: () => void; cancel: () => void };
// Shared across driver instances: dashboards open multiple short-lived drivers.
const pending: QueuedOperation[] = [];
function drainQueue() {
  while (active < MAX_ACTIVE && pending.length) pending.shift()!.start();
}
const MAX_FILE_BYTES = 2 * 1024 * 1024 * 1024;
const within = (root: string, path: string) => { const rel = relative(root, path); return rel === '' || (!rel.startsWith(`..${sep}`) && rel !== '..' && !isAbsolute(rel)); };

function resolveExternalSqlitePath(name: string): string {
  const configured = process.env.CC_EXTERNAL_SQLITE_DIR;
  if (!configured) throw new Error('外部 SQLite 未启用：请配置 CC_EXTERNAL_SQLITE_DIR');
  if (!name || name.length > 240 || isAbsolute(name) || /^[A-Za-z]:/.test(name) || /[\\\0:?]/.test(name) || name.split('/').some(p => !p || p === '.' || p === '..'))
    throw new Error('SQLite 文件必须是专用目录中的相对文件名');
  if (!/\.(db|sqlite|sqlite3)$/i.test(name) || /^(app|access|textile)\.db$/i.test(basename(name))) throw new Error('不允许访问平台内部文件或非 SQLite 文件');
  const root = realpathSync(configured);
  const internal = realpathSync(config.dataDir);
  if (within(root, internal) || within(internal, root)) throw new Error('外部 SQLite 目录必须与平台数据目录分离');
  let path = root;
  for (const part of name.split('/')) {
    path = resolve(path, part);
    if (lstatSync(path).isSymbolicLink()) throw new Error('外部 SQLite 不允许符号链接');
  }
  const canonical = realpathSync(path);
  if (!within(root, canonical) || within(internal, canonical)) throw new Error('SQLite 文件超出允许目录');
  const stat = statSync(canonical);
  if (!stat.isFile() || stat.size > MAX_FILE_BYTES || stat.nlink !== 1) throw new Error('SQLite 文件必须是无硬链接且不超过 2 GiB 的普通文件');
  return canonical;
}

export function externalSqlitePath(name: string): string {
  try { return resolveExternalSqlitePath(name); }
  catch (error) {
    if (error && typeof error === 'object' && 'code' in error) throw new Error('SQLite 文件或专用目录不可用，请联系管理员');
    throw error;
  }
}

type Operation = 'query' | 'tables' | 'columns' | 'foreignKeys' | 'version';
export async function openExternalSqlite(cfg: ConnConfig): Promise<Driver> {
  externalSqlitePath(cfg.database);
  let closed = false;
  const operations = new Set<{ cancel: () => void; exited: Promise<void> }>();
  const invoke = <T>(operation: Operation, args: unknown = {}): Promise<T> => {
    if (closed) return Promise.reject(new Error('SQLite 数据源已关闭'));
    if (active >= MAX_ACTIVE && pending.length >= MAX_PENDING)
      return Promise.reject(new Error('SQLite 等待队列已满，请稍后重试'));
    const timeoutMs = Math.max(50, Math.min(config.queryTimeoutMs, 60_000));
    return new Promise<T>((resolveResult, reject) => {
      let done = false;
      let released = false;
      let started = false;
      let worker: Worker | undefined;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let resolveExit!: () => void;
      const exited = new Promise<void>(resolve => { resolveExit = resolve; });
      const release = () => {
        if (released) return;
        released = true;
        if (started) active--;
        operations.delete(owned);
        resolveExit();
        drainQueue();
      };
      const finish = (error?: Error, value?: T) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        if (error) reject(error);
        if (worker) {
          // Never free a worker budget on timeout alone. Native SQLite may still be running.
          // The exit event is the sole release point for a successfully created worker.
          void worker.terminate().catch(() => { /* exit remains authoritative */ });
          if (!error) void exited.then(() => resolveResult(value as T));
        } else {
          const index = pending.indexOf(queued);
          if (index !== -1) pending.splice(index, 1);
          release();
          if (!error) resolveResult(value as T);
        }
      };
      const queued: QueuedOperation = {
        cancel: () => finish(new Error('SQLite 查询已取消：数据源已关闭')),
        start: () => {
          if (done) return;
          if (closed) { queued.cancel(); return; }
          clearTimeout(timer);
          started = true;
          active++;
          try {
            // Validate again after waiting; no stale path is retained by the queue.
            const path = externalSqlitePath(cfg.database);
            worker = new Worker(new URL('./sqlite-worker.ts', import.meta.url), {
              workerData: { path, operation, args },
              resourceLimits: { maxOldGenerationSizeMb: 128 },
            });
            timer = setTimeout(() => finish(new Error('SQLite 查询 timeout：已取消')), timeoutMs);
            worker.once('message', result => result.error ? finish(new Error(result.error)) : finish(undefined, result.value));
            worker.once('error', () => finish(new Error('SQLite 工作进程执行失败')));
            worker.once('exit', () => {
              finish(new Error('SQLite 查询已取消'));
              release();
            });
          } catch (error) {
            finish(error instanceof Error ? error : new Error('SQLite 工作进程启动失败'));
          }
        },
      };
      const owned = { cancel: queued.cancel, exited };
      operations.add(owned);
      timer = setTimeout(() => finish(new Error('SQLite 等待队列 timeout：已取消')), timeoutMs);
      pending.push(queued);
      drainQueue();
    });
  };
  const driver: Driver = {
    kind: 'sqlite',
    query(sql, params = []) { return invoke<QueryResult>('query', { sql, params }); },
    listTables() { return invoke<DbTableInfo[]>('tables'); },
    listColumns(tables: TableName[]) { return invoke<Record<string, DbColumnInfo[]>>('columns', { tables }); },
    listForeignKeys() { return invoke<DbForeignKey[]>('foreignKeys'); },
    serverVersion() { return invoke<string>('version'); },
    async close() {
      closed = true;
      const owned = [...operations];
      for (const operation of owned) operation.cancel();
      await Promise.all(owned.map(operation => operation.exited));
    },
  };
  await driver.serverVersion();
  return driver;
}
