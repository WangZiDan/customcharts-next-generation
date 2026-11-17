import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { ModelTable, Relationship } from '../../shared/types.ts';
import { relationshipNavigation } from '../../web/src/editor/model-relationship-navigation.ts';
const tables: ModelTable[] = [{ id:'sales',schema:'main',name:'sales_orders',label:'销售订单',kind:'table',columns:[],x:0,y:0 },{ id:'customer',schema:'crm',name:'customers',label:'客户',kind:'table',columns:[],x:0,y:0 }];
const rel: Relationship = { id:'r',fromTable:'sales',fromColumn:'customer_id',fromCard:'many',toTable:'customer',toColumn:'id',toCard:'one',active:true };
test('relationship search matches labels, physical names, fields, status and authored cardinality without mutation', () => {
  const snapshot=JSON.stringify({tables,rel});
  for (const query of ['销售 客户',' MAIN.SALES_ORDERS customer_id ','多对一 已启用','crm.customers']) assert.equal(relationshipNavigation(tables,[rel],query).length,1);
  assert.equal(relationshipNavigation(tables,[rel],'未启用').length,0);
  assert.equal(relationshipNavigation(tables,[rel],'missing').length,0);
  assert.equal(JSON.stringify({tables,rel}),snapshot);
});
test('inactive and broken-endpoint relationships remain discoverable without pretending they can be configured',()=>{
  const inactive={...rel,id:'inactive',active:false};
  const broken={...rel,id:'broken',toTable:'missing'};
  assert.equal(relationshipNavigation(tables,[rel,inactive],'未启用')[0].rel.id,'inactive');
  const rows=relationshipNavigation(tables,[rel,inactive,broken],'');
  assert.deepEqual(rows.map(row=>row.rel.id),['r','inactive','broken']);
  assert.equal(rows[2].available,false);
  assert.equal(rows[2].toLabel,'missing.id');
  assert.deepEqual(relationshipNavigation([],[],''),[]);
});
