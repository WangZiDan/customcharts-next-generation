import { execFileSync } from 'node:child_process';

const tracked = execFileSync('git', ['ls-files', '-z'], { encoding: 'utf8' })
  .split('\0').filter(Boolean);
const forbidden = tracked.filter((path) => {
  const segments = path.toLowerCase().split('/');
  const name = segments.at(-1);
  return segments.some((segment) => ['node_modules', 'data', '.tmp'].includes(segment))
    || name === 'fixture-credentials.json'
    || /^\.env(?:\.|$)/.test(name)
    || /^(?:id_rsa|id_dsa|id_ecdsa|id_ed25519)(?:$|\.)/.test(name)
    || /\.(?:(?:sqlite3?|db)(?:-(?:wal|shm|journal))?|bak|dump|sql\.gz|pem|key|p12|pfx)$/.test(name);
});
if (forbidden.length) {
  console.error('Restricted files are tracked; remove them before publishing:');
  for (const path of forbidden) console.error(JSON.stringify(path));
  process.exitCode = 1;
} else {
  console.log(`Tracked file policy passed (${tracked.length} files checked).`);
}
