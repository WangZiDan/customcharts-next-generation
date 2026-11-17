/** Data migration rehearsal: copy a stopped instance and update only the new copy. */
import { chmodSync, copyFileSync, existsSync, lstatSync, mkdirSync, realpathSync } from 'node:fs';
import { basename, dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { backup, DatabaseSync } from 'node:sqlite';

const [, , input, output, mode, ...rest] = process.argv;
if (!input || !output || mode !== '--offline-copy' || rest.length) {
  console.error('用法（应用已停止）：node scripts/prepare-data-upgrade.ts <原数据目录> <不存在的新目录> --offline-copy');
  process.exit(2);
}
const source = realpathSync(input);
const proposed = resolve(output);
const target = join(realpathSync(dirname(proposed)), basename(proposed));
const inside = (root: string, candidate: string) => {
  const part = relative(root, candidate);
  return !part || (!isAbsolute(part) && part !== '..' && !part.startsWith('..' + sep));
};
if (inside(source, target) || inside(target, source) || existsSync(target) || !existsSync(join(source, 'app.db')))
  throw new Error('目标须是与原目录完全分离、尚未存在的目录；原目录须含 app.db。');

const files = ['app.db', 'access.db', 'textile.db', 'secret.key'];
for (const name of files) {
  const path = join(source, name);
  if (!existsSync(path)) continue;
  const file = lstatSync(path);
  if (!file.isFile() || file.isSymbolicLink()) throw new Error('平台文件必须为普通文件，拒绝符号链接。');
}
mkdirSync(target, { mode: 0o700 });
for (const name of files) {
  const from = join(source, name);
  if (!existsSync(from)) continue;
  const to = join(target, name);
  if (name === 'secret.key') copyFileSync(from, to);
  else {
    const sourceDb = new DatabaseSync(from, { readOnly: true });
    try { await backup(sourceDb, to); } finally { sourceDb.close(); }
  }
  chmodSync(to, 0o600);
}

const app = new DatabaseSync(join(target, 'app.db'));
let changed = 0;
try {
  const rows = app.prepare('SELECT id, datasource_id, published_json FROM reports WHERE published_json IS NOT NULL').all();
  app.exec('BEGIN IMMEDIATE');
  try {
    const update = app.prepare('UPDATE reports SET published_json = ? WHERE id = ?');
    for (const row of rows) {
      const snapshot = JSON.parse(String(row.published_json));
      if (!snapshot || typeof snapshot !== 'object' || Array.isArray(snapshot))
        throw new Error('发现无法迁移的发布快照，原目录未改动。');
      if (typeof snapshot.datasourceId === 'string' && snapshot.datasourceId) continue;
      snapshot.datasourceId = String(row.datasource_id);
      update.run(JSON.stringify(snapshot), row.id);
      changed++;
    }
    app.exec('COMMIT');
  } catch (e) {
    app.exec('ROLLBACK');
    throw e;
  }
} finally { app.close(); }

for (const name of files.filter(x => x !== 'secret.key')) {
  const path = join(target, name);
  if (!existsSync(path)) continue;
  const db = new DatabaseSync(path, { readOnly: true });
  try {
    if (db.prepare('PRAGMA quick_check').get()?.quick_check !== 'ok')
      throw new Error('副本完整性检查未通过；不要将该目录投入使用。');
  } finally { db.close(); }
}
console.log(`离线副本创建并通过 SQLite 快速检查；为 ${changed} 份旧发布快照固定了当前绑定。原数据目录未修改。`);
