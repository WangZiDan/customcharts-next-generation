/** Re-key only an owned temporary synthetic UI fixture; never a production data directory. */
import assert from 'node:assert/strict';
import {lstatSync,readFileSync,realpathSync} from 'node:fs';
import {basename,dirname,join,resolve} from 'node:path';
import {tmpdir} from 'node:os';
import {DatabaseSync} from 'node:sqlite';
import {hashPassword} from '../server/src/crypto.ts';

const password=process.env.CC_TEST_EDITOR_PASSWORD;
delete process.env.CC_TEST_EDITOR_PASSWORD;
assert.ok(password && password.length>=24 && password.length<=1024,'Ephemeral seed credential required');
const root=resolve(process.argv[2]??'');
assert.equal(dirname(root),realpathSync(tmpdir()),'Only owned immediate temporary fixtures are supported');
assert.match(basename(root),/^(customcharts-ui-owned-|cc-seed-ephemeral-)/);
assert.equal(lstatSync(root).isSymbolicLink(),false);
assert.equal(realpathSync(root),root);
const verification=JSON.parse(readFileSync(join(root,'verification.json'),'utf8'));
assert.equal(verification.synthetic,true);assert.equal(verification.reportId,'r_manufacturing_review');
const database=join(root,'data','app.db');
assert.equal(realpathSync(database),database);
const db=new DatabaseSync(database);
try{
 const user=db.prepare('SELECT id,role FROM users WHERE username=?').get('manufacturing_admin') as {id:string;role:string}|undefined;
 assert.ok(user?.id && user.role==='editor','Owned seed editor missing');
 db.exec('BEGIN');
 try{
  db.prepare('UPDATE users SET password_hash=? WHERE id=?').run(hashPassword(password),user.id);
  db.prepare('DELETE FROM sessions WHERE user_id=?').run(user.id);
  db.exec('COMMIT');
 }catch(error){db.exec('ROLLBACK');throw error;}
}finally{db.close();}
