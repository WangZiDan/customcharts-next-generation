// 开发时同时起两个进程：后端（改了代码自动重启）和前端开发服务器（热更新）。
// 浏览器打开 http://localhost:5173 ，接口会转发到 8787。
import { spawn } from 'node:child_process';

const run = (name, cmd, args, opts = {}) => {
  const child = spawn(cmd, args, { stdio: 'inherit', shell: process.platform === 'win32', ...opts });
  child.on('exit', (code) => {
    console.log(`[${name}] 退出（${code}）`);
    process.exit(code ?? 0);
  });
  return child;
};

const server = run('server', 'node', ['--disable-warning=ExperimentalWarning', '--watch', 'server/src/index.ts']);
const web = run('web', 'npm', ['run', 'dev', '-w', 'web']);

const stop = () => {
  server.kill();
  web.kill();
};
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
