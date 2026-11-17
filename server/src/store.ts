// 本工具自己的配置存储。现在是 SQLite 单文件；以后要换别的库，只需再写一个实现 Store 接口的类。
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import type { DbKind, ModelDoc, ReportDoc, Role, SystemDatasetConfig, User } from '../../shared/types.ts';
import { config } from './config.ts';
import { newId } from './crypto.ts';
import type { PublicationMenuOptions } from '../../shared/publications.ts';

export interface StoredUser extends User {
  passwordHash: string;
}

export interface StoredDataSource {
  id: string;
  name: string;
  kind: DbKind;
  mode: 'fields' | 'env';
  host?: string;
  port?: number;
  database?: string;
  user?: string;
  envVar?: string;
  ssl?: boolean;
  trustServerCertificate?: boolean;
  /** 加密后的密码 */
  secretEnc: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublishedSnapshot {
  datasourceId?: string;
  menu?: PublicationMenuOptions;
  name: string;
  model: ModelDoc;
  doc: ReportDoc;
}

export interface StoredReport {
  navigation?: PublicationMenuOptions;
  id: string;
  name: string;
  datasourceId: string;
  model: ModelDoc;
  doc: ReportDoc;
  rev: number;
  updatedAt: string;
  createdBy: string | null;
  published: PublishedSnapshot | null;
  publishedRev: number | null;
  publishedAt: string | null;
  visibility: 'all' | 'users';
  viewerIds: string[];
  /** 是否允许查看者导出 */
  allowExport: boolean;
}

export const publishedDatasource = (report: StoredReport): string =>
  report.published?.datasourceId ?? report.datasourceId;

export interface Store {
  // 账号
  countUsers(): number;
  listUsers(): StoredUser[];
  getUser(id: string): StoredUser | null;
  getUserByName(username: string): StoredUser | null;
  createUser(u: { username: string; displayName: string; role: Role; passwordHash: string }): StoredUser;
  updateUser(id: string, patch: Partial<Pick<StoredUser, 'displayName' | 'role' | 'disabled' | 'passwordHash'>>): void;
  deleteUser(id: string): void;
  deleteAllUsers(): void;
  // 登录会话
  createSession(tokenHash: string, userId: string, expiresAt: string): void;
  getSessionUser(tokenHash: string): StoredUser | null;
  deleteSession(tokenHash: string): void;
  deleteUserSessions(userId: string): void;
  // 数据源
  listDataSources(): StoredDataSource[];
  getDataSource(id: string): StoredDataSource | null;
  saveDataSource(ds: StoredDataSource): void;
  deleteDataSource(id: string): void;
  getSystemDataset(id: string): SystemDatasetConfig | null;
  saveSystemDataset(id: string, config: SystemDatasetConfig): void;
  // 报表
  listReports(): StoredReport[];
  getReport(id: string): StoredReport | null;
  saveReport(r: StoredReport): void;
  deleteReport(id: string): void;
  close(): void;
}

const now = () => new Date().toISOString();

type Row = Record<string, any>;

export class SqliteStore implements Store {
  private db: DatabaseSync;

  constructor(file = join(config.dataDir, 'app.db')) {
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        display_name TEXT NOT NULL,
        role TEXT NOT NULL,
        password_hash TEXT NOT NULL,
        disabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        created_at TEXT NOT NULL,
        expires_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS datasources (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        kind TEXT NOT NULL,
        config_json TEXT NOT NULL,
        secret_enc TEXT,
        created_at TEXT NOT NULL,
        updated_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS reports (
        id TEXT PRIMARY KEY,
        name TEXT NOT NULL,
        datasource_id TEXT NOT NULL,
        model_json TEXT NOT NULL,
        doc_json TEXT NOT NULL,
        rev INTEGER NOT NULL DEFAULT 1,
        updated_at TEXT NOT NULL,
        created_by TEXT,
        published_json TEXT,
        published_rev INTEGER,
        published_at TEXT,
        visibility TEXT NOT NULL DEFAULT 'all',
        viewer_ids_json TEXT NOT NULL DEFAULT '[]'
      );
      CREATE TABLE IF NOT EXISTS system_datasets (
        id TEXT PRIMARY KEY,
        config_json TEXT NOT NULL
      );
    `);
    // 后来加的列：老的库里没有就补上
    const cols = new Set((this.db.prepare('PRAGMA table_info(reports)').all() as Row[]).map((c) => String(c.name)));
    if (!cols.has('allow_export')) this.db.exec('ALTER TABLE reports ADD COLUMN allow_export INTEGER NOT NULL DEFAULT 1');
    if (!cols.has('navigation_json')) this.db.exec('ALTER TABLE reports ADD COLUMN navigation_json TEXT');
  }

  // ---------- 账号 ----------
  private toUser(r: Row): StoredUser {
    return {
      id: r.id,
      username: r.username,
      displayName: r.display_name,
      role: r.role,
      disabled: !!r.disabled,
      createdAt: r.created_at,
      passwordHash: r.password_hash,
    };
  }

  countUsers(): number {
    return Number((this.db.prepare('SELECT COUNT(*) AS n FROM users').get() as Row).n);
  }

  listUsers(): StoredUser[] {
    return (this.db.prepare('SELECT * FROM users ORDER BY created_at').all() as Row[]).map((r) => this.toUser(r));
  }

  getUser(id: string): StoredUser | null {
    const r = this.db.prepare('SELECT * FROM users WHERE id = ?').get(id) as Row | undefined;
    return r ? this.toUser(r) : null;
  }

  getUserByName(username: string): StoredUser | null {
    const r = this.db.prepare('SELECT * FROM users WHERE username = ?').get(username) as Row | undefined;
    return r ? this.toUser(r) : null;
  }

  createUser(u: { username: string; displayName: string; role: Role; passwordHash: string }): StoredUser {
    const id = newId('u');
    this.db
      .prepare('INSERT INTO users (id, username, display_name, role, password_hash, disabled, created_at) VALUES (?,?,?,?,?,0,?)')
      .run(id, u.username, u.displayName, u.role, u.passwordHash, now());
    return this.getUser(id)!;
  }

  updateUser(id: string, patch: Partial<Pick<StoredUser, 'displayName' | 'role' | 'disabled' | 'passwordHash'>>): void {
    const cur = this.getUser(id);
    if (!cur) return;
    const next = { ...cur, ...patch };
    this.db
      .prepare('UPDATE users SET display_name = ?, role = ?, disabled = ?, password_hash = ? WHERE id = ?')
      .run(next.displayName, next.role, next.disabled ? 1 : 0, next.passwordHash, id);
  }

  deleteUser(id: string): void {
    this.db.prepare('DELETE FROM users WHERE id = ?').run(id);
  }

  deleteAllUsers(): void {
    this.db.exec('DELETE FROM sessions; DELETE FROM users;');
  }

  // ---------- 会话 ----------
  createSession(tokenHash: string, userId: string, expiresAt: string): void {
    this.db.prepare('DELETE FROM sessions WHERE expires_at < ?').run(now());
    this.db.prepare('INSERT INTO sessions (token_hash, user_id, created_at, expires_at) VALUES (?,?,?,?)').run(tokenHash, userId, now(), expiresAt);
  }

  getSessionUser(tokenHash: string): StoredUser | null {
    const r = this.db
      .prepare('SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?')
      .get(tokenHash, now()) as Row | undefined;
    return r ? this.toUser(r) : null;
  }

  deleteSession(tokenHash: string): void {
    this.db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(tokenHash);
  }

  deleteUserSessions(userId: string): void {
    this.db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId);
  }

  // ---------- 数据源 ----------
  getSystemDataset(id: string): SystemDatasetConfig | null {
    const row = this.db.prepare('SELECT config_json FROM system_datasets WHERE id = ?').get(id) as Row | undefined;
    return row ? JSON.parse(row.config_json) : null;
  }

  saveSystemDataset(id: string, config: SystemDatasetConfig): void {
    this.db.prepare('INSERT INTO system_datasets (id, config_json) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET config_json = excluded.config_json')
      .run(id, JSON.stringify(config));
  }

  private toDataSource(r: Row): StoredDataSource {
    return {
      ...JSON.parse(r.config_json),
      id: r.id,
      name: r.name,
      kind: r.kind,
      secretEnc: r.secret_enc ?? null,
      createdAt: r.created_at,
      updatedAt: r.updated_at,
    };
  }

  listDataSources(): StoredDataSource[] {
    return (this.db.prepare('SELECT * FROM datasources ORDER BY created_at').all() as Row[]).map((r) => this.toDataSource(r));
  }

  getDataSource(id: string): StoredDataSource | null {
    const r = this.db.prepare('SELECT * FROM datasources WHERE id = ?').get(id) as Row | undefined;
    return r ? this.toDataSource(r) : null;
  }

  saveDataSource(ds: StoredDataSource): void {
    const { id, name, kind, secretEnc, createdAt, updatedAt, ...rest } = ds;
    this.db
      .prepare(
        `INSERT INTO datasources (id, name, kind, config_json, secret_enc, created_at, updated_at) VALUES (?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, kind = excluded.kind, config_json = excluded.config_json,
           secret_enc = excluded.secret_enc, updated_at = excluded.updated_at`,
      )
      .run(id, name, kind, JSON.stringify(rest), secretEnc, createdAt, updatedAt);
  }

  deleteDataSource(id: string): void {
    this.db.prepare('DELETE FROM datasources WHERE id = ?').run(id);
  }

  // ---------- 报表 ----------
  private toReport(r: Row): StoredReport {
    return {
      navigation: r.navigation_json ? JSON.parse(r.navigation_json) : undefined,
      id: r.id,
      name: r.name,
      datasourceId: r.datasource_id,
      model: JSON.parse(r.model_json),
      doc: JSON.parse(r.doc_json),
      rev: Number(r.rev),
      updatedAt: r.updated_at,
      createdBy: r.created_by ?? null,
      published: r.published_json ? JSON.parse(r.published_json) : null,
      publishedRev: r.published_rev === null ? null : Number(r.published_rev),
      publishedAt: r.published_at ?? null,
      visibility: r.visibility,
      viewerIds: JSON.parse(r.viewer_ids_json),
      allowExport: Number(r.allow_export ?? 1) !== 0,
    };
  }

  listReports(): StoredReport[] {
    return (this.db.prepare('SELECT * FROM reports ORDER BY updated_at DESC').all() as Row[]).map((r) => this.toReport(r));
  }

  getReport(id: string): StoredReport | null {
    const r = this.db.prepare('SELECT * FROM reports WHERE id = ?').get(id) as Row | undefined;
    return r ? this.toReport(r) : null;
  }

  saveReport(r: StoredReport): void {
    this.db
      .prepare(
        `INSERT INTO reports (id, name, datasource_id, model_json, doc_json, rev, updated_at, created_by,
            published_json, published_rev, published_at, visibility, viewer_ids_json, allow_export, navigation_json)
         VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(id) DO UPDATE SET name = excluded.name, datasource_id = excluded.datasource_id,
           model_json = excluded.model_json, doc_json = excluded.doc_json, rev = excluded.rev,
           updated_at = excluded.updated_at, published_json = excluded.published_json,
           published_rev = excluded.published_rev, published_at = excluded.published_at,
           visibility = excluded.visibility, viewer_ids_json = excluded.viewer_ids_json,
           allow_export = excluded.allow_export, navigation_json = excluded.navigation_json`,
      )
      .run(
        r.id,
        r.name,
        r.datasourceId,
        JSON.stringify(r.model),
        JSON.stringify(r.doc),
        r.rev,
        r.updatedAt,
        r.createdBy,
        r.published ? JSON.stringify(r.published) : null,
        r.publishedRev,
        r.publishedAt,
        r.visibility,
        JSON.stringify(r.viewerIds),
        r.allowExport === false ? 0 : 1,
        r.navigation ? JSON.stringify(r.navigation) : null,
      );
  }

  deleteReport(id: string): void {
    this.db.prepare('DELETE FROM reports WHERE id = ?').run(id);
  }

  close(): void {
    this.db.close();
  }
}

let instance: Store | null = null;

export function getStore(): Store {
  if (!instance) instance = new SqliteStore();
  return instance;
}
