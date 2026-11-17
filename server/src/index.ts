import { existsSync } from 'node:fs';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import fastifyStatic from '@fastify/static';
import { config } from './config.ts';
import { closeAllDrivers } from './db/drivers.ts';
import { HttpError, registerRoutes } from './routes.ts';
import { getStore } from './store.ts';
import { closeTextileStore } from './textile/store.ts';

const app = Fastify({
  logger: { level: process.env.CC_LOG_LEVEL ?? 'warn' },
  bodyLimit: 20 * 1024 * 1024,
});

await app.register(cookie);

app.setErrorHandler((err: any, _req, reply) => {
  if (err instanceof HttpError) return reply.status(err.status).send(err.code ? { error: err.message, code: err.code } : { error: err.message });
  if (err?.validation || err?.statusCode === 400 || err?.statusCode === 415) return reply.status(400).send({ error: '请求格式不对' });
  if (err?.statusCode === 413) return reply.status(413).send({ error: '内容太大' });
  app.log.error(err);
  return reply.status(500).send({ error: '服务器内部错误' });
});

registerRoutes(app);

app.get("/api/health/live", async () => ({ status: "alive" }));
app.get("/api/health/ready", async (_req, reply) => {
  if (!existsSync(config.webDist + "/index.html"))
    return reply.status(503).send({ status: "not_ready" });
  try {
    getStore().countUsers();
    return { status: "ready" };
  } catch {
    return reply.status(503).send({ status: "not_ready" });
  }
});

if (existsSync(config.webDist)) {
  await app.register(fastifyStatic, { root: config.webDist });
  // 前端是单页应用：除接口和静态文件以外的地址都交给 index.html
  app.setNotFoundHandler((req, reply) => {
    const path = req.url.split('?')[0] ?? '';
    if (req.method !== 'GET' || path.startsWith('/api/')) return reply.status(404).send({ error: '接口不存在' });
    if (path.startsWith('/assets/') || /\.[a-z0-9]{2,5}$/i.test(path)) return reply.status(404).type('text/plain; charset=utf-8').send('文件不存在');
    return reply.header('cache-control', 'no-cache').sendFile('index.html');
  });
} else {
  app.setNotFoundHandler((req, reply) => {
    if (req.url.startsWith('/api/')) return reply.status(404).send({ error: '接口不存在' });
    return reply.type('text/plain; charset=utf-8').send('前端还没有构建，请先运行 npm run build');
  });
}

const shutdown = async () => {
  await app.close().catch(() => {});
  await closeAllDrivers();
  getStore().close();
  closeTextileStore();
  process.exit(0);
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

await app.listen({ port: config.port, host: config.host });
console.log(`customcharts 已启动：http://localhost:${config.port}`);
