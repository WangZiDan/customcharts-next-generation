import { test as base, expect } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { get } from 'node:http';
import { randomBytes } from 'node:crypto';
const root = fileURLToPath(new URL('../../', import.meta.url));
async function execute(args, env) {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: 'ignore' });
    child.on('error', reject); child.on('exit', code => code === 0 ? resolve() : reject(new Error(`Fixture command exited ${code}`)));
  });
}
const credentialsByApp = new Map();
export function fixturePassword(app, username) {
  const password=credentialsByApp.get(app)?.[username];
  if(!password) throw new Error('No credential for this owned fixture account');
  return password;
}
export const test = base.extend({
  seedMode: ['', {option:true}],
  randomEditorCredential: [false, {option:true}],
  editorPassword: async ({randomEditorCredential}, provide) => { await provide(randomEditorCredential ? randomBytes(32).toString('base64url') : undefined); },
  fixtureDir: async ({}, provide) => {
    const dir = await mkdtemp(join(tmpdir(), 'customcharts-ui-owned-'));
    try {
      await provide(dir);
    } finally {
      await rm(dir, {recursive:true,force:true});
    }
  },
  app: async ({seedMode,editorPassword,fixtureDir: fixture}, provide) => {
    if (!existsSync(resolve(root, 'web/dist/index.html'))) throw new Error('Run npm run build first');
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(CC_|CUSTOMCHARTS_TEST_)/.test(key)));
    let child, appUrl;
    try {
      if (!['', '--report-parameter', '--page-filter', '--sankey', '--style-templates', '--first-setup'].includes(seedMode)) throw new Error('Unsupported owned UI fixture mode');
      if (seedMode !== '--first-setup') await execute(['scripts/seed-manufacturing-review.ts', ...(seedMode ? [seedMode] : []), fixture], env);
      if (editorPassword) await execute(['scripts/seed-ephemeral-editor.ts', fixture], {...env, CC_TEST_EDITOR_PASSWORD:editorPassword});
      const port = await new Promise((resolve, reject) => {
        const server = createServer(); server.on('error', reject); server.listen(0, '127.0.0.1', () => {
          const port = server.address().port; server.close(() => resolve(port));
        });
      });
      const url = `http://127.0.0.1:${port}`; appUrl=url;
      if(seedMode!=='--first-setup'){
        const credentials=JSON.parse(readFileSync(join(fixture,'fixture-credentials.json'),'utf8'));
        if(editorPassword) credentials.manufacturing_admin=editorPassword;
        credentialsByApp.set(url,credentials);
      }
      Object.assign(env, {CC_HOST:'127.0.0.1', CC_PORT:String(port), CC_DATA_DIR:join(fixture,'data'), CC_EXTERNAL_SQLITE_DIR:join(fixture,'external'), CC_LOG_LEVEL:'silent', CC_SESSION_COOKIE_NAME:'cc_session_uitest'});
      if ('CC_TEST_EDITOR_PASSWORD' in env) throw new Error('Seed credential leaked into server environment');
      child = spawn(process.execPath, ['server/src/index.ts'], {cwd:root, env, stdio:['ignore','ignore','pipe']});
      let diagnostics=''; child.stderr.on('data', chunk=>{ diagnostics=(diagnostics+String(chunk)).slice(-6000); });
      child.on('error', error=>{diagnostics=String(error);});
      await expect.poll(async () => {
        if (child.exitCode !== null || child.signalCode) throw new Error(`Owned synthetic backend exited ${child.exitCode}/${child.signalCode}: ${diagnostics}`);
        return new Promise(resolve=>{ const request=get(url+'/api/health/ready', response=>{response.resume();resolve(response.statusCode);}); request.on('error',()=>resolve(0));request.setTimeout(1000,()=>{request.destroy();resolve(0);}); });
      }, {timeout:20000}).toBe(200);
      await provide(url);
    } finally {
      credentialsByApp.delete(appUrl);
      if (child && child.exitCode === null) {
        child.kill('SIGTERM');
        await new Promise(resolve => { const timer=setTimeout(() => {child.kill('SIGKILL');resolve();},5000); child.once('exit',()=>{clearTimeout(timer);resolve();}); });
      }
    }
  },
  auditedPage: async ({page, app, browser}, provide, info) => {
    await info.attach('runtime', {body:JSON.stringify({node:process.version,browser:browser.version(),browserSource:process.env.CC_BROWSER_CHROMIUM ? 'explicit system executable' : 'Playwright matching binary',synthetic:true}),contentType:'application/json'});
    const errors = [], external = [];
    page.on('pageerror', error => errors.push(error.stack || String(error)));
    page.on('console', message => { if (message.type()==='error') errors.push(message.text()); });
    await page.context().route('**/*', route => {
      if (new URL(route.request().url()).origin !== app) { external.push(route.request().url()); return route.abort(); }
      return route.continue();
    });
    await provide(page);
    expect(errors,'browser runtime/console errors').toEqual([]);
    expect(external,'unexpected external requests').toEqual([]);
  }
});
export {expect};
