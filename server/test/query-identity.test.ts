import assert from "node:assert/strict";
import { test } from "node:test";
import { queryInteractionIdentity } from "../../web/src/visuals/query-identity.ts";
import type { FilterDef } from "../../shared/types.ts";
const f: FilterDef={id:"nav_reader_test",field:{table:"sales_orders",column:"department_id"},op:"eq",values:[1]};
test("published browser query identity changes when inherited/user scope changes",()=>{
  const before=queryInteractionIdentity("published",[],[],[]);
  assert.notEqual(queryInteractionIdentity("published",[f],[],[]),before);
  assert.notEqual(queryInteractionIdentity("published",[{...f,values:[2]}],[],[]),queryInteractionIdentity("published",[f],[],[]));
  assert.equal(queryInteractionIdentity("published",[],[],[]),before);
});
test("draft browser query identity includes page, reader, slicer and drill context",()=>{
  const base=queryInteractionIdentity("draft",[],[],[]);
  assert.notEqual(queryInteractionIdentity("draft",[],[f],[]),base);
  assert.notEqual(queryInteractionIdentity("draft",[],[],[f]),base);
  assert.notEqual(queryInteractionIdentity("draft",[],[],[],1),base);
});
