import { test as base, expect } from '@playwright/test';
import { mkdtemp, rm } from 'node:fs/promises';
import { existsSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { createServer } from 'node:net';
import { fixtureStartup } from './fixture-health.ts';
import { randomBytes } from 'node:crypto';
const root = fileURLToPath(new URL('../../', import.meta.url));
async function execute(args, env) {
  await new Promise((resolve, reject) => {
    const child = spawn(process.execPath, args, { cwd: root, env, stdio: 'ignore' });
    child.on('error', reject); child.on('exit', code => code === 0 ? resolve() : reject(Object.assign(new Error('Fixture seed command failed'), {code:'FIXTURE_SEED_EXIT', exitCode:code})));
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
    const built = () => existsSync(resolve(root, 'web/dist/index.html'));
    const health = fixtureStartup();
    const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !/^(CC_|CUSTOMCHARTS_TEST_)/.test(key)));
    let child, appUrl;
    try {
      let phase = 'build';
      try {
        if (!built()) throw Object.assign(new Error('Missing built entry'), {code:'ENOENT'});
        phase = 'seed';
        if (!['', '--report-parameter', '--page-filter', '--sankey', '--style-templates', '--production-design', '--first-setup'].includes(seedMode)) throw new Error('Unsupported owned UI fixture mode');
        if (seedMode !== '--first-setup') await execute(['scripts/seed-manufacturing-review.ts', ...(seedMode ? [seedMode] : []), fixture], env);
        if (editorPassword) await execute(['scripts/seed-ephemeral-editor.ts', fixture], {...env, CC_TEST_EDITOR_PASSWORD:editorPassword});
        phase = 'reserve-port';
        const port = await new Promise((resolve, reject) => {
          const server = createServer(); server.on('error', reject); server.listen(0, '127.0.0.1', () => {
            const port = server.address().port; server.close(() => resolve(port));
          });
        });
        const url = `http://127.0.0.1:${port}`; appUrl=url;
        phase = 'credentials';
        if(seedMode!=='--first-setup'){
          const credentials=JSON.parse(readFileSync(join(fixture,'fixture-credentials.json'),'utf8'));
          if(editorPassword) credentials.manufacturing_admin=editorPassword;
          credentialsByApp.set(url,credentials);
        }
        Object.assign(env, {CC_HOST:'127.0.0.1', CC_PORT:String(port), CC_DATA_DIR:join(fixture,'data'), CC_EXTERNAL_SQLITE_DIR:join(fixture,'external'), CC_LOG_LEVEL:'silent', CC_SESSION_COOKIE_NAME:'cc_session_uitest'});
        if ('CC_TEST_EDITOR_PASSWORD' in env) throw new Error('Seed credential leaked into server environment');
        phase = 'spawn';
        child = spawn(process.execPath, ['server/src/index.ts'], {cwd:root, env, stdio:'ignore'});
        health.observe(child);
        phase = 'readiness';
        await expect.poll(() => health.sample(port), {timeout:20000}).toBe(200);
      } catch (error) {
        throw health.failure(phase, built(), error);
      } finally {
        health.close();
      }
      await provide(appUrl);
    } finally {
      credentialsByApp.delete(appUrl);
      if (child?.pid && child.exitCode === null && !child.signalCode) {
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
