import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';

// Integration test intentionally uses the marked synthetic workspace, never the caller's data dir.
test('manufacturing review is a published real-query fixture with permissions and calculated metrics', {timeout:120000},()=>{
  const root=fileURLToPath(new URL('../../',import.meta.url));
  const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','scripts/seed-manufacturing-review.ts'],{cwd:root,encoding:'utf8',env:{...process.env,CC_DATA_DIR:'/must-not-be-used-production',CC_EXTERNAL_SQLITE_DIR:'/must-not-be-used-external'},timeout:110000});
  assert.equal(result.status,0,result.stderr+result.stdout);
  const evidence=JSON.parse(readFileSync(new URL('../../.tmp/manufacturing-review/verification.json',import.meta.url),'utf8'));
  assert.equal(evidence.synthetic,true);assert.equal(evidence.pages,4);
  assert.ok(evidence.verifiedVisuals.length>=25);
  assert.ok(evidence.checks.includes('group row restriction'));
  const app=new DatabaseSync(fileURLToPath(new URL('../../.tmp/manufacturing-review/data/app.db',import.meta.url)),{readOnly:true});
  const ext=new DatabaseSync(fileURLToPath(new URL('../../.tmp/manufacturing-review/external/manufacturing-v2.sqlite',import.meta.url)),{readOnly:true});
  try {
    assert.equal(Number(ext.prepare('SELECT count(*) AS n FROM sales_orders').get()!.n),3000);
    assert.deepEqual(ext.prepare('PRAGMA foreign_key_check').all(),[]);
    assert.equal(app.prepare("SELECT count(*) AS n FROM sqlite_master WHERE type='table' AND name='sales_orders'").get()!.n,0,'Business fixture must not be in internal app DB');
  }finally{app.close();ext.close();}
});
