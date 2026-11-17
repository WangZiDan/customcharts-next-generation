import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.', testMatch: 'catalog.spec.mjs', workers: 1, retries: 0,
  timeout: 30000, outputDir: '../../.tmp/catalog-test-results',
  reporter: [['list'], ['json', { outputFile: fileURLToPath(new URL('../../.tmp/catalog-test-results/report.json', import.meta.url)) }]],
  use: { browserName: 'chromium', headless: true, viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block',
    actionTimeout: 10000, trace: 'off', video: 'off', screenshot: 'only-on-failure',
    launchOptions: process.env.CC_BROWSER_CHROMIUM ? { executablePath: process.env.CC_BROWSER_CHROMIUM } : {} },
});
