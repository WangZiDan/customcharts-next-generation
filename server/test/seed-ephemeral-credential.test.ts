import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes} from 'node:crypto';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {verifyPassword} from '../src/crypto.ts';

test('ephemeral editor seed input is hashed, omitted from outputs and unrelated fixture environments remain untouched',()=>{
 const root=mkdtempSync(join(tmpdir(),'cc-seed-ephemeral-'));
 const secret=randomBytes(32).toString('base64url');
 const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('CC_')));
 try{
  const initial=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','scripts/seed-manufacturing-review.ts',root],{env,stdio:'ignore',timeout:45000});
  assert.equal(initial.status,0,'Owned synthetic seeder must succeed');
  const child=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','scripts/seed-ephemeral-editor.ts',root],{env:{...env,CC_TEST_EDITOR_PASSWORD:secret},encoding:'utf8',timeout:45000});
  assert.equal(child.status,0,'Owned ephemeral credential helper must succeed');
  assert.equal((child.stdout+child.stderr).includes(secret),false,'No ephemeral plaintext in seed output');
  assert.equal(Object.hasOwn(env,'CC_TEST_EDITOR_PASSWORD'),false);
  for(const path of ['.env','verification.json','data/app.db']) assert.equal(readFileSync(join(root,path)).includes(Buffer.from(secret)),false,'No plaintext in fixture files');
  const db=new DatabaseSync(join(root,'data/app.db'),{readOnly:true});
  try{
   const row=db.prepare('SELECT password_hash FROM users WHERE username=?').get('manufacturing_admin') as {password_hash:string};
   assert.equal(verifyPassword(secret,row.password_hash),true,'Generated credential authenticates against hash');
   assert.equal(verifyPassword(randomBytes(32).toString('base64url'),row.password_hash),false);
   const sessions=db.prepare('SELECT count(*) AS n FROM sessions WHERE user_id=(SELECT id FROM users WHERE username=?)').get('manufacturing_admin') as {n:number};
   assert.equal(sessions.n,0,'Old fixture editor sessions are revoked');
  }finally{db.close();}
 }finally{rmSync(root,{recursive:true,force:true});}
});
