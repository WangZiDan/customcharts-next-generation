import {test} from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {mkdtempSync,readFileSync,rmSync,statSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {DatabaseSync} from 'node:sqlite';
import {verifyPassword} from '../src/crypto.ts';

test('manufacturing credentials are fresh per account/run, private, hashed and absent from output/environment',()=>{
 const previous=new Set<string>();
 for(const mode of ['--library-prefs','--pdf']){
  const fixture=mkdtempSync(join(tmpdir(),'cc-credentials-'));
  try{
   const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>!key.startsWith('CC_')));
   const result=spawnSync(process.execPath,['--disable-warning=ExperimentalWarning','scripts/seed-manufacturing-review.ts',mode,fixture],{env,encoding:'utf8',timeout:60000});
   assert.equal(result.status,0,'Synthetic fixture must seed successfully');
   const path=join(fixture,'fixture-credentials.json');
   assert.equal(statSync(path).mode&0o777,0o600);
   const credentials=JSON.parse(readFileSync(path,'utf8')) as Record<string,string>;
   assert.equal(Object.keys(credentials).length,4);
   const db=new DatabaseSync(join(fixture,'data/app.db'),{readOnly:true});
   try{
    for(const [username,password] of Object.entries(credentials)){
     assert.match(password,/^[A-Za-z0-9_-]{43}$/);
     assert.equal(previous.has(password),false,'Every account/run gets a fresh credential');previous.add(password);
     assert.equal((result.stdout+result.stderr).includes(password),false,'No credential in process output');
     for(const file of ['.env','verification.json','data/app.db']) assert.equal(readFileSync(join(fixture,file)).includes(Buffer.from(password)),false,'No plaintext in service environment, evidence or database');
     const row=db.prepare('SELECT password_hash FROM users WHERE username=?').get(username) as {password_hash:string};
     assert.equal(verifyPassword(password,row.password_hash),true,'Generated credential matches the account hash');
    }
   }finally{db.close();}
  }finally{rmSync(fixture,{recursive:true,force:true});}
 }
});
