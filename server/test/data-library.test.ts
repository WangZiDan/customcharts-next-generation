import assert from "node:assert/strict";
import { test } from "node:test";
import type { ModelDoc } from "../../shared/types.ts";
import { outlineModel } from "../../shared/data-library.ts";
import { effectiveAccess, scopedModel } from "../../shared/access.ts";

const model: ModelDoc = {
  tables: [{id:"orders",name:"orders",label:"订单",schema:"public",kind:"table",x:0,y:0,columns:[
    {name:"amount",label:"金额",dbType:"numeric",dataType:"number",nullable:false},
    {name:"cost",label:"成本",dbType:"numeric",dataType:"number",nullable:false},
    {name:"token",label:"不展示",dbType:"text",dataType:"string",nullable:false,hidden:true},
  ]}],
  relationships: [],
  measures: [
    {id:"total",name:"总收入",table:"orders",expr:{t:"agg",agg:"sum",field:{table:"orders",column:"amount"}}},
    {id:"profit",name:"利润",table:"orders",expr:{t:"op",op:"-",a:{t:"agg",agg:"sum",field:{table:"orders",column:"amount"}},b:{t:"agg",agg:"sum",field:{table:"orders",column:"cost"}}}},
    {id:"visible",name:"技术字段计数",table:"orders",expr:{t:"agg",agg:"count",field:{table:"orders",column:"token"}}},
  ],
};

test("library shows real display names and expression, but not hidden fields", () => {
  const summary = outlineModel(model);
  assert.deepEqual(summary.tables[0]?.fields.map(v=>v.name),["金额","成本"]);
  assert.deepEqual(summary.measures.map(v=>[v.name,v.expression]),[["总收入","求和(订单.金额)"],["利润","(求和(订单.金额) - 求和(订单.成本))"]]);
});

test("library must operate on scoped model and omit a dependent restricted measure", () => {
  const access = effectiveAccess("reader",false,[],{
    reportId:"sample",enabled:true,revision:0,grants:[{id:"grant",subject:"user",subjectId:"reader",actions:["design"],
      pageIds:null,visualIds:null,deniedFields:[{table:"orders",column:"cost"}],hiddenBlockIds:[],filters:[]}],
  },false,false);
  const summary = outlineModel(scopedModel(model,access));
  assert.deepEqual(summary.tables[0]?.fields.map(v=>v.name),["金额"]);
  assert.deepEqual(summary.measures.map(v=>v.name),["总收入"]);
});

import Fastify from "fastify";
import cookie from "@fastify/cookie";
import { AccessStore } from "../src/access.ts";
import { SqliteStore, type StoredReport } from "../src/store.ts";
import { TextileStore } from "../src/textile/store.ts";
import { HttpError, registerRoutes } from "../src/routes.ts";
import { newToken, sha256 } from "../src/crypto.ts";

test("catalog and editor share revision checks; viewers cannot author metrics; published model stays stable", async () => {
  const app=Fastify(), store=new SqliteStore(":memory:"), access=new AccessStore(":memory:"), business=new TextileStore(":memory:");
  try {
    await app.register(cookie);
    app.setErrorHandler((e,_req,reply)=>reply.status(e instanceof HttpError?e.status:500).send({error:e instanceof Error?e.message:"error"}));
    const sample: StoredReport={id:"catalog-test",name:"模型",datasourceId:"builtin_textile",model,rev:1,updatedAt:"2026-01-01T00:00:00.000Z",createdBy:null,
      published:null,publishedRev:null,publishedAt:null,visibility:"all",viewerIds:[],allowExport:false,
      doc:{pages:[{id:"p",name:"page",width:1000,height:600,visuals:[],filters:[]}],filters:[],theme:{mode:"light",palette:"default"}}};
    sample.published={name:sample.name,model:structuredClone(model),doc:structuredClone(sample.doc)};
    sample.publishedRev=1;
    store.saveReport(sample);
    const connect=(role:"editor"|"viewer")=>{
      const t=newToken();
      const u=store.createUser({username:t,displayName:"人工夹具",role,passwordHash:""});
      store.createSession(sha256(t),u.id,new Date(Date.now()+60_000).toISOString());
      return {cc_session:t};
    };
    const editor=connect("editor"), viewer=connect("viewer");
    registerRoutes(app,{store,accessStore:access,textileStore:business});
    await app.ready();
    const endpoint="/api/data-library/catalog-test/measures";
    const metric={revision:1,name:"销售金额",left:{table:"orders",column:"amount",agg:"sum"}};
    assert.equal((await app.inject({url:"/api/data-library"})).statusCode,401);
    assert.deepEqual((await app.inject({url:"/api/data-library",cookies:viewer})).json().models,[]);
    assert.equal((await app.inject({method:"POST",url:endpoint,cookies:viewer,payload:metric})).statusCode,403);
    const created=await app.inject({method:"POST",url:endpoint,cookies:editor,payload:metric});
    assert.equal(created.statusCode,201,created.body);
    assert.equal(store.getReport(sample.id)?.published?.model.measures.length,model.measures.length);
    assert.equal(store.getReport(sample.id)?.model.measures.length,model.measures.length+1);
    assert.equal((await app.inject({method:"POST",url:endpoint,cookies:editor,payload:{...metric,name:"并发修改"}})).statusCode,409);
    assert.equal((await app.inject({method:"PUT",url:"/api/reports/catalog-test",cookies:editor,payload:{revision:1,name:"旧编辑器"}})).statusCode,409);
    assert.equal((await app.inject({method:"PUT",url:"/api/reports/catalog-test",cookies:editor,payload:{revision:2,name:"新编辑器"}})).statusCode,200);
    const read=await app.inject({url:"/api/data-library",cookies:editor});
    assert.equal(read.json().models[0].measures.at(-1).name,"销售金额");
    assert.ok(!("databasePassword" in read.json().models[0]));
  } finally {await app.close();business.close();access.close();store.close();}
});
