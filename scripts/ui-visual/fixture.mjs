import {fixturePassword} from '../ui-tests/fixture.mjs';
import {test as appTest,expect} from '../ui-tests/fixture.mjs';
import {readFileSync,existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {dirname,join} from 'node:path';
import {fileURLToPath} from 'node:url';
import {createHash} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const root=fileURLToPath(new URL('../../',import.meta.url));
const hash=value=>createHash('sha256').update(value).digest('hex');
export const test=appTest.extend({
  visualEnvironment:[async({browser},provide,info)=>{
    const fallback=process.env.CC_VISUAL_LOCAL_FALLBACK==='1';
    if(fallback&&!process.env.CC_BROWSER_CHROMIUM) throw new Error('Fallback requires an explicit system browser path');
    const generate=process.env.CC_VISUAL_GENERATE==='1';
    if(generate&&info.config.updateSnapshots!=='all') throw new Error('Generation requires explicit --update-snapshots=all');
    if(!generate&&info.config.updateSnapshots!=='none') throw new Error('Snapshot updates require the explicit candidate generation mode');
    const os=readFileSync('/etc/os-release','utf8');
    if(!fallback&&(!/^ID=ubuntu$/m.test(os)||!/^VERSION_ID="24.04"$/m.test(os))) throw new Error('Official goldens require Ubuntu24.04, not this OS');
    const packageRoot=dirname(require.resolve('playwright-core/package.json'));
    const packageVersion=JSON.parse(readFileSync(join(packageRoot,'package.json'))).version;
    const supported=JSON.parse(readFileSync(join(packageRoot,'browsers.json'))).browsers.find(b=>b.name==='chromium');
    if(!fallback&&(packageVersion!=='1.65.1'||browser.version()!==supported.browserVersion)) throw new Error('Official goldens require the pinned Playwright Chromium binary');
    const fontFiles=[...new Set(execFileSync('fc-list',['--format','%{file}\n'],{encoding:'utf8'}).trim().split('\n'))].sort();
    if(!fontFiles.length||fontFiles[0]==='') throw new Error('No font inventory available');
    const environment={os:os.split('\n').filter(l=>/^(ID|VERSION_ID)=/.test(l)).join('\n'),node:process.version,playwright:packageVersion,browser:browser.version(),fontSha256:hash(fontFiles.map(p=>p+'\0'+hash(readFileSync(p))).join('\n')),fontFileCount:fontFiles.length,rendering:{locale:'zh-CN',timezone:'UTC',colorScheme:'light',dpr:1,reducedMotion:'reduce'},status:fallback?'LOCAL METHOD CHECK ONLY; not approved goldens':'Ubuntu24 matching-browser candidate; requires visual review'};
    const diagnostics={runnerImage:process.env.ImageVersion??'local-not-hosted'};
    const manifest=join(root,fallback?'.tmp/visual-fallback/environment.json':'docs/visual-baselines/ubuntu24-playwright1651/environment.json');
    if(generate){
      mkdirSync(dirname(manifest),{recursive:true});
      const revision=execFileSync('git',['rev-parse','HEAD'],{cwd:root,encoding:'utf8'}).trim();
      writeFileSync(manifest,JSON.stringify({environment,diagnostics,generatedFrom:revision,review:'candidate, not automatically approved'},null,2)+'\n');
    } else {
      if(!existsSync(manifest)) throw new Error('No reviewed visual baseline manifest. Generate in controlled Ubuntu24 job, inspect artifacts and commit reviewed goldens first.');
      const saved=JSON.parse(readFileSync(manifest,'utf8'));
      if(!fallback && saved.review!=='reviewed') throw new Error('Official baseline remains an unreviewed candidate');
      expect(environment,'OS/browser/font drift: review/regenerate explicitly, never auto-update').toEqual(saved.environment);
    }
    await info.attach('visual-environment',{body:JSON.stringify({environment,diagnostics}),contentType:'application/json'});
    await provide(environment);
  },{auto:true}],
});
export {expect};
export async function login(page,app,path){
  await page.goto(app+path);
  await page.getByRole('textbox',{name:'用户名',exact:true}).fill('manufacturing_viewer');
  await page.getByLabel('密码',{exact:true}).fill(fixturePassword(app,'manufacturing_viewer'));
  await page.getByRole('button',{name:'登录',exact:true}).click();
}
export async function settleFonts(page){await page.evaluate(()=>document.fonts.ready);}
