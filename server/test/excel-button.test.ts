import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { inflateRawSync } from 'node:zlib';
import vm from 'node:vm';
import { transformWithOxc } from 'vite';
import * as react from 'react';
import * as xlsx from '../../shared/xlsx.ts';
import * as sharedVisuals from '../../shared/visuals.ts';
import * as identity from '../../web/src/visuals/query-identity.ts';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { seedManufacturingDb } from '../../scripts/seed-manufacturing-db.ts';
import { openDriver } from '../src/db/drivers.ts';
import { parseConnString } from '../src/db/connstring.ts';
import { SqliteStore } from '../src/store.ts';
import { AccessStore } from '../src/access.ts';
import { HttpError, registerRoutes } from '../src/routes.ts';
import { sha256 } from '../src/crypto.ts';
import { clearQueryCache } from '../src/engine/run.ts';
import { externalLink } from '../../shared/external-link.ts';
import { isButtonAction, resolveButtonAction } from '../../shared/button-action.ts';
import { scopedDoc } from '../../shared/access.ts';
import type { ModelDoc, Visual, FilterDef } from '../../shared/types.ts';

async function moduleFrom(path: string, imports: Record<string, unknown>) {
  const source = await transformWithOxc(readFileSync(new URL(path, import.meta.url), 'utf8'), path, { jsx: { runtime: 'automatic' } });
  const names = [...source.code.matchAll(/export (?:async )?(?:function|const|class) (\w+)/g)].map(m => m[1]);
  const compiled = source.code.replace(/import\((["'])([^"']+)\1\)/g, (_all, _quote, name) => 'Promise.resolve(require(' + JSON.stringify(name) + '))').replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g, (_all, bindings, name) => `const {${bindings.replace(/\bas\b/g, ':')}} = require(${JSON.stringify(name)});`).replace(/\bexport (?=(?:async )?(?:function|const|class))/g, '') + `\nObject.assign(exports, {${names.join(',')}});`;
  const exports: any = {};
  vm.runInNewContext(compiled, { exports, require: (name: string) => { assert.ok(imports[name], 'unexpected test import ' + name); return imports[name]; } });
  return exports;
}
function sheetXml(bytes: Uint8Array): string {
  const buffer = Buffer.from(bytes); let i = 0;
  while (buffer.readUInt32LE(i) === 0x04034b50) {
    const length = buffer.readUInt32LE(i + 18), nameLength = buffer.readUInt16LE(i + 26), extra = buffer.readUInt16LE(i + 28);
    const name = buffer.subarray(i + 30, i + 30 + nameLength).toString();
    const start = i + 30 + nameLength + extra, data = buffer.subarray(start, start + length);
    if (name === 'xl/worksheets/sheet1.xml') return (buffer.readUInt16LE(i + 8) === 8 ? inflateRawSync(data) : data).toString();
    i = start + length;
  }
  throw new Error('Missing workbook sheet');
}
const common = { x: 0, y: 0, w: 400, h: 300, z: 0, filters: [], format: {} };
const table: Visual = { ...common, id: 'orders', type: 'table', filters: [{ id: 'own', field: { table: 'sales_orders', column: 'id' }, op: 'lte', values: [2000] }], wells: { columns: ['id', 'department_id'].map((column, i) => ({ id: 'c' + i, kind: 'column', field: { table: 'sales_orders', column }, label: i ? 'Department' : '=Order <ID>' })) } };
const button: Visual = { ...common, id: 'download', type: 'actionButton', wells: {}, buttonAction: { kind: 'exportExcel', label: '导出订单', targetVisualId: table.id } };
const selected: FilterDef = { id: 'nav', field: { table: 'sales_orders', column: 'department_id' }, op: 'eq', values: [1] };

test('Excel button reuses actual target query, real filtered SQLite workbook, permission and response guards', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cc-excel-button-')); const old = process.env.CC_EXTERNAL_SQLITE_DIR; process.env.CC_EXTERNAL_SQLITE_DIR = root;
  seedManufacturingDb(join(root, 'fixture.sqlite'));
  const driver = await openDriver(parseConnString('sqlite', 'fixture.sqlite'));
  const app = Fastify(), store = new SqliteStore(':memory:'), acl = new AccessStore(':memory:');
  try {
    const tables = await driver.listTables(), cols = await driver.listColumns(tables);
    const model: ModelDoc = { tables: tables.map(t => ({ ...t, id: t.name, x: 0, y: 0, columns: cols['main.' + t.name]! })), measures: [], relationships: [] };
    const doc = { theme: { mode: 'light' as const, palette: 'default' }, filters: [], pages: [{ id: 'p', name: 'Orders', width: 1000, height: 700, filters: [], visuals: [table, button] }] };
    const user = store.createUser({ username: 'synthetic', displayName: 'Synthetic', role: 'editor', passwordHash: '' });
    store.createSession(sha256('excel-token'), user.id, new Date(Date.now() + 300000).toISOString());
    store.saveDataSource({ id: root, name: 'Synthetic', kind: 'sqlite', database: 'fixture.sqlite', secretEnc: null, mode: 'fields', createdAt: '', updatedAt: '' });
    store.saveReport({ id: 'r', name: 'Excel test', datasourceId: root, model, doc, rev: 1, updatedAt: '', createdBy: user.id, published: null, publishedRev: null, publishedAt: null, visibility: 'all', viewerIds: [], allowExport: false });
    const grant = { id: 'g', subject: 'user' as const, subjectId: user.id, actions: ['view', 'design', 'publish', 'export'] as const, pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [] };
    const grantWith = (patch: object = {}) => acl.savePolicy({ reportId: 'r', revision: acl.policy('r')?.revision ?? 0, enabled: true, grants: [{ ...grant, actions: [...grant.actions], ...patch }] });
    grantWith(); await app.register(cookie); app.setErrorHandler((e, _q, r) => r.status(e instanceof HttpError ? e.status : 500).send({ error: e instanceof Error ? e.message : 'error' }));
    registerRoutes(app, { store, accessStore: acl, driverFor: async () => driver });
    const request = (method: 'POST'|'GET'|'PUT', url: string, payload?: any) => app.inject({ method, url, cookies: { cc_session: 'excel-token' }, payload });
    assert.equal((await request('PUT', '/api/reports/r', { model, doc })).statusCode, 200);
    assert.deepEqual((await request('GET', '/api/reports/r')).json().doc.pages[0].visuals[1].buttonAction, button.buttonAction);
    assert.equal((await request('POST', '/api/reports/r/publish', {})).statusCode, 200); store.updateUser(user.id, { role: 'viewer' });
    const calls: any[] = [], downloads: Uint8Array[] = [], notifications: unknown[] = [];
    const api = { query: async (payload: any) => { calls.push(payload); const r = await request('POST', '/api/query', payload); if (r.statusCode !== 200) throw new Error('HTTP ' + r.statusCode); return r.json(); } };
    const hostFns = await moduleFrom('../../web/src/visuals/host.tsx', { react, '../../../shared/visuals.ts': sharedVisuals, './query-identity.ts': identity, '../api.ts': { api } });
    const context = await moduleFrom('../../web/src/export/button-excel.ts', { '../visuals/host.tsx': hostFns });
    const excel = await moduleFrom('../../web/src/export/excel.ts', { './button-excel.ts': context, '../../../shared/xlsx.ts': xlsx, '../api.ts': { api }, '../ui.tsx': { toast: (...args: unknown[]) => notifications.push(args) }, '../visuals/host.tsx': hostFns, './download.ts': { download: (bytes: Uint8Array) => downloads.push(bytes), safeFileName: (name: string) => name, stamp: () => 'synthetic' } });
    const host = { mode: 'published', editable: false, canExport: true, reportId: 'r', pageId: 'p', model, reportFilters: [selected], pageFilters: [], extraFor: (id: string) => { assert.equal(id, table.id); return [{ ...selected, id: 'slicer' }]; }, drillOf: (id: string) => { assert.equal(id, table.id); return null; }, exportTable: (id: string) => id === table.id ? table : undefined };
    await excel.exportTableButton(host, table.id, () => true);
    assert.equal(calls.length, 1); assert.equal(calls[0].exportRows, true); assert.equal(calls[0].mode, 'published'); assert.equal(calls[0].visualId, table.id); assert.equal(calls[0].extra.length, 2);
    const sql = await driver.query('SELECT id,department_id FROM sales_orders WHERE department_id=1 AND id<=2000 ORDER BY id'); assert.ok(sql.rows.length > 0 && sql.rows.length < 991);
    const xml = sheetXml(downloads[0]!); assert.equal((xml.match(/<row /g) ?? []).length, sql.rows.length + 1); assert.ok(xml.includes('=Order &lt;ID&gt;')); assert.ok(!xml.includes('<f>'));
    const ids = [...xml.matchAll(/<c r="A\d+"[^>]*><v>([^<]+)<\/v><\/c>/g)].map(match => Number(match[1]));
    assert.deepEqual(ids.sort((a, b) => a-b), sql.rows.map(row => Number(row[0])));
    assert.equal(downloads.length, 1);
    for (const bad of [{ ...host, canExport: false }, { ...host, mode: 'draft' }, { ...host, editable: true }, { ...host, exportTable: () => ({ ...table, type: 'matrix' }) }, { ...host, exportTable: () => undefined }]) await assert.rejects(excel.exportTableButton(bad, table.id, () => true));
    assert.equal(calls.length, 1, 'local guards must not submit requests');
    let valid = true; const originalQuery = api.query; api.query = async p => { const result = await originalQuery(p); valid = false; return result; };
    await assert.rejects(excel.exportTableButton(host, table.id, () => valid), /取消下载/); assert.equal(downloads.length, 1); api.query = originalQuery;
    grantWith({ actions: ['view'] }); await assert.rejects(excel.exportTableButton(host, table.id, () => true), /403/); assert.equal(downloads.length, 1);
    grantWith(); clearQueryCache(); const originalDriverQuery = driver.query.bind(driver);
    driver.query = async (...args) => { const result = await originalDriverQuery(...args); grantWith({ actions: ['view'] }); return result; };
    await assert.rejects(excel.exportTableButton(host, table.id, () => true), /409/); assert.equal(downloads.length, 1); driver.query = originalDriverQuery;
    const safe = scopedDoc(doc, model, { actions: ['view', 'export'], pageIds: null, visualIds: ['download'], hiddenBlockIds: [], deniedFields: [], filters: [], managed: true });
    assert.equal(safe.pages[0]!.visuals[0]!.buttonAction, undefined);
    assert.equal(isButtonAction({ ...button.buttonAction, targetVisualId: 42 }), false);
    assert.equal(isButtonAction({ ...button.buttonAction, pageId: 'elsewhere' }), false);
  } finally { await app.close(); store.close(); acl.close(); await driver.close(); clearQueryCache(); if (old === undefined) delete process.env.CC_EXTERNAL_SQLITE_DIR; else process.env.CC_EXTERNAL_SQLITE_DIR = old; rmSync(root, { recursive: true, force: true }); }
});


test('Excel control ignores repeated activation while pending and does not request download without permission', async () => {
  let calls = 0, release: (() => void) | undefined;
  const host = { mode: 'published', editable: false, canExport: true, reportId: 'r', pageId: 'p', model: { tables: [], relationships: [], measures: [] }, reportFilters: [], pageFilters: [], extraFor: () => [] };
  const component = await moduleFrom('../../web/src/visuals/ActionButton.tsx', {
    react: { useState: (value: unknown) => [value, () => {}], useRef: (value: unknown) => ({ current: value }), useEffect: () => {} },
    'react/jsx-runtime': { jsx: (type: unknown, props: any) => ({ type, props }), jsxs: (type: unknown, props: any) => ({ type, props }) },
    '../export/button-excel.ts': { buttonExportContext: (h: typeof host) => { if (!h.canExport) throw new Error('denied'); return { key: 'same-context' }; } },
    '../../../shared/external-link.ts': { externalLink }, './ButtonDialog.tsx': {}, 'lucide-react': {}, '../../../shared/button-action.ts': { isButtonAction, resolveButtonAction },
    '../../../shared/page-button-filter.ts': {},
    './host.tsx': { useHost: () => host }, '../ui.tsx': { toast: () => {} },
    '../export/excel.ts': { exportTableButton: async () => { calls++; await new Promise<void>(resolve => { release = resolve; }); } },
  });
  const rendered = component.ActionButton({ visual: button }).props.children[0];
  rendered.props.onClick({ stopPropagation() {} }); rendered.props.onClick({ stopPropagation() {} });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(calls, 1);
  release!(); await new Promise(resolve => setImmediate(resolve));
  rendered.props.onClick({ stopPropagation() {} }); await new Promise(resolve => setImmediate(resolve)); assert.equal(calls, 2);
  release!(); await new Promise(resolve => setImmediate(resolve));
  host.canExport = false;
  const denied = component.ActionButton({ visual: button }).props.children[0];
  assert.equal(denied.props['aria-disabled'], true); denied.props.onClick({ stopPropagation() {} });
  await new Promise(resolve => setImmediate(resolve)); assert.equal(calls, 2);
});
