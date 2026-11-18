import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { test } from 'node:test';
import Fastify from 'fastify';
import cookie from '@fastify/cookie';
import { readStatusRules, statusFor, STATUS_RULE_LIMIT, type StatusRule } from '../../shared/status-card.ts';
import type { FilterDef, ModelDoc, Visual, WellItem } from '../../shared/types.ts';
import { searchComponents } from '../../web/src/editor/component-library.ts';
import { safeStyle } from '../../web/src/editor/style-templates.ts';
import { VISUAL_WELLS } from '../../shared/visuals.ts';
import { AccessStore } from '../src/access.ts';
import { openDriver } from '../src/db/drivers.ts';
import { parseConnString } from '../src/db/connstring.ts';
import { clearQueryCache } from '../src/engine/run.ts';
import { queryVisual } from '../src/engine/visual.ts';
import { HttpError, registerRoutes } from '../src/routes.ts';
import { SqliteStore } from '../src/store.ts';
import { ctxOf } from './helpers.ts';

const rules: StatusRule[] = [
  {id: 'enough', op: 'gte', value: 1069, label: '库存达标', icon: 'good'},
  {id: 'low', op: 'gt', value: 0, label: '低于目标', icon: 'warning'},
  {id: 'out', op: 'eq', value: 0, label: '缺货', icon: 'critical'},
];
const stock = {table: 'inventory', column: 'on_hand'};
const item: WellItem = {id: 'v', kind: 'column', field: stock, agg: 'sum', format: {decimals: 1, suffix: '件'}};
const visual: Visual = {id: 'status', type: 'statusCard', x: 24, y: 24, w: 320, h: 192, z: 1,
  wells: {values: [item]}, filters: [], format: {status: {rules}}};
const filter = (column: string, value: string | number): FilterDef => ({
  id: column, field: {table: 'inventory', column}, op: 'eq', values: [value],
});
const snapshot = filter('snapshot_date', '2026-01-01');

test('status thresholds use ordered finite numeric comparisons before display formatting', () => {
  assert.deepEqual(statusFor(1069, rules), {value: 1069, label: '库存达标', icon: 'good'});
  assert.equal(statusFor(1069, [rules[1], rules[0]]).label, '低于目标');
  assert.equal(statusFor(0, rules).label, '缺货');
  assert.equal(statusFor(-1, rules).label, '未匹配规则');
  for (const value of [null, undefined, '', '0', false, Infinity, -Infinity, NaN]) assert.equal(statusFor(value, rules).icon, 'missing');
  for (const [op, expected] of [['lt', [true,false,false]], ['lte', [true,true,false]],
    ['gt', [false,false,true]], ['gte', [false,true,true]], ['eq', [false,true,false]]] as const) {
    assert.deepEqual([0.799, 0.8, 0.801].map(n => statusFor(n, [{...rules[0], op, value: 0.8}]).icon === 'good'), [...expected]);
  }
  const range = {...rules[0], op: 'between', value: -1, value2: 1};
  assert.deepEqual([-2,-1,0,1,2].map(n => statusFor(n, [range]).icon), ['unmatched','good','good','good','unmatched']);
  for (const bad of [null, {}, {value: null}, {value: '0'}, {value: Infinity}, {value: NaN},
    {op: 'between', value: 3, value2: 1}, {op: 'between', value: -1}, {op: 'other'}, {op: 'constructor'}, {icon: 'url'}, {label: '   '}]) {
    const candidate = bad == null || !Object.keys(bad).length ? bad : {...rules[2], ...bad};
    assert.equal(statusFor(0, [candidate]).icon, 'unmatched');
    assert.equal(statusFor(0, [candidate, rules[2]]).icon, 'critical');
  }
  assert.equal(readStatusRules('invalid').length, 0);
  assert.equal(readStatusRules(Array(20).fill(rules[0])).length, STATUS_RULE_LIMIT);
  assert.equal(readStatusRules([{...rules[0], label: '  已达标  '}])[0]!.label, '已达标');
  assert.equal(readStatusRules([{...rules[0], label: '界'.repeat(100)}])[0]!.label.length, 64);
  assert.deepEqual(searchComponents('状态卡', 'cards'), ['statusCard']);
  assert.deepEqual(VISUAL_WELLS.statusCard.map(w => [w.key, w.accepts, w.max]), [['values','measure',1]]);
  assert.deepEqual(safeStyle(visual.format, 'statusCard'), {});
});

test('status aggregate, saved publication and ACL agree with exact-date inventory SQL', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'cc-status-test-'));
  const previous = process.env.CC_EXTERNAL_SQLITE_DIR;
  const app = Fastify();
  try {
    const seed = spawnSync(process.execPath, ['scripts/seed-manufacturing-review.ts', dir], {stdio: 'ignore'});
    assert.equal(seed.status, 0);
    process.env.CC_EXTERNAL_SQLITE_DIR = join(dir, 'external');
    const driver = await openDriver(parseConnString('sqlite', 'manufacturing-v2.sqlite'));
    const store = new SqliteStore(join(dir, 'data', 'app.db')), access = new AccessStore(join(dir, 'data', 'access.db'));
    const db = new DatabaseSync(join(dir, 'external', 'manufacturing-v2.sqlite'), {readOnly: true});
    try {
      await app.register(cookie);
      app.setErrorHandler((e, _req, reply) => reply.status(e instanceof HttpError ? e.status : 500).send({error: e instanceof Error ? e.message : 'error'}));
      registerRoutes(app, {store, accessStore: access, driverFor: async () => driver});
      const creds = JSON.parse(readFileSync(join(dir, 'fixture-credentials.json'), 'utf8'));
      async function login(username: string) {
        const res = await app.inject({method: 'POST', url: '/api/auth/login', payload: {username, password: creds[username]}});
        assert.equal(res.statusCode, 200);
        const cookie = res.cookies[0]!;
        return {[cookie.name]: cookie.value};
      }
      const editor = await login('manufacturing_admin'), reader = await login('manufacturing_department');
      const reportId = 'r_manufacturing_review', url = '/api/reports/' + reportId;
      const report = store.getReport(reportId)!;
      const model: ModelDoc = report.model, doc = report.doc;
      doc.pages.push({id: 'status_page', name: '库存快照', width: 960, height: 540, filters: [snapshot], visuals: [visual]});
      const save = await app.inject({method: 'PUT', url, cookies: editor, payload: {doc, revision: report.rev}});
      assert.equal(save.statusCode, 200, save.body);
      const reopened = await app.inject({method: 'GET', url, cookies: editor});
      assert.deepEqual(reopened.json().doc.pages.at(-1).visuals[0], visual);
      assert.equal((await app.inject({method: 'POST', url: url + '/publish', cookies: editor, payload: {}})).statusCode, 200);
      doc.pages.at(-1)!.visuals[0] = {...visual, format: {status: {rules: []}}};
      assert.equal((await app.inject({method: 'PUT', url, cookies: editor, payload: {doc}})).statusCode, 200);
      const saved = await app.inject({method: 'GET', url: url + '/published', cookies: editor});
      assert.deepEqual(saved.json().doc.pages.at(-1).visuals[0].format.status.rules, rules);
      const query = (cookies: Record<string, string>, extra: FilterDef[]) => app.inject({
        method: 'POST', url: '/api/query', cookies, payload: {reportId, pageId: 'status_page', visualId: visual.id, mode: 'published', extra},
      });
      const oracle = db.prepare('SELECT COUNT(*) AS observations, SUM(on_hand) AS stock FROM inventory WHERE snapshot_date=? AND product_id=? AND department_id=?');
      for (const [product, dept, expected, label] of [[1,4,1069,'库存达标'], [1,5,928,'低于目标'], [13,4,0,'缺货'], [13,5,0,'缺货'], [1,1,null,'无数据']] as const) {
        const raw = oracle.get('2026-01-01', product, dept)!;
        assert.equal(raw.observations, expected === null ? 0 : 1);
        assert.equal(raw.stock, expected);
        const result = await query(editor, [filter('product_id', product), filter('department_id', dept)]);
        assert.equal(result.statusCode, 200, result.body);
        const {main} = result.json();
        assert.deepEqual(main.rows, [[raw.stock]]);
        assert.equal(main.fields.length, 1);
        assert.deepEqual(main.fields[0].format, item.format);
        assert.equal(statusFor(main.rows[0][0], rules).label, label);
      }
      const setScope = (pages: string[], denied: typeof stock[] = []) => {
        const policy = access.policy(reportId)!;
        const grant = policy.grants.find(g => g.id === 'grant_dept')!;
        grant.pageIds = pages;
        grant.filters = [filter('department_id', 5)];
        grant.deniedFields = denied;
        access.savePolicy(policy);
      };
      setScope(['status_page']);
      assert.deepEqual((await query(reader, [filter('product_id',1)])).json().main.rows, [[928]]);
      assert.deepEqual((await query(reader, [filter('product_id',1), filter('department_id',4)])).json().main.rows, [[null]]);
      for (const [pageIds, denied] of [[['sales'], []], [['status_page'], [stock]]] as const) {
        setScope([...pageIds], [...denied]);
        const res = await query(reader, []);
        assert.equal(res.statusCode, 404); assert.equal(res.json().main, undefined);
        const document = await app.inject({method: 'GET', url: url + '/published', cookies: reader});
        assert.ok(!JSON.stringify(document.json().doc).includes('库存达标'));
      }
      assert.equal((await app.inject({method: 'POST', url: url + '/publish', cookies: reader})).statusCode, 403);

      const ctx = {...ctxOf(driver, model), dsId: dir};
      const rawQuery = (wells: Visual['wells'], filters: FilterDef[] = []) => queryVisual(ctx, {...visual, wells}, [snapshot, ...filters]);
      const invalidWells: Visual['wells'][] = [{values: []}, {values: [item,item]}, {values: [item], axis: [item]},
        {values: [{...item, agg: 'none' as const}]}, {values: [{...item, field: {table: 'calendar', column: 'day_id'}}]},
        {values: [{id: 'gone', kind: 'measure' as const, measureId: 'missing'}]}];
      for (const wells of invalidWells) await assert.rejects(rawQuery(wells), /状态卡/);
      const named = {id: 'named', kind: 'measure' as const, measureId: 'observed'};
      model.measures.push({id: 'observed', table: 'inventory', name: '库存盘点', expr: {t: 'agg', agg: 'count', field: stock}});
      assert.deepEqual((await rawQuery({values: [named]}, [filter('product_id',1),filter('department_id',1)])).main.rows, [[null]]);
      assert.deepEqual((await rawQuery({values: [named]}, [filter('product_id',1),filter('department_id',4)])).main.rows, [[1]]);
      model.measures.at(-1)!.expr = {t: 'op', op: '-', a: {t: 'agg', agg: 'sum', field: stock}, b: {t: 'agg', agg: 'sum', field: stock}};
      assert.deepEqual((await rawQuery({values: [named]})).main.rows, [[0]]);
      model.measures.at(-1)!.expr = {t: 'op', op: '/', a: {t: 'agg', agg: 'sum', field: stock}, b: {t: 'agg', agg: 'sum', field: stock}};
      const nullRatio = await rawQuery({values: [named]}, [filter('product_id', 13), filter('department_id', 4)]);
      assert.deepEqual(nullRatio.main.rows, [[null]]);
      assert.equal(statusFor(nullRatio.main.rows[0]?.[0], rules).icon, 'missing');
      model.measures.at(-1)!.expr = {t: 'num', v: 0};
      await assert.rejects(rawQuery({values: [named]}), /状态卡/);
    } finally { await app.close(); db.close(); await driver.close(); store.close(); access.close(); clearQueryCache(); }
  } finally {
    if (previous === undefined) delete process.env.CC_EXTERNAL_SQLITE_DIR; else process.env.CC_EXTERNAL_SQLITE_DIR = previous;
    rmSync(dir, {recursive: true, force: true});
  }
});
