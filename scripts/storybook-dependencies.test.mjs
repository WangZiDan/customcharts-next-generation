import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createRequire } from 'node:module';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

// Exercise exactly the glob API used by the reviewed Storybook docgen plugin.
// No vulnerable version is installed or executed as a comparison baseline.
const pluginRequire = createRequire(import.meta.resolve('@joshwooding/vite-plugin-react-docgen-typescript'));
const globManifestPath = pluginRequire.resolve('glob/package.json');
const globManifest = JSON.parse(readFileSync(globManifestPath, 'utf8'));
// Match the plugin's dynamic ESM import, not the CommonJS entry.
const globEntry = new URL(globManifest.exports['.'].import.default, pathToFileURL(globManifestPath));
const { globSync } = await import(globEntry.href);

test('Storybook docgen resolves the narrowly pinned patched glob release', () => {
  assert.equal(globManifest.version, '14.0.6');
  const manifest = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  assert.deepEqual(manifest.overrides['@joshwooding/vite-plugin-react-docgen-typescript'], { glob: '14.0.6' });
});

test('docgen glob contract preserves absolute file paths, ignores, globstars, braces and Unicode', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'cc-storybook-glob-'));
  try {
    for (const dir of ['src/nested', 'src/excluded', 'src/目录', 'src/directory.tsx']) mkdirSync(join(cwd, dir), { recursive: true });
    for (const file of ['src/Button.tsx', 'src/types.ts', 'src/nested/Card.tsx', 'src/excluded/Hidden.tsx', 'src/目录/指标.tsx', 'src/readme.md']) writeFileSync(join(cwd, file), '// synthetic fixture');
    const result = globSync('src/**/*.{ts,tsx}', { absolute: true, cwd, ignore: ['src/excluded/**'], nodir: true }).map(file => resolve(file)).sort();
    assert.deepEqual(result, ['src/Button.tsx', 'src/types.ts', 'src/nested/Card.tsx', 'src/目录/指标.tsx'].map(file => resolve(cwd, file)).sort());
    assert.deepEqual(globSync('missing/**/*.tsx', { absolute: true, cwd, ignore: [], nodir: true }), []);
  } finally { rmSync(cwd, { recursive: true, force: true }); }
});
