import { parentPort, workerData } from 'node:worker_threads';
import { DatabaseSync, constants } from 'node:sqlite';
import type { Cell, DataType, DbForeignKey } from '../../../shared/types.ts';

const { path, operation, args } = workerData;
const MAX_ROWS = 100_001;
const MAX_BYTES = 16 * 1024 * 1024;
const cell = (v: unknown): Cell => typeof v === 'bigint' ? (Number.isSafeInteger(Number(v)) ? Number(v) : String(v)) : v instanceof Uint8Array ? `0x${Buffer.from(v.subarray(0, 16)).toString('hex')}${v.length > 16 ? '…' : ''}` : v as Cell;
const type = (t: string): DataType => /BOOL/i.test(t) ? 'boolean' : /DATETIME|TIMESTAMP/i.test(t) ? 'datetime' : /DATE/i.test(t) ? 'date' : /INT|REAL|FLOA|DOUB|NUM|DEC/i.test(t) ? 'number' : /CHAR|CLOB|TEXT/i.test(t) ? 'string' : 'other';
let db: DatabaseSync | undefined;
try {
  db = new DatabaseSync(path, { readOnly: true, allowExtension: false, timeout: 1000 });
  db.exec('PRAGMA query_only=ON; PRAGMA trusted_schema=OFF; PRAGMA temp_store=MEMORY; PRAGMA cache_size=-8192;');
  if (typeof db.setAuthorizer !== 'function') throw new Error('外部 SQLite 要求 Node.js 24.10 或更高版本');
  const read = (sql: string, params: (string | number | null)[] = []) => db!.prepare(sql).all(...params) as Record<string, any>[];
  const tables = () => read("SELECT name,type FROM main.sqlite_schema WHERE type IN ('table','view') AND name NOT LIKE 'sqlite_%' ORDER BY name");
  let value: unknown;
  if (operation === 'version') value = String(read('SELECT sqlite_version() AS version')[0]!.version);
  else if (operation === 'tables') value = tables().map(t => ({ schema: 'main', name: t.name, kind: t.type, estRows: null }));
  else if (operation === 'columns') {
    if (!Array.isArray(args.tables) || args.tables.length > 250) throw new Error('SQLite 元数据请求过大');
    const known = new Set(tables().map(t => t.name));
    value = Object.fromEntries(args.tables.map((t: {schema: string; name: string}) => {
      if (t.schema !== 'main' || !known.has(t.name)) throw new Error('SQLite 表不存在');
      return [`main.${t.name}`, read('SELECT name,type,"notnull",pk FROM pragma_table_xinfo(?) WHERE hidden != 1', [t.name]).map(c => ({name: c.name, dbType: c.type || '', dataType: type(c.type || ''), nullable: !c.notnull && !c.pk}))];
    }));
  } else if (operation === 'foreignKeys') {
    const keys: DbForeignKey[] = [];
    for (const t of tables()) {
      const entries = read('SELECT id,seq,"table","from","to" FROM pragma_foreign_key_list(?)', [t.name]);
      for (const e of entries) {
        // Preserve the current single-column model contract; do not misrepresent composite keys.
        if (entries.filter(x => x.id === e.id).length !== 1) continue;
        let target = e.to;
        if (!target) {
          const pk = read('SELECT name FROM pragma_table_info(?) WHERE pk>0 ORDER BY pk', [e.table]);
          if (pk.length !== 1) continue;
          target = pk[0]!.name;
        }
        keys.push({ schema: 'main', table: t.name, column: e.from, refSchema: 'main', refTable: e.table, refColumn: target });
      }
    }
    value = keys;
  } else if (operation === 'query') {
    if (typeof args.sql !== 'string' || args.sql.length > 100_000 || !Array.isArray(args.params) || args.params.length > 10_000) throw new Error('SQLite 查询超出预算');
    const allowedFunctions = new Set(['count','sum','avg','min','max','total','abs','round','coalesce','ifnull','nullif','strftime','date','time','datetime','julianday','unixepoch','like','lower','upper','trim','ltrim','rtrim','length','substr','substring','replace','typeof']);
    db.setAuthorizer((action, _a, b, schema) => {
      if (action === constants.SQLITE_SELECT || action === constants.SQLITE_RECURSIVE) return constants.SQLITE_OK;
      if (action === constants.SQLITE_READ && (schema === 'main' || schema === null)) return constants.SQLITE_OK;
      if (action === constants.SQLITE_FUNCTION && allowedFunctions.has((b ?? '').toLowerCase())) return constants.SQLITE_OK;
      return constants.SQLITE_DENY;
    });
    const params = args.params.map((p: unknown) => { if (typeof p === 'boolean') return Number(p); if (p === null || typeof p === 'string' || (typeof p === 'number' && Number.isFinite(p))) return p; throw new Error('SQLite 查询参数类型不支持'); });
    const statement = db.prepare(args.sql);
    statement.setReadBigInts(true);
    statement.setReturnArrays(true);
    const columns = statement.columns().map(c => c.name);
    if (!columns.length) throw new Error('仅允许返回数据的只读 SQLite 查询');
    const rows: Cell[][] = [];
    let bytes = 0;
    for (const raw of statement.iterate(...params)) {
      const row = (raw as unknown as unknown[]).map(cell);
      bytes += Buffer.byteLength(JSON.stringify(row));
      if (rows.length >= MAX_ROWS || bytes > MAX_BYTES) throw new Error('SQLite 结果超出行数或 16 MiB 预算，请缩小查询范围');
      rows.push(row);
    }
    value = { columns, rows };
  } else throw new Error('SQLite 操作不支持');
  parentPort!.postMessage({ value });
} catch (error) {
  const msg = error instanceof Error ? error.message : 'SQLite 查询失败';
  // The file path and provider internals are not sent back to clients.
  parentPort!.postMessage({ error: msg.includes('SQLite') ? msg : 'SQLite 只读查询失败，请检查字段、SQL 和文件可用性' });
} finally { db?.close(); }
