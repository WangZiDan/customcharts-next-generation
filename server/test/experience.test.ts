import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { commonColumnNames, deriveColumnNames, deriveName, isSensitiveColumn } from '../../shared/naming.ts';
import type { ModelDoc, Visual } from '../../shared/types.ts';
import { dbErrorCode, listColumnsBatched } from '../src/db/drivers.ts';
import { profileColumn } from '../src/engine/profile.ts';
import { paintedFormat, withoutMissingFields } from '../../web/src/editor/actions.ts';

describe('第三批：命名与示例值', () => {
  it('跳过来源说明、处理重复名并保留手工名称', () => {
    assert.equal(deriveName('源：sample.amount；含义：成交金额（元）'), '成交金额');
    assert.equal(deriveName('source: sample.amount'), undefined);
    const names = deriveColumnNames([{ name: 'a', comment: '状态：正常、停用' }, { name: 'b', comment: '状态；来源：sample' }, { name: 'c', label: '手工名称', comment: '备注' }]);
    assert.equal(names.get('a'), '状态（a）'); assert.equal(names.get('b'), '状态（b）'); assert.equal(names.has('c'), false);
    assert.equal([...deriveName('😀'.repeat(16))!].length, 16);
    assert.equal(deriveName('没有可识别短语边界的字段详细说明'.repeat(3)), undefined);
  });
  it('敏感关键词在完整注释的任何位置都能识别', () => {
    for (const comment of ['值（密码）', '显示值；令牌', '说明：' + '长'.repeat(80) + '密钥']) assert.equal(isSensitiveColumn('value', comment), true);
    assert.equal(isSensitiveColumn('access_token'), true); assert.equal(isSensitiveColumn('amount', '成交金额'), false);
  });
  it('技术字段按全部表数计算阈值，同表重复名只计一次', () => {
    const tables = Array.from({ length: 20 }, (_, i) => ({ columns: i < 6 ? ['sync', 'SYNC', ...(i < 5 ? ['other'] : [])] : [] }));
    assert.deepEqual([...commonColumnNames(tables)], ['sync']);
  });
  it('区分 NULL 和空字符串，长文本按完整值计数，返回最多五个常见值', () => {
    const p = profileColumn([null, '', 'a'.repeat(81) + 'x', 'a'.repeat(81) + 'y', 'repeat', 'repeat', 'z', 'q'], 'string');
    assert.equal(p.nulls, 1); assert.equal(p.distinct, 6); assert.equal(p.top.length, 5); assert.equal(p.top[0]!.k, 2);
    assert.ok(p.top.some((x) => x.v === ''));
  });
  it('混合超大整数、负数、普通数字，按数值比较且保留精度', () => {
    const p = profileColumn(['9007199254740993', 9, '9007199254740992', '-9007199254740993', -10, 1.5], 'number');
    assert.equal(p.min, '-9007199254740993'); assert.equal(p.max, '9007199254740993');
  });
  it('有时区时间按实际时刻比较，无时区时间按本地文本排序', () => {
    const p = profileColumn(['2026-11-01 01:45:00-04:00', '2026-11-01 01:15:00-05:00'], 'datetime');
    assert.equal(p.min, '2026-11-01 01:45:00-04:00');
    assert.equal(profileColumn(['2026-02-01', '2026-01-31'], 'date').min, '2026-01-31');
  });
  it('大库字段枚举分批，不超过每批250张表', async () => {
    const calls: number[] = [];
    const tables = Array.from({ length: 1051 }, (_, i) => ({ schema: 's', name: `t${i}` }));
    const columns = await listColumnsBatched({ listColumns: async (batch) => {
      calls.push(batch.length);
      return Object.fromEntries(batch.map((t) => [`s.${t.name}`, []]));
    } }, tables);
    assert.equal(Object.keys(columns).length, 1051); assert.deepEqual(calls, [250, 250, 250, 250, 51]);
  });
  it('连接超时与查询超时给出不同的下一步', () => {
    assert.equal(dbErrorCode({ name: 'ConnectionError', code: 'ETIMEOUT', message: 'Failed to connect' }), 'connect');
    assert.equal(dbErrorCode({ message: 'Connection terminated due to connection timeout' }), 'connect');
    assert.equal(dbErrorCode({ name: 'RequestError', code: 'ETIMEOUT', message: 'Timeout: Request failed' }), 'timeout');
    assert.equal(dbErrorCode({ code: '57014' }), 'timeout'); assert.equal(dbErrorCode({ code: 'ECONNREFUSED' }), 'connect');
    assert.equal(dbErrorCode({ code: 'syntax' }), 'query');
  });
});

const visual = (type: Visual['type'], format: Visual['format'] = {}): Visual => ({ id: 'v', type, format, x: 0, y: 0, w: 300, h: 200, z: 1, wells: {}, filters: [] });
describe('第三批：编辑动作', () => {
  it('跨类型只刷通用外观，保留目标文字与数据样式', () => {
    const source = visual('columnClustered', { title: { fontSize: 20, text: '源' }, border: { width: 3 }, bar: { radius: 9 } });
    const target = visual('text', { title: { text: '目标' }, text: { content: '目标内容', fontSize: 24 } });
    const f = paintedFormat(source, target);
    assert.equal(f.title.text, '目标'); assert.equal(f.title.fontSize, 20); assert.equal(f.text.content, '目标内容'); assert.equal(f.bar, undefined);
    assert.equal(target.format.title.fontSize, undefined);
  });
  it('同类型刷样式保留卡片内容与跳转', () => {
    const f = paintedFormat(visual('flowCard', { flow: { title: { text: '源', fontSize: 25 }, link: 'source' } }), visual('flowCard', { flow: { title: { text: '目标' }, link: 'target' } }));
    assert.equal(f.flow.title.text, '目标'); assert.equal(f.flow.title.fontSize, 25); assert.equal(f.flow.link, 'target');
    assert.equal(paintedFormat(visual('text'), visual('text', { text: { content: '文字' } })).text.content, '文字');
  });
  it('清理失效字段时连带去除依赖它的排序和TopN', () => {
    const v = visual('table'); v.wells.columns = [{ id: 'gone', kind: 'column', field: { table: 'gone', column: 'x' } }];
    v.sort = { itemId: 'gone', dir: 'asc' }; v.topN = { itemId: 'gone', n: 5, dir: 'top' };
    const fixed = withoutMissingFields(v, { tables: [], relationships: [], measures: [] } as ModelDoc);
    assert.equal(fixed.wells.columns!.length, 0); assert.equal(fixed.sort, undefined); assert.equal(fixed.topN, undefined);
  });
});
