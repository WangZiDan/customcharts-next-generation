// 编辑器状态里几条不容易在界面上点到的分支：整理流程时页面加大、等距分布、上移 / 下移一层。
// 直接驱动编辑器的状态（不需要浏览器）。
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import type { Page, ReportFull, Visual } from '../../shared/types.ts';
import { addField, alignVisuals, autoLayoutFlow, currentPage, distributeVisuals, reorderVisuals, useEditor } from '../../web/src/editor/store.ts';

const card = (id: string, x: number, y: number, z: number, w = 180, h = 90): Visual => ({ id, type: 'flowCard', x, y, w, h, z, wells: {}, filters: [], format: {} });
const load = (page: Page) =>
  useEditor.getState().load({
    id: 'r',
    name: 't',
    datasourceId: 'd',
    datasourceName: '',
    datasourceKind: null,
    model: { tables: [{ id: 't', schema: 's', name: 't', kind: 'table', columns: [], x: 0, y: 0 }], relationships: [], measures: [] },
    doc: { pages: [page], theme: { mode: 'light', palette: 'default' }, filters: [] },
    updatedAt: '',
    publishedAt: null,
    visibility: 'all',
    viewerIds: [],
    allowExport: true,
    dirty: false,
  } as ReportFull);
const page = () => currentPage(useEditor.getState())!;
const at = (id: string) => page().visuals.find((v) => v.id === id)!;

describe('编辑器：排版', () => {
  it('整理流程：页面放不下时收紧间距并加大页面，撤销能恢复', () => {
    // ---- 整理流程：6 张卡片连成一串，页面只有 600 × 300，放不下
    load({
      id: 'p',
      name: 'p',
      width: 600,
      height: 300,
      filters: [],
      visuals: ['a', 'b', 'c', 'd', 'e', 'f'].map((id, i) => card(id, 20 + i * 30, 20 + i * 10, i + 1)),
      links: ['ab', 'bc', 'cd', 'de', 'ef'].map((k) => ({ id: k, from: { id: k[0]!, side: 'top' as const }, to: { id: k[1]!, side: 'top' as const } })),
    });
    const res = autoLayoutFlow('LR');
    assert.equal(res, 'grown');
    assert.ok(page().width > 600, '页面应该被加宽');
    assert.equal(page().height, 300);
    for (const v of page().visuals) assert.ok(v.x >= 8 && v.x + v.w <= page().width - 8 && v.y >= 8 && v.y + v.h <= page().height - 8, `${v.id} 应该在页面里`);
    const xs = page().visuals.map((v) => v.x);
    assert.deepEqual(
      xs,
      [...xs].sort((a, b) => a - b),
    );
    assert.ok(new Set(page().visuals.map((v) => v.y)).size === 1, '一串卡片应该排在一条直线上');
    assert.ok(page().links!.every((l) => l.from.side === 'right' && l.to.side === 'left'));
    useEditor.getState().undo();
    assert.equal(page().width, 600, '撤销后页面大小恢复');

    // 页面够大时不加大，只在原地排
    load({ id: 'p', name: 'p', width: 1600, height: 400, filters: [], visuals: ['a', 'b', 'c'].map((id, i) => card(id, 100 + i * 20, 100, i + 1)), links: [
      { id: 'ab', from: { id: 'a', side: 'top' }, to: { id: 'b', side: 'top' } },
      { id: 'bc', from: { id: 'b', side: 'top' }, to: { id: 'c', side: 'top' } },
    ] });
    assert.equal(autoLayoutFlow('LR'), 'ok');
    assert.equal(page().width, 1600);
    assert.equal(at('a').x, 100);
    // 没有连线时什么都不做
    load({ id: 'p', name: 'p', width: 800, height: 400, filters: [], visuals: [card('a', 0, 0, 1), card('b', 300, 0, 2)] });
    assert.equal(autoLayoutFlow('LR'), false);

  });

  it('等距分布和对齐', () => {
    // ---- 等距分布
    load({ id: 'p', name: 'p', width: 1280, height: 720, filters: [], visuals: [card('a', 0, 0, 1, 100, 50), card('b', 130, 200, 2, 100, 50), card('c', 500, 400, 3, 100, 50), card('d', 900, 650, 4, 100, 50)] });
    useEditor.getState().set({ selectedIds: ['a', 'b', 'c', 'd'] });
    distributeVisuals('h');
    assert.deepEqual(
      ['a', 'b', 'c', 'd'].map((id) => at(id).x),
      [0, 300, 600, 900],
    );
    distributeVisuals('v');
    assert.deepEqual(
      ['a', 'b', 'c', 'd'].map((id) => at(id).y),
      [0, 217, 433, 650],
    );
    alignVisuals('hcenter');
    assert.ok(new Set(['a', 'b', 'c', 'd'].map((id) => at(id).x)).size === 1);

    // 只选两个时等距不动
    useEditor.getState().set({ selectedIds: ['a', 'b'] });
    const before = at('b').y;
    distributeVisuals('v');
    assert.equal(at('b').y, before);

  });

  it('层级：上移、下移、置顶、置底', () => {
    // ---- 层级
    const order = () => [...page().visuals].sort((x, y) => x.z - y.z).map((v) => v.id).join('');
    assert.equal(order(), 'abcd');
    useEditor.getState().set({ selectedIds: ['a'] });
    reorderVisuals('forward');
    assert.equal(order(), 'bacd');
    reorderVisuals('forward');
    assert.equal(order(), 'bcad');
    reorderVisuals('front');
    assert.equal(order(), 'bcda');
    reorderVisuals('forward');
    assert.equal(order(), 'bcda', '已经在最上面，再上移不变');
    reorderVisuals('backward');
    assert.equal(order(), 'bcad');
    reorderVisuals('back');
    assert.equal(order(), 'abcd');
    // 选中两个一起下移，相对顺序不变
    useEditor.getState().set({ selectedIds: ['c', 'd'] });
    reorderVisuals('backward');
    assert.equal(order(), 'acdb');
    assert.deepEqual(
      [...page().visuals].map((v) => v.z).sort(),
      [1, 2, 3, 4],
    );
  });
});

it('replacing a full field well removes only the displaced item settings in the same undo step', () => {
  const visual = card('purchases', 0, 0, 1);
  visual.type = 'pie';
  visual.wells.values = [{ id: 'old', kind: 'measure', measureId: 'revenue' }];
  visual.sort = { itemId: 'old', dir: 'desc' };
  visual.topN = { itemId: 'old', dir: 'top', n: 5 };
  load({ id: 'p', name: 'Orders', width: 800, height: 500, filters: [], visuals: [visual] });
  addField(visual.id, { kind: 'measure', measureId: 'cost' }, 'values');
  const changed = at(visual.id);
  assert.deepEqual(changed.wells.values!.map(item => item.measureId), ['cost']);
  assert.equal(changed.sort, undefined);
  assert.equal(changed.topN, undefined);
  useEditor.getState().undo();
  assert.deepEqual(at(visual.id), visual);
  useEditor.getState().redo();
  assert.deepEqual(at(visual.id), changed);
});
