import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import vm from 'node:vm';
import * as navigationRange from '../../shared/navigation-filter-range.ts';
import * as readerState from '../../web/src/pages/reader-state.ts';
import * as buttonFilters from '../../web/src/pages/button-filter-state.ts';
import { mobilePageReason } from '../../web/src/canvas/mobile-layout.ts';
import { transformWithOxc } from 'vite';

// Exercise the actual Viewer request effect without a browser or new test dependencies.
// Layout/fullscreen effects are deliberately not mounted by this narrow hook harness.
const source = readFileSync(new URL('../../web/src/pages/Viewer.tsx', import.meta.url), 'utf8');
const transformed = await transformWithOxc(source, 'Viewer.tsx', { jsx: { runtime: 'automatic' } });
// Replace only module wiring so the real component runs with controlled hook/API doubles.
const compiled = transformed.code
  .replace(/import \{([\s\S]*?)\} from ["']([^"']+)["'];/g, (_all, bindings, name) =>
    `const {${bindings.replace(/\bas\b/g, ':')}} = require(${JSON.stringify(name)});`)
  .replace(/import ["'][^"']+["'];/g, '')
  .replace('export function Viewer', 'function Viewer') + '\nexports.Viewer = Viewer;';

const report = { id: 'r', name: 'Recovered', doc: { pages: [{ id: 'p', visuals: [] }] } };
const flush = async () => { await Promise.resolve(); await Promise.resolve(); };

function harness(review = false, devicePreview = false, parameter = false, validParameter = false) {
  const endpoints:string[]=[];
  const visits: string[] = [];
  let menus: { reportId: string }[] | null = null;
  const states: unknown[] = [], refs: { current: any }[] = [], effects: (() => any)[] = [];
  let stateIndex = 0, refIndex = 0, calls = 0, poll: () => void = () => {};
  let succeed: (value: any) => void = () => {}, fail: (error: unknown) => void = () => {};
  const document = { title: '', fullscreenElement: null };
  const load = () => { calls++; return new Promise((resolve, reject) => { succeed = resolve; fail = reject; }); };
  const browser={history:{state:{usr:{requiresParameter:parameter}}},matchMedia:()=>({matches:false})};
  const transfer={token:'opaque-test-token',reportId:'r',pageId:'p',resolved:true};
  const exports: any = {};
  const ui = { Button: 'button', Spinner: 'spinner' };
  vm.runInNewContext(compiled, {
    exports, document, window: browser,
    setInterval: (fn: () => void) => { poll = fn; return 1; }, clearInterval: () => {},
    cancelAnimationFrame: () => {}, requestAnimationFrame: () => 1,
    require: (name: string) => {
      if (name === 'react') return {
        useState: (initial: unknown) => {
          const i = stateIndex++;
          if (!(i in states)) states[i] = typeof initial === 'function' ? initial() : initial;
          return [states[i], (value: any) => { states[i] = typeof value === 'function' ? value(states[i]) : value; }];
        },
        useRef: (initial: unknown) => refs[refIndex++] ?? (refs[refIndex - 1] = { current: initial }),
        useCallback: (fn: unknown) => fn,
        useEffect: (fn: () => unknown) => effects.push(fn),
      };
      if (name === 'react/jsx-runtime') return { jsx: (type: unknown, props: unknown) => ({ type, props }), jsxs: (type: unknown, props: unknown) => ({ type, props }) };
      if (name === 'react-router-dom') return {
        useParams: () => ({ id: 'r' }), useNavigate: () => () => {},
        useSearchParams: () => [new URLSearchParams(review ? 'review=1' : ''), () => {}],
      };
      if (name === '../canvas/mobile-layout.ts') return { mobilePageReason };
      if (name === './button-filter-state.ts') return buttonFilters;
      if (name === '../../../shared/navigation-filter-range.ts') return navigationRange;
      if (name === './reader-state.ts') return readerState;
      if (name === '../visuals/parameter-transfer.ts') return {readParameterTransfer:()=>{if(devicePreview)throw new Error("device must not read transfer");return validParameter?transfer:undefined;},validateParameterTransfer:async()=>{if(validParameter)return transfer;throw new Error('临时跳转上下文已丢失');}};
      if (name === '../api.ts') return { api: { published: () => {endpoints.push("published");return load();}, review: () => {endpoints.push("review");return load();} } };
      if (name === '../auth.tsx') return { useAuth: () => ({ user: null }) };
      if (name === './Portal.tsx') return { usePublications: () => ({ index: menus ? { menus } : null, recordRecent: (id: string) => visits.push(id) }) };
      if (name === './Home.tsx') return { fmtTime: () => '' };
      if (name === '../ui.tsx') return ui;
      if (name === '../visuals/host.tsx') return { clearDataCache: () => {} };
      return {};
    },
  });
  const render = () => { stateIndex = 0; refIndex = 0; effects.length = 0; return exports.Viewer({devicePreview}); };
  render();
  const effect = effects.find((fn) => fn.toString().includes('Initial load, polling'));
  assert.ok(effect, 'Viewer request lifecycle effect exists');
  const cleanup = effect();
  return {
    states, document, render, cleanup, visits, endpoints,
    intent:(value:boolean)=>{browser.history.state.usr.requiresParameter=value;const tree=render();const nextEffect=effects.find(fn=>fn.toString().includes('Initial load, polling'))!;return {tree,start:nextEffect};},
    setCatalog: (next: { reportId: string }[] | null) => { menus = next; },
    recordVisit: () => { render(); effects.find(fn => fn.toString().includes('recordRecent(report.id)'))!(); },
    resolve: (fixture = report) => succeed(fixture), reject: (status?: number) => fail({ status, message: 'temporary failure' }),
    poll: () => poll(), retry: () => refs[0]!.current(), calls: () => calls,
  };
}
// Hook order: publishing, compactReading, smallScreen, report, error, refreshing, stale.
const REPORT = 3, ERROR = 4, REFRESHING = 5, STALE = 6;

for (const review of [false, true]) {
  test(`Viewer ${review ? 'review' : 'published'} recovers from initial failure through polling`, async () => {
    const h = harness(review);
    h.reject(); await flush();
    assert.equal(h.states[REPORT], null);
    assert.equal(h.states[ERROR], 'temporary failure');
    h.poll(); h.resolve(); await flush();
    assert.equal(h.states[REPORT], report);
    assert.equal(h.states[ERROR], '');
    assert.equal(h.states[STALE], '');
    assert.equal(h.document.title, 'Recovered · CustomCharts');
    h.cleanup();
  });
}

test('Viewer initial error exposes a local retry and deduplicates repeated requests', async () => {
  const h = harness();
  h.reject(); await flush();
  const view = h.render();
  const retry = view.props.children.find((child: any) => child?.props?.children === '重试打开看板');
  assert.ok(retry, 'an explicitly named retry button is available');
  retry.props.onClick(); h.retry(); h.poll();
  assert.equal(h.calls(), 2, 'one initial request and one retry');
  assert.equal(h.states[REFRESHING], true);
  const busy = h.render().props.children.find((child: any) => child?.props?.children === '正在重试…');
  assert.equal(busy.props.loading, true);
  assert.equal(busy.props['aria-busy'], true);
  h.resolve(); await flush();
  assert.equal(h.states[ERROR], '');
  assert.equal(h.states[REFRESHING], false);
  h.cleanup();
});

test('Viewer keeps prior content on transient refresh failure, then clears stale on recovery', async () => {
  const h = harness();
  h.resolve(); await flush();
  h.poll(); h.reject(503); await flush();
  assert.equal(h.states[REPORT], report);
  assert.equal(h.states[ERROR], '');
  assert.equal(h.states[STALE], 'temporary failure');
  h.retry(); h.resolve(); await flush();
  assert.equal(h.states[STALE], '');
  h.cleanup();
});

for (const status of [401, 403, 404]) {
  test(`Viewer stops showing content after ${status}, including subsequent transient errors`, async () => {
    const h = harness();
    h.resolve(); await flush();
    h.poll(); h.reject(status); await flush();
    assert.equal(h.states[REPORT], null);
    assert.equal(h.states[ERROR], 'temporary failure');
    assert.equal(h.states[STALE], '');
    h.retry(); h.reject(503); await flush();
    assert.equal(h.states[REPORT], null);
    assert.equal(h.states[STALE], '');
    h.cleanup();
  });
}

test('Viewer ignores a late completion and retries after navigation/unmount cleanup', async () => {
  const h = harness();
  h.cleanup(); h.resolve(); await flush();
  assert.equal(h.states[REPORT], null);
  assert.equal(h.document.title, 'CustomCharts');
  h.retry(); h.poll();
  assert.equal(h.calls(), 1);
});

for (const review of [false, true]) {
  test(`Viewer records successful catalog-backed visits only, review=${review}`, async () => {
    const h = harness(review);
    h.setCatalog([{ reportId: 'r' }]); h.recordVisit();
    assert.deepEqual(h.visits, [], 'pending load is not a recent visit');
    h.reject(403); await flush(); h.recordVisit();
    assert.deepEqual(h.visits, [], 'failed load is not a recent visit');
    h.setCatalog(null); h.retry(); h.resolve(); await flush(); h.recordVisit();
    assert.deepEqual(h.visits, [], 'successful viewer waits for current catalog');
    h.setCatalog([{ reportId: 'other' }]); h.recordVisit();
    assert.deepEqual(h.visits, [], 'non-catalog report is excluded');
    h.setCatalog([{ reportId: 'r' }]); h.recordVisit(); h.recordVisit();
    assert.deepEqual(h.visits, review ? [] : ['r'], 'record once, never for draft review');
    h.cleanup();
  });
}


test('device route forces saved review even without review query, never published or catalog writes',async()=>{
 const h=harness(false,true,true,true);assert.deepEqual(h.endpoints,['review']);
 h.resolve();await flush();h.setCatalog([{reportId:'r'}]);h.recordVisit();assert.deepEqual(h.visits,[]);
 const tree=h.render();const nodes=(n:any):any[]=>!n||typeof n!=='object'?[]:[n,...[n.props?.children].flat(8).flatMap(nodes)];
 assert.ok(nodes(tree).some(n=>n.props?.readOnlyPreview===true));
 assert.ok(!nodes(tree).some(n=>n.props?.children==='发布此设计'||n.props?.children==='编辑设计'));
 h.poll();assert.deepEqual(h.endpoints,['review','review']);h.reject(403);await flush();assert.equal(h.states[REPORT],null);h.cleanup();
});
test('Viewer required parameter context lost on reload fails closed before ordinary publication fetch',async()=>{
 const h=harness(false,false,true);await flush();assert.equal(h.calls(),0);assert.equal(h.states[REPORT],null);assert.match(String(h.states[ERROR]),/上下文已丢失/);h.poll();await flush();assert.equal(h.calls(),0);h.cleanup();
});

test('Viewer same-report typed/ordinary intent switch blocks painting until matching request identity loads',async()=>{
 const h=harness(false,false,false,true);h.resolve();await flush();assert.equal(h.states[REPORT],report);
 const typed=h.intent(true);assert.equal(typed.tree.props.className,'boot');h.cleanup();const typedCleanup=typed.start();await flush();h.resolve();await flush();assert.equal(h.states[REPORT],report);
 const ordinary=h.intent(false);assert.equal(ordinary.tree.props.className,'boot');typedCleanup();const ordinaryCleanup=ordinary.start();h.resolve();await flush();assert.equal(h.states[REPORT],report);ordinaryCleanup();
});


test('actual published Viewer marks only the carried slice, including when saved, reader and carried filters are identical',async()=>{
  const h=harness();
  const same={id:'same',field:{table:'customers',column:'code'},op:'eq',values:['A']};
  const fixture={...report,doc:{...report.doc,filters:[same]}};
  const nodes=(node:any):any[]=>Array.isArray(node)?node.flatMap(nodes):node?.props?[node,...nodes(node.props.children)]:[];
  const control=(prop:string)=>{const hits=nodes(h.render()).filter(n=>typeof n.props[prop]==='function');assert.equal(hits.length,1,prop);return hits[0]!.props;};
  h.resolve(fixture);await flush();
  assert.equal(control('onGotoPage').navigationFilterRange,undefined);
  control('addFilter').addFilter(structuredClone(same));
  control('onGotoPage').onGotoPage('p',[structuredClone(same)]);
  const c=control('onGotoPage');assert.deepEqual(JSON.parse(JSON.stringify(c.reportFilters)),[same,same,same]);
  assert.deepEqual(JSON.parse(JSON.stringify(c.navigationFilterRange)),{start:1,count:1});
  control('clearContext').clearContext();
  assert.equal(control('onGotoPage').navigationFilterRange,undefined);
  assert.deepEqual(JSON.parse(JSON.stringify(control('onGotoPage').reportFilters)),[same,same]);
  h.cleanup();
});
