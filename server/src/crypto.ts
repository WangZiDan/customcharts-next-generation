import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { config } from './config.ts';

let cachedKey: Buffer | null = null;

/** 加密数据源密码用的密钥：优先环境变量 CC_SECRET_KEY，否则用数据目录下自动生成的 secret.key */
function secretKey(): Buffer {
  if (cachedKey) return cachedKey;
  const fromEnv = process.env.CC_SECRET_KEY;
  if (fromEnv) {
    cachedKey = createHash('sha256').update(fromEnv).digest();
    return cachedKey;
  }
  const file = join(config.dataDir, 'secret.key');
  if (existsSync(file)) {
    cachedKey = Buffer.from(readFileSync(file, 'utf8').trim(), 'hex');
  } else {
    cachedKey = randomBytes(32);
    writeFileSync(file, cachedKey.toString('hex'), { mode: 0o600 });
  }
  return cachedKey;
}

export function encryptSecret(plain: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', secretKey(), iv);
  const body = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return ['v1', iv.toString('base64'), cipher.getAuthTag().toString('base64'), body.toString('base64')].join(':');
}

export function decryptSecret(packed: string): string {
  const [v, iv, tag, body] = packed.split(':');
  if (v !== 'v1' || !iv || !tag || body === undefined) throw new Error('密文格式不对');
  const decipher = createDecipheriv('aes-256-gcm', secretKey(), Buffer.from(iv, 'base64'));
  decipher.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([decipher.update(Buffer.from(body, 'base64')), decipher.final()]).toString('utf8');
}

const SCRYPT_N = 16384;

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, 64, { N: SCRYPT_N, r: 8, p: 1 });
  return `scrypt$${SCRYPT_N}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const [scheme, n, salt, hash] = stored.split('$');
  if (scheme !== 'scrypt' || !n || !salt || !hash) return false;
  const expected = Buffer.from(hash, 'base64');
  const actual = scryptSync(password, Buffer.from(salt, 'base64'), expected.length, { N: Number(n), r: 8, p: 1 });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function newToken(): string {
  return randomBytes(32).toString('hex');
}

export function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

export function newId(prefix: string): string {
  return `${prefix}_${randomBytes(8).toString('hex')}`;
}

/** Comparison-only PDF authority fingerprint, keyed with the server-only application secret. */
export function exportContextMac(payload: string): string {
  return createHmac('sha256', secretKey()).update('customcharts:pdf-export:v1\0').update(payload).digest('hex');
}
