import { createServer } from 'node:http';
import { readFile, realpath, stat } from 'node:fs/promises';
import { resolve, sep, extname } from 'node:path';
import { fileURLToPath } from 'node:url';

const builtCatalog = fileURLToPath(new URL('../../web/storybook-static/', import.meta.url));
const mime = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.woff': 'font/woff', '.woff2': 'font/woff2', '.wasm': 'application/wasm' };

// Resolve the decoded pathname and the filesystem target. A symlink must not
// escape the built root. No directory listing or SPA fallback exposes files.
export async function resolveCatalogAsset(root, pathname) {
  let decoded;
  try { decoded = decodeURIComponent(pathname); } catch { return null; }
  if (decoded.includes('\0') || decoded.includes('\\')) return null;
  const actualRoot = await realpath(root);
  const candidate = resolve(actualRoot, '.' + (decoded === '/' ? '/index.html' : decoded));
  if (!candidate.startsWith(actualRoot + sep)) return null;
  try {
    const actual = await realpath(candidate);
    if (!actual.startsWith(actualRoot + sep) || !(await stat(actual)).isFile()) return null;
    return actual;
  } catch { return null; }
}

export async function startCatalogServer() {
  // Fail clearly if CI forgot its existing Storybook build step.
  await stat(resolve(builtCatalog, 'index.json'));
  await stat(resolve(builtCatalog, 'iframe.html'));
  const server = createServer(async (request, response) => {
    if (!['GET', 'HEAD'].includes(request.method)) {
      response.writeHead(405, { Allow: 'GET, HEAD' }); response.end(); return;
    }
    const url = new URL(request.url, 'http://127.0.0.1');
    const file = await resolveCatalogAsset(builtCatalog, url.pathname);
    if (!file) {
      // A browser's optional favicon lookup must not hide actual missing assets.
      response.writeHead(url.pathname === '/favicon.ico' ? 204 : 404); response.end(); return;
    }
    try {
      const bytes = await readFile(file);
      response.writeHead(200, { 'Content-Type': mime[extname(file)] ?? 'application/octet-stream', 'Content-Length': bytes.length, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff' });
      response.end(request.method === 'HEAD' ? undefined : bytes);
    } catch { response.writeHead(404); response.end(); }
  });
  await new Promise((accept, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', accept); });
  return {
    url: `http://127.0.0.1:${server.address().port}`,
    close: () => new Promise((accept, reject) => { server.close(error => error ? reject(error) : accept()); server.closeAllConnections(); }),
  };
}
