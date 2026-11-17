import { test } from "node:test";
import assert from "node:assert/strict";
import { designableReports, selectCatalog } from "../../web/src/next/catalog.ts";
import type { ReportSummary } from "../../shared/types.ts";
const report = (id:string, permissions:ReportSummary["permissions"], publishedAt:string|null, dirty:boolean):ReportSummary => ({
 id,name:id,datasourceId:"s",datasourceName:"销售来源",datasourceKind:"postgres",updatedAt:`2026-11-${id === "A" ? "01" : "02"}T00:00:00Z`,
 publishedAt,dirty,visibility:"users",pageCount:2,visualCount:3,permissions
});
const rows=[report("A",["design"],null,false),report("B",["publish"],"2026-11-01",true),report("C",["view"],"2026-11-01",false)];
test("Next studio excludes view-only assets for ordinary users while retaining publisher preview",()=>{
 assert.deepEqual(designableReports(rows,false).map(r=>r.id),["A","B"]);
 assert.equal(designableReports(rows,true).length,3);
});
test("Next catalog real metadata filters are combined without mutating the collection",()=>{
 assert.deepEqual(selectCatalog(rows,"销售","changed","recent").map(r=>r.id),["B"]);
 assert.deepEqual(selectCatalog(rows,"a","draft","name").map(r=>r.id),["A"]);
 assert.equal(selectCatalog(rows,"not found","all","recent").length,0);
 assert.deepEqual(rows.map(r=>r.id),["A","B","C"]);
});
