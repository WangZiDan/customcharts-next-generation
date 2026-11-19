import assert from "node:assert/strict";
import { test } from "node:test";
import { resolveRowDrillthrough } from "../../shared/drillthrough.ts";
import { scopedVisual, type EffectiveAccess } from "../../shared/access.ts";
import { useEditor, removeItem, removeTable } from "../../web/src/editor/store.ts";
import type { ModelDoc, Visual, Cell } from "../../shared/types.ts";
const model: ModelDoc = { tables: ["source", "target"].map(id => ({ id, schema: "", name: id, kind: "table", x: 0, y: 0, columns: [{ name: "id", dbType: "int", dataType: "number", nullable: true }] })), relationships: [], measures: [] };
function visual(): Visual { return { id: "v", type: "table", x: 0, y: 0, w: 100, h: 100, z: 1, format: {}, filters: [], wells: { rows: [{ id: "key", kind: "column", field: { table: "source", column: "id" } }] }, rowLink: { pageId: "details", carry: [{ itemId: "key", target: { table: "target", column: "id" } }] } }; }
const fields = [{ itemId: "key" }];
function load() { useEditor.setState({ pageId: "page", model: structuredClone(model), doc: { pages: [{ id: "page", name: "Page", width: 100, height: 100, filters: [], visuals: [visual()] }], filters: [], theme: { mode: "light", palette: "default" } }, past: [], future: [] }); }
test("real null is distinct from missing result fields or values", () => {
  for (const value of [null, 0, false, "record"] as Cell[]) {
    const result = resolveRowDrillthrough(visual(), model, fields, [value]);
    assert.equal(result.ok, true);
    if (result.ok) { assert.equal(result.filters[0]!.op, value === null ? "isNull" : "eq"); assert.deepEqual(result.filters[0]!.values, [value]); }
  }
  assert.equal(resolveRowDrillthrough(visual(), model, [], [7]).ok, false);
  assert.equal(resolveRowDrillthrough(visual(), model, fields, []).ok, false);
});
test("an actual empty row cell is a textual membership value, never an unfiltered numeric mapping", () => {
  assert.equal(resolveRowDrillthrough(visual(), model, fields, [""]).ok, false);
  const textModel = structuredClone(model);
  textModel.tables[1]!.columns[0]!.dataType = "string";
  const result = resolveRowDrillthrough(visual(), textModel, fields, [""]);
  assert.ok(result.ok); assert.equal(result.filters[0]!.op, "in"); assert.deepEqual(result.filters[0]!.values, [""]);
});
test("removing bound field blocks navigation even with stale query results; undo restores it", () => {
  load(); removeItem("v", "rows", "key");
  let state = useEditor.getState();
  assert.equal(state.doc.pages[0]!.visuals[0]!.rowLink!.carry.length, 1);
  assert.equal(resolveRowDrillthrough(state.doc.pages[0]!.visuals[0]!, state.model, fields, [7]).ok, false);
  state.undo(); state = useEditor.getState();
  assert.equal(resolveRowDrillthrough(state.doc.pages[0]!.visuals[0]!, state.model, fields, [7]).ok, true);
});
test("removing either source or destination table blocks navigation", () => {
  for (const table of ["source", "target"]) {
    load(); removeTable(table); const state = useEditor.getState();
    assert.equal(resolveRowDrillthrough(state.doc.pages[0]!.visuals[0]!, state.model, fields, [7]).ok, false);
  }
});
test("partial mapping cannot produce partial or unfiltered navigation", () => {
  const v = visual(); v.rowLink!.carry.push({ itemId: "missing", target: { table: "target", column: "id" } });
  assert.equal(resolveRowDrillthrough(v, model, fields, [7]).ok, false);
  const missingTarget = visual(); missingTarget.rowLink!.carry[0]!.target.column = "removed";
  assert.equal(resolveRowDrillthrough(missingTarget, model, fields, [7]).ok, false);
});
test("explicit no-carry page navigation remains available", () => {
  const v = visual(); v.rowLink!.carry = [];
  assert.deepEqual(resolveRowDrillthrough(v, model, [], []), { ok: true, filters: [] });
});

const access: EffectiveAccess = { actions: ["view"], pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [], managed: true };
test("permission scoping removes entire row link when any required mapping is permission-hidden", () => {
  const v = visual();
  v.wells.rows!.push({ id: "other", kind: "column", field: { table: "target", column: "id" } });
  for (const denied of [{ table: "source", column: "id" }, { table: "target", column: "id" }]) {
    const result = scopedVisual(v, model, { ...access, deniedFields: [denied] });
    assert.ok(result); assert.equal(result.rowLink, undefined);
  }
  const partial = visual();
  partial.rowLink!.carry.push({ itemId: "missing", target: { table: "target", column: "id" } });
  const repairable = scopedVisual(partial, model, access)!;
  assert.deepEqual(repairable.rowLink, partial.rowLink);
  assert.equal(resolveRowDrillthrough(repairable, model, fields, [7]).ok, false);
  assert.equal(partial.rowLink!.carry.length, 2, "source document is not mutated");
});
test("scoping preserves valid mapped links and explicitly empty carry", () => {
  const v = visual();
  assert.deepEqual(scopedVisual(v, model, access)!.rowLink, v.rowLink);
  v.rowLink!.carry = [];
  assert.deepEqual(scopedVisual(v, model, access)!.rowLink, v.rowLink);
});

test("partial permission filtering cannot leave only the permitted carry mappings", () => {
  const v = visual();
  v.wells.rows!.push({ id: "second", kind: "column", field: { table: "target", column: "id" } });
  v.rowLink!.carry.push({ itemId: "second", target: { table: "target", column: "id" } });
  const scoped = scopedVisual(v, model, { ...access, deniedFields: [{ table: "source", column: "id" }] })!;
  assert.deepEqual(scoped.wells.rows!.map(i => i.id), ["second"]);
  assert.equal(scoped.rowLink, undefined);
});
