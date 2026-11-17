import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, mkdir, symlink, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { resolveCatalogAsset } from './static-server.mjs';

test('catalog file resolution is confined to built files including symlink and encoding cases', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'cc-catalog-path-'));
  try {
    const root = join(dir, 'built');
    await mkdir(root);
    await writeFile(join(root, 'index.html'), 'synthetic');
    await writeFile(join(dir, 'outside.txt'), 'synthetic-outside');
    await symlink(join(dir, 'outside.txt'), join(root, 'escape.txt'));
    assert.equal(await resolveCatalogAsset(root, '/'), join(root, 'index.html'));
    for (const path of ['/..%2foutside.txt', '/../outside.txt', '/escape.txt', '/%00', '/%ZZ', '/%5c..%5coutside.txt', '/missing.js']) assert.equal(await resolveCatalogAsset(root, path), null, path);
  } finally { await rm(dir, { recursive: true, force: true }); }
});
