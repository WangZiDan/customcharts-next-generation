import { fileURLToPath } from 'node:url';
import { defineConfig } from '@playwright/test';
export default defineConfig({
  testDir: '.', testMatch: '*.spec.mjs', timeout: 90000, workers: 1,
  retries: 0, outputDir: '../../.tmp/ui-test-results',
  reporter: [['list'], ['json', { outputFile: fileURLToPath(new URL('../../.tmp/ui-test-results/report.json', import.meta.url)) }]],
  use: { headless: true, actionTimeout: 15000, trace: 'off', video: 'off', screenshot: 'only-on-failure',
    launchOptions: process.env.CC_BROWSER_CHROMIUM ? { executablePath: process.env.CC_BROWSER_CHROMIUM } : {} },
  projects: [1440,1366,375].map(width => ({ name: `chromium-${width}`, use: { browserName: 'chromium', viewport: { width, height: 900 } } })),
});
