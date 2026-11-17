import assert from 'node:assert/strict';
import { test } from 'node:test';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isButtonAction, resolveButtonAction } from '../../shared/button-action.ts';
import { scopedDoc, scopedVisual, type EffectiveAccess } from '../../shared/access.ts';
import type { ButtonAction, ModelDoc, Visual, FilterDef } from '../../shared/types.ts';
import { SqliteStore } from '../src/store.ts';
import { AccessStore } from '../src/access.ts';
import { HttpError, registerRoutes } from '../src/routes.ts';
import { sha256 } from '../src/crypto.ts';
import { seedManufacturingDb } from '../../scripts/seed-manufacturing-db.ts';
import { openDriver } from '../src/db/drivers.ts';
import { parseConnString } from '../src/db/connstring.ts';
import { clearQueryCache } from '../src/engine/run.ts';
const source = { table: 'departments', column: 'id' }, target = { table: 'sales_orders', column: 'department_id' };
const action: ButtonAction = { kind: 'navigate', pageId: 'detail', label: '部门详情', icon: 'arrow', carry: [{ source, target }] };
const visual: Visual = { id: 'go', type: 'actionButton', x: 0, y: 0, w: 200, h: 64, z: 1, filters: [], wells: {}, format: {}, buttonAction: action };
const dialogAction: ButtonAction = { kind: 'dialog', label: '查看说明', title: '统计口径', body: '<b>原样文字</b>\nhttps://example.invalid', icon: 'none' };
const dialogVisual: Visual = { ...visual, id: 'dialog', buttonAction: dialogAction };
const filter = (values: FilterDef['values'] = [1]): FilterDef => ({ id: 's', field: source, op: 'in', values });
const model = { tables: [{ id: 'departments', columns: [{ name: 'id', dataType: 'number' }] }, { id: 'sales_orders', columns: [{ name: 'department_id', dataType: 'number' }] }], relationships: [], measures: [] } as unknown as ModelDoc;
const access: EffectiveAccess = { actions: ['view', 'design'], pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [], managed: true };
test('button typed context fails closed for ambiguity, missing fields, wrong types and inaccessible pages', () => {
  const go = (a: ButtonAction = action, context = [filter()], m = model, pages = ['detail']) => resolveButtonAction(a, m, pages, context);
  assert.deepEqual(go(), { ok: true, pageId: 'detail', filters: [{ id: 'button_0', field: target, op: 'eq', values: [1] }] });
  for (const malformed of [null, {}, { ...action, carry: null }, { ...action, carry: [null] }, { ...action, carry: [{}] }, { ...action, label: 42 }, { ...action, kind: 'external' }]) {
    assert.equal(go(malformed as unknown as ButtonAction).ok, false);
    const broken = { ...visual, buttonAction: malformed } as Visual;
    assert.equal(scopedVisual(broken, model, access), null);
    const scoped = scopedDoc({ pages: [{ id: 'source', name: 'Source', visuals: [broken], filters: [], width: 100, height: 100 }], filters: [], theme: { mode: 'light', palette: 'default' } }, model, access);
    assert.equal(scoped.pages[0]!.visuals.length, 0);
  }
  assert.equal(go(action, []).ok, false);
  for (const value of [[null], ['1'], [Infinity], [1, 2], []]) assert.equal(go(action, [filter(value)]).ok, false);
  assert.equal(go(action, [filter(), filter([2])]).ok, false);
  assert.equal(go(action, [{ ...filter(), grain: 'month' }]).ok, false);
  assert.equal(go(action, [{ ...filter(), op: 'gte' }]).ok, false);
  assert.equal(go(action, [filter()], model, []).ok, false);
  assert.equal(go({ ...action, carry: [{ source, target: { ...target, column: 'removed' } }] }).ok, false);
  assert.equal(go({ ...action, carry: [...action.carry, ...action.carry] }).ok, false);
  assert.equal(go({ ...action, carry: [] }, []).ok, true);
  assert.equal(scopedVisual(visual, model, { ...access, deniedFields: [source] }), null);
  assert.equal(scopedVisual(visual, model, { ...access, deniedFields: [target] }), null);
});
test('button real Fastify/SQLite save reopen publish, scoped page and field metadata, destination row isolation', async () => {
  const root = mkdtempSync(join(tmpdir(), 'cc-button-'));
  const old = process.env.CC_EXTERNAL_SQLITE_DIR; process.env.CC_EXTERNAL_SQLITE_DIR = root;
  seedManufacturingDb(join(root, 'fixture.sqlite'));
  const driver = await openDriver(parseConnString('sqlite', 'fixture.sqlite'));
  const store = new SqliteStore(':memory:'), acl = new AccessStore(':memory:'), app = Fastify();
  try {
    const tables = await driver.listTables(), cols = await driver.listColumns(tables), fks = await driver.listForeignKeys();
    const full: ModelDoc = { tables: tables.map(t => ({ ...t, id: t.name, x: 0, y: 0, columns: cols['main.' + t.name]! })), relationships: fks.map((fk, i) => ({ id: String(i), fromTable: fk.table, fromColumn: fk.column, fromCard: 'many', toTable: fk.refTable, toColumn: fk.refColumn, toCard: 'one', active: true })), measures: [] };
    const metric: Visual = { ...visual, id: 'count', type: 'card', positionLocked: true, buttonAction: undefined, wells: { values: [{ id: 'count', kind: 'column', field: { table: 'sales_orders', column: 'id' }, agg: 'countDistinct' }] } };
    const doc = { theme: { mode: 'light' as const, palette: 'default' }, filters: [], pages: [{ id: 'source', name: 'Source', width: 1000, height: 700, filters: [], visuals: [visual, dialogVisual] }, { id: 'detail', name: 'Detail', width: 1000, height: 700, filters: [], visuals: [metric] }] };
    const user = store.createUser({ username: 'synthetic', displayName: 'Synthetic', role: 'editor', passwordHash: '' });
    store.createSession(sha256('button-token'), user.id, new Date(Date.now() + 300000).toISOString());
    store.saveDataSource({ id: 'ds', name: 'Synthetic', kind: 'sqlite', database: 'fixture.sqlite', secretEnc: null, mode: 'fields', createdAt: '', updatedAt: '' });
    store.saveReport({ id: 'r', name: 'Button test', datasourceId: 'ds', model: full, doc, rev: 1, updatedAt: '', createdBy: user.id, published: null, publishedRev: null, publishedAt: null, visibility: 'all', viewerIds: [], allowExport: false });
    const grant = { id: 'g', subject: 'user' as const, subjectId: user.id, actions: ['view', 'design', 'publish'] as const, pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [] };
    const grantWith = (patch: object = {}) => acl.savePolicy({ reportId: 'r', revision: acl.policy('r')?.revision ?? 0, enabled: true, grants: [{ ...grant, actions: [...grant.actions], ...patch }] });
    grantWith();
    await app.register(cookie); app.setErrorHandler((e, _q, r) => r.status(e instanceof HttpError ? e.status : 500).send({ error: e instanceof Error ? e.message : 'error' }));
    registerRoutes(app, { store, accessStore: acl, driverFor: async () => driver });
    const request = (method: 'POST'|'GET'|'PUT', url: string, payload?: any) => app.inject({ method, url, cookies: { cc_session: 'button-token' }, payload });
    const saved = await request('PUT', '/api/reports/r', { model: full, doc }); assert.equal(saved.statusCode, 200, saved.body);
    const reopen = await request('GET', '/api/reports/r'); assert.deepEqual(reopen.json().doc.pages[0].visuals[0].buttonAction, action); assert.deepEqual(reopen.json().doc.pages[0].visuals[1].buttonAction, dialogAction);
    assert.equal(reopen.json().doc.pages[1].visuals[0].positionLocked, true, 'position lock survives authenticated save/reopen');
    const publish = await request('POST', '/api/reports/r/publish', {}); assert.equal(publish.statusCode, 200, publish.body);
    store.updateUser(user.id, { role: 'viewer' });
    const published = await request('GET', '/api/reports/r/published'); assert.equal(published.statusCode, 200, published.body);
    assert.deepEqual(published.json().doc.pages[0].visuals[0].buttonAction, action); assert.deepEqual(published.json().doc.pages[0].visuals[1].buttonAction, dialogAction);
    assert.equal(published.json().doc.pages[1].visuals[0].positionLocked, true, 'position lock survives publication without changing query access');
    const resolved = resolveButtonAction(action, full, ['source', 'detail'], [filter()]); assert.ok(resolved.ok);
    const query = (extra: FilterDef[]) => request('POST', '/api/query', { mode: 'published', reportId: 'r', pageId: 'detail', visualId: 'count', extra });
    const result = await query(resolved.filters); assert.equal(result.statusCode, 200, result.body); assert.equal(result.json().main.rows[0][0], 991);
    grantWith({ filters: [{ id: 'acl', field: target, op: 'eq', values: [2] }] });
    const restricted = await query(resolved.filters); assert.equal(restricted.statusCode, 200, restricted.body); assert.equal(restricted.json().main.rows[0][0], 0);
    grantWith({ pageIds: ['source'] });
    const hiddenPage = await request('GET', '/api/reports/r/published'); assert.equal(hiddenPage.json().doc.pages.length, 1); assert.equal(hiddenPage.json().doc.pages[0].visuals[0].buttonAction, undefined);
    assert.equal((await query(resolved.filters)).statusCode, 404);
    grantWith({ deniedFields: [source] });
    const hiddenField = await request('GET', '/api/reports/r/published'); assert.equal(hiddenField.json().doc.pages[0].visuals.length, 1); assert.deepEqual(hiddenField.json().doc.pages[0].visuals[0].buttonAction, dialogAction);
    grantWith({ visualIds: ['go', 'count'] });
    const hiddenDialog = await request('GET', '/api/reports/r/published'); assert.deepEqual(hiddenDialog.json().doc.pages[0].visuals.map((v: Visual) => v.id), ['go']);
    grantWith({ deniedFields: [target] });
    const blocked = await query(resolved.filters); assert.notEqual(blocked.statusCode, 200); assert.equal(blocked.json().main, undefined);
  } finally { await app.close(); store.close(); acl.close(); await driver.close(); clearQueryCache(); if (old === undefined) delete process.env.CC_EXTERNAL_SQLITE_DIR; else process.env.CC_EXTERNAL_SQLITE_DIR = old; rmSync(root, { recursive: true, force: true }); }
});

test('button native semantic control only navigates validated reader/preview context, never editor mode', async () => {
  const { readFileSync } = await import('node:fs');
  const { transformWithOxc } = await import('vite');
  const vm = await import('node:vm');
  const sourceText = readFileSync(new URL('../../web/src/visuals/ActionButton.tsx', import.meta.url), 'utf8');
  const transformed = await transformWithOxc(sourceText, 'ActionButton.tsx', { jsx: { runtime: 'automatic' } });
  const compiled = transformed.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g, (_all, bindings, name) => `const {${bindings.replace(/\bas\b/g, ':')}} = require(${JSON.stringify(name)});`).replace('export function ActionButton', 'function ActionButton') + '\nexports.ActionButton = ActionButton;';
  const { isButtonAction } = await import('../../shared/button-action.ts');
  const nav: unknown[] = [], notices: string[] = [];
  const host = { editable: false, model, pageIds: ['detail'], reportFilters: [], pageFilters: [], extraFor: () => [filter()], gotoPage: (...args: unknown[]) => nav.push(args) };
  const exports: any = {};
  vm.runInNewContext(compiled, { exports, require: (name: string) => {
    if (name === 'react') return { useState: () => [null, () => {}], useRef: (current: unknown) => ({ current }), useEffect: () => {} };
    if (name === 'react/jsx-runtime') return { jsx: (type: any, props: any) => ({ type, props }), jsxs: (type: any, props: any) => ({ type, props }) };
    if (name.includes('button-action')) return { isButtonAction, resolveButtonAction };
    if (name === './host.tsx') return { useHost: () => host };
    if (name === '../ui.tsx') return { toast: (message: string) => notices.push(message) };
    return {};
  } });
  const render = () => exports.ActionButton({ visual }).props.children[0];
  assert.equal(render().type, 'button'); assert.equal(render().props.type, 'button');
  render().props.onClick({ stopPropagation() {} }); assert.equal(nav.length, 1);
  assert.deepEqual(nav[0], ['detail', [{ id: 'button_0', field: target, op: 'eq', values: [1] }]]);
  host.editable = true; render().props.onClick({ ctrlKey: true, stopPropagation() {} }); assert.equal(nav.length, 1);
  host.editable = false; host.extraFor = () => []; assert.equal(render().props['aria-disabled'], true);
  render().props.onClick({ stopPropagation() {} }); assert.equal(nav.length, 1); assert.equal(notices.length, 1);
});


test('dialog action validates plain-text limits and cannot be interpreted as navigation', () => {
  assert.equal(isButtonAction(dialogAction), true);
  assert.equal(resolveButtonAction(dialogAction, model, ['detail'], [filter()]).ok, false);
  for (const patch of [{ body: 1 }, { body: 'x'.repeat(6001) }, { title: 'x'.repeat(121) }, { pageId: 'detail' }, { carry: [] }]) {
    assert.equal(isButtonAction({ ...dialogAction, ...patch }), false);
    assert.equal(scopedVisual({ ...dialogVisual, buttonAction: { ...dialogAction, ...patch } as ButtonAction }, model, access), null);
  }
  assert.equal(isButtonAction({ ...dialogAction, title: '' }), true);
  assert.equal(isButtonAction({ ...dialogAction, title: ' ' }), true);
  assert.deepEqual(scopedVisual(dialogVisual, model, access), dialogVisual);
  assert.equal(scopedVisual(dialogVisual, model, { ...access, visualIds: ['go'] }), null);
});

test('dialog SSR escapes authored text and keeps native dialog title, close button and report theme', async () => {
  const { readFileSync } = await import('node:fs');
  const { transformWithOxc } = await import('vite');
  const vm = await import('node:vm');
  const jsx = await import('react/jsx-runtime');
  const react = await import('react');
  const { renderToStaticMarkup } = await import('react-dom/server');
  const { themeOf } = await import('../../web/src/visuals/theme.ts');
  const transformed = await transformWithOxc(readFileSync(new URL('../../web/src/visuals/ButtonDialog.tsx', import.meta.url), 'utf8'), 'ButtonDialog.tsx', { jsx: { runtime: 'automatic' } });
  const compiled = transformed.code.replace(/^import [^;]+\.css[\"'];$/gm, '').replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g, (_all, bindings, name) => `const {${bindings.replace(/\bas\b/g, ':')}} = require(${JSON.stringify(name)});`).replace('export function ButtonDialog', 'function ButtonDialog') + '\nexports.ButtonDialog = ButtonDialog;';
  const exports: any = {};
  let target: unknown;
  const overlay = { synthetic: true }, body = { syntheticBody: true };
  vm.runInNewContext(compiled, { exports, document: { body, fullscreenElement: null }, require: (name: string) => name === 'react/jsx-runtime' ? jsx : name === 'react' ? react : name === 'react-dom' ? { createPortal: (node: unknown, destination: unknown) => { target = destination; return node; } } : {} });
  const render = (mode: 'dark' | 'light', textAction = dialogAction) => renderToStaticMarkup(jsx.jsx(exports.ButtonDialog, { action: textAction, trigger: { closest: () => overlay }, theme: themeOf({ mode, palette: 'default' }), onClose: () => {} }));
  const html = render('dark');
  assert.equal(target, overlay); assert.match(html, /<dialog/); assert.match(html, /aria-labelledby=/); assert.match(html, /统计口径/);
  assert.match(html, /&lt;b&gt;原样文字&lt;\/b&gt;/); assert.ok(!html.includes('<b>')); assert.ok(!html.includes('<a ')); assert.match(html, /<button[^>]*>关闭<\/button>/);
  assert.notEqual(html, render('light'));
  assert.match(render('light', { ...dialogAction, title: '' }), />说明<\/h2>/);
});
