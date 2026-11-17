import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
export const ROOT_DIR = resolve(here, '..', '..');

export const config = {
  port: Number(process.env.CC_PORT ?? 8787),
  host: process.env.CC_HOST ?? '0.0.0.0',
  /** 本工具自己的配置（账号、数据源、报表）放这里；不进 git */
  dataDir: resolve(process.env.CC_DATA_DIR ?? resolve(ROOT_DIR, 'data')),
  webDist: resolve(ROOT_DIR, 'web', 'dist'),
  /** 单条查询最长等待 */
  queryTimeoutMs: Number(process.env.CC_QUERY_TIMEOUT_MS ?? 60_000),
  sessionDays: 14,
};

mkdirSync(config.dataDir, { recursive: true });
