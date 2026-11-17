import { mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const data = mkdtempSync(join(tmpdir(), 'customcharts-ci-tests-'));
try {
  const discover = directory => readdirSync(directory, { withFileTypes: true }).flatMap(entry => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return discover(path);
    return entry.isFile() && entry.name.endsWith('.test.ts') && path !== join('server/test', 'integration.test.ts') ? [path] : [];
  });
  const tests = discover('server/test').sort();
  if (!tests.length) throw new Error('No local tests discovered');
  console.log(`Running ${tests.length} local test files; dedicated external integration suite excluded. SQL Server/MySQL/PostgreSQL real-service verification is a separate gate.`);
  const result = spawnSync(process.execPath, ['--disable-warning=ExperimentalWarning', '--test', ...tests], {
    stdio: 'inherit',
    env: { ...process.env, CC_DATA_DIR: data, CUSTOMCHARTS_TEST_DEDICATED: '0', CUSTOMCHARTS_TEST_STRICT: '0' },
  });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally { rmSync(data, { recursive: true, force: true }); }
