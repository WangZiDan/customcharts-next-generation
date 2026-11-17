import assert from 'node:assert/strict';
import { test } from 'node:test';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { isButtonAction, resolveButtonAction } from '../../shared/button-action.ts';
import { scopedVisual, type EffectiveAccess } from '../../shared/access.ts';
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
const dialogAction: ButtonAction = { kind: 'externalLink', label: '查看帮助', url: 'https://docs.example.invalid/guide' };
const dialogVisual: Visual = { ...visual, id: 'dialog', buttonAction: dialogAction };
const filter = (values: FilterDef['values'] = [1]): FilterDef => ({ id: 's', field: source, op: 'in', values });
const model = { tables: [{ id: 'departments', columns: [{ name: 'id', dataType: 'number' }] }, { id: 'sales_orders', columns: [{ name: 'department_id', dataType: 'number' }] }], relationships: [], measures: [] } as unknown as ModelDoc;
const access: EffectiveAccess = { actions: ['view', 'design'], pageIds: null, visualIds: null, hiddenBlockIds: [], deniedFields: [], filters: [], managed: true };
test('static link real Fastify/SQLite save reopen publish, scoped page and field metadata, destination row isolation', async () => {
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

import { externalLink } from '../../shared/external-link.ts';
test('static external links reject unsafe schemes, credentials, IP and local literals, parameters and substitution', () => {
 assert.deepEqual(externalLink('https://docs.example.invalid/guide'),{href:'https://docs.example.invalid/guide',hostname:'docs.example.invalid'});
 for(const value of [null,{},'',' http://x.com','http://example.com','javascript:alert(1)','data:text/html,bad','//example.com','https://user:pass@example.com','https://127.0.0.1','https://2130706433','https://0x7f000001','https://[::1]','https://localhost','https://app.local','https://metadata.google.internal','https://app.home.arpa','https://example.com:443','https://example.com?CustomerId=1','https://example.com/#abc','https://example.com/${field}','https://example.com/%7Bfield%7D','https://example.com/\\evil','https://example.com/\n','https://xn--example-1.com']) assert.equal(externalLink(value),null,String(value));
 for(const patch of [{carry:[]},{pageId:'other'},{parameters:{}},{body:'x'}]) assert.equal(isButtonAction({...dialogAction,...patch}),false);
 assert.equal(isButtonAction({...dialogAction,url:''}),true,'author can clear/retype URL without losing selected action');
 assert.equal(resolveButtonAction(dialogAction,model,['detail'],[filter()]).ok,false);
 assert.equal(scopedVisual(dialogVisual,model,{...access,visualIds:['go']}),null);
});

test('external confirmation uses an explicit secure native anchor, escaped text, no automatic navigation', async () => {
 const { readFileSync }=await import('node:fs'),{transformWithOxc}=await import('vite'),vm=await import('node:vm');
 const jsx=await import('react/jsx-runtime'),react=await import('react'),{renderToStaticMarkup}=await import('react-dom/server'),{themeOf}=await import('../../web/src/visuals/theme.ts');
 const source=await transformWithOxc(readFileSync(new URL('../../web/src/visuals/ButtonDialog.tsx',import.meta.url),'utf8'),'ButtonDialog.tsx',{jsx:{runtime:'automatic'}});
 const code=source.code.replace(/^import [^;]+\.css["'];$/gm,'').replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_a,b,n)=>`const {${b.replace(/\bas\b/g,':')}}=require(${JSON.stringify(n)});`).replace('export function ButtonDialog','function ButtonDialog')+'\nexports.ButtonDialog=ButtonDialog;';
 const exports:any={};vm.runInNewContext(code,{exports,document:{body:{}},require:(n:string)=>n==='react'?react:n==='react/jsx-runtime'?jsx:n==='react-dom'?{createPortal:(node:unknown)=>node}:{}});
 const html=renderToStaticMarkup(jsx.jsx(exports.ButtonDialog,{action:{title:'前往外部网站',body:'<script>unsafe</script>'},link:externalLink('https://docs.example.invalid/guide'),trigger:{closest:()=>null},theme:themeOf(undefined),onClose:()=>{}}));
 assert.match(html,/target="_blank"/);assert.match(html,/rel="noopener noreferrer"/);assert.match(html,/referrerPolicy="no-referrer"/i);assert.match(html,/href="https:\/\/docs.example.invalid\/guide"/);assert.ok(!html.includes('<script>'));assert.match(html,/继续前往 docs.example.invalid/);
});

test('link action only opens confirmation on reader/explicit preview click, never design or invalid URL', async () => {
 const {readFileSync}=await import('node:fs'),{transformWithOxc}=await import('vite'),vm=await import('node:vm');
 const source=await transformWithOxc(readFileSync(new URL('../../web/src/visuals/ActionButton.tsx',import.meta.url),'utf8'),'ActionButton.tsx',{jsx:{runtime:'automatic'}});
 const code=source.code.replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_a,b,n)=>`const {${b.replace(/\bas\b/g,':')}}=require(${JSON.stringify(n)});`).replace('export function ActionButton','function ActionButton')+'\nexports.ActionButton=ActionButton;';
 let opened=0;const host={editable:false,mode:'published',model,reportFilters:[],pageFilters:[],extraFor:()=>[],pageIds:[]};const exports:any={};
 vm.runInNewContext(code,{exports,require:(n:string)=>n==='react'?{useState:()=>[null,()=>opened++],useRef:(current:unknown)=>({current}),useEffect:()=>{}}:n==='react/jsx-runtime'?{jsx:(type:unknown,props:unknown)=>({type,props}),jsxs:(type:unknown,props:unknown)=>({type,props})}:n.includes('button-action')?{isButtonAction,resolveButtonAction}:n.includes('external-link')?{externalLink}:n==='./host.tsx'?{useHost:()=>host}:n==='../ui.tsx'?{toast:()=>{}}:{}});
 const render=(v=dialogVisual)=>exports.ActionButton({visual:v}).props.children[0];
 assert.equal(render().props['aria-haspopup'],'dialog');assert.equal(opened,0);
 const event={currentTarget:{},stopPropagation(){}};render().props.onClick(event);assert.equal(opened,1);
 host.editable=true;render().props.onClick(event);assert.equal(opened,1);
 host.editable=false;host.mode='draft';render().props.onClick(event);assert.equal(opened,2);
 const invalid={...dialogVisual,buttonAction:{...dialogAction,url:'https://localhost'}} as Visual;assert.equal(render(invalid).props['aria-disabled'],true);render(invalid).props.onClick(event);assert.equal(opened,2);
});

test('native modal explicitly focuses Close after showModal, including effect replay, then restores trigger', async () => {
 const {readFileSync}=await import('node:fs'),{transformWithOxc}=await import('vite'),vm=await import('node:vm');
 const source=await transformWithOxc(readFileSync(new URL('../../web/src/visuals/ButtonDialog.tsx',import.meta.url),'utf8'),'ButtonDialog.tsx',{jsx:{runtime:'automatic'}});
 const code=source.code.replace(/^import [^;]+\.css["'];$/gm,'').replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g,(_a,b,n)=>`const {${b.replace(/\bas\b/g,':')}}=require(${JSON.stringify(n)});`).replace('export function ButtonDialog','function ButtonDialog')+'\nexports.ButtonDialog=ButtonDialog;';
 const order:string[]=[];let effect:()=>()=>void=()=>()=>{},refIndex=0;
 const dialog={showModal:()=>order.push('showModal'),close:()=>order.push('close')},close={focus:(opts:{preventScroll:boolean})=>{assert.equal(opts.preventScroll,true);order.push('focus-close');}};
 const exports:any={};vm.runInNewContext(code,{exports,document:{body:{}},require:(n:string)=>n==='react'?{useId:()=> 'title',useRef:()=>({current:refIndex++===0?dialog:close}),useEffect:(cb:()=>()=>void)=>{effect=cb;}}:n==='react/jsx-runtime'?{jsx:(type:unknown,props:unknown)=>({type,props}),jsxs:(type:unknown,props:unknown)=>({type,props})}:n==='react-dom'?{createPortal:(node:unknown)=>node}:{}});
 exports.ButtonDialog({action:{title:'确认',body:'目标'},link:externalLink('https://docs.example.invalid/guide'),trigger:{isConnected:true,closest:()=>null,focus:()=>order.push('restore-trigger')},theme:{},onClose:()=>{}});
 const cleanup=effect();assert.deepEqual(order,['showModal','focus-close']);cleanup();assert.deepEqual(order,['showModal','focus-close','close','restore-trigger']);effect();assert.deepEqual(order.slice(-2),['showModal','focus-close']);
});
