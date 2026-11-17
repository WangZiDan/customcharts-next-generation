import { createHash } from 'node:crypto'
import { readFile, readdir } from 'node:fs/promises'
import { extname, join, relative, resolve } from 'node:path'
import { brotliCompressSync, gzipSync } from 'node:zlib'

const outputDir = resolve(process.argv[2] ?? 'web/dist')
const assetsDir = join(outputDir, 'assets')
const assetTypes = new Map([['.js', 'javascript'], ['.css', 'stylesheet']])
const entries = (await readdir(assetsDir, { withFileTypes: true, recursive: true }))
  .filter(entry => entry.isFile())
  .map(entry => join(entry.parentPath, entry.name))
  .sort()
const totals = Object.fromEntries([...assetTypes.values()].map(type => [type, { files: 0, raw: 0, gzip: 0, brotli: 0 }]))
const assets = []
for (const name of entries) {
  const type = assetTypes.get(extname(name))
  if (!type) continue
  const contents = await readFile(name)
  const sizes = {
    raw: contents.byteLength,
    gzip: gzipSync(contents).byteLength,
    brotli: brotliCompressSync(contents).byteLength,
  }
  const totalsForType = totals[type]
  totalsForType.files++
  for (const [key, size] of Object.entries(sizes)) totalsForType[key] += size
  assets.push({
    path: relative(outputDir, name).replaceAll('\\', '/'),
    type,
    ...sizes,
    sha256: createHash('sha256').update(contents).digest('hex'),
  })
}
if (Object.values(totals).some(group => group.files === 0)) {
  throw new Error('No complete Vite assets found. Run the production web build first.')
}
console.log(JSON.stringify({ totals, assets }, null, 2))
