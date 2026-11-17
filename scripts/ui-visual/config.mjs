import {fileURLToPath} from 'node:url';
import {defineConfig} from '@playwright/test';
const fallback=process.env.CC_VISUAL_LOCAL_FALLBACK==='1';
if(process.env.CC_BROWSER_CHROMIUM&&!fallback) throw new Error('Custom browser cannot produce/compare official goldens; use isolated local fallback mode.');
const root=fileURLToPath(new URL('../../',import.meta.url));
export default defineConfig({
  testDir:'.',workers:1,retries:0,timeout:90000,updateSnapshots:'none',
  snapshotPathTemplate:root+(fallback?'.tmp/visual-fallback/':'docs/visual-baselines/ubuntu24-playwright1651/')+'{projectName}/{arg}{ext}',
  outputDir:root+'.tmp/ui-visual-results',
  reporter:[['list'],['json',{outputFile:root+'.tmp/ui-visual-results/report.json'}]],
  expect:{toHaveScreenshot:{animations:'disabled',caret:'hide',scale:'css',maxDiffPixels:0}},
  use:{headless:true,actionTimeout:15000,locale:'zh-CN',timezoneId:'UTC',colorScheme:'light',reducedMotion:'reduce',deviceScaleFactor:1,trace:'off',video:'off',screenshot:'only-on-failure',
    launchOptions:fallback?{executablePath:process.env.CC_BROWSER_CHROMIUM}:{}},
  projects:[
    {name:'desktop1440',testMatch:'desktop.spec.mjs',use:{viewport:{width:1440,height:900}}},
    {name:'mobile375',testMatch:'mobile.spec.mjs',use:{viewport:{width:375,height:900}}},
  ],
});
