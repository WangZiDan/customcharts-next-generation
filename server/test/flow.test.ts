// 不连数据库的单元测试：连线走线、一键整理、下钻层级、变色规则用到的纯函数，以及 Excel / PDF 的生成。
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { inflateRawSync } from 'node:zlib';
import type { ModelDoc, Visual, WellItem } from '../../shared/types.ts';
import { buildPdf } from '../../shared/pdf.ts';
import { applyDrill, drillLevels } from '../../shared/visuals.ts';
import { buildXlsx, colName, crc32, sheetXml } from '../../shared/xlsx.ts';
import { layoutFlow } from '../../web/src/canvas/flowLayout.ts';
import { anchor, nearestSide, routeLink } from '../../web/src/canvas/links.ts';

const model: ModelDoc = {
  tables: [
    {
      id: 'orders',
      schema: 'dbo',
      name: 'orders',
      kind: 'table',
      x: 0,
      y: 0,
      columns: [
        { name: 'order_date', dbType: 'datetime', dataType: 'datetime', nullable: false },
        { name: 'channel', dbType: 'varchar', dataType: 'string', nullable: false },
        { name: 'zone', dbType: 'varchar', dataType: 'string', nullable: false },
      ],
    },
  ],
  relationships: [],
  measures: [],
};
const item = (column: string, extra: Partial<WellItem> = {}): WellItem => ({ id: `i_${column}`, kind: 'column', field: { table: 'orders', column }, ...extra });
const chart = (axis: WellItem[], type: Visual['type'] = 'columnClustered'): Pick<Visual, 'type' | 'wells'> => ({ type, wells: { axis, values: [] } });

describe('下钻层级', () => {
  it('轴上只有一个日期字段：年 → 季度 → 月 → 日', () => {
    const levels = drillLevels(model, chart([item('order_date', { grain: 'month', label: '月份' })]));
    assert.deepEqual(
      levels.map((l) => l.grain),
      ['year', 'quarter', 'month', 'day'],
    );
    // 自己起的名字只对原来那一级有意义，各级用自动生成的名字
    assert.ok(levels.every((l) => l.label === undefined));
  });

  it('轴上放了多个字段：这些字段就是层级', () => {
    const levels = drillLevels(model, chart([item('zone'), item('channel')]));
    assert.deepEqual(
      levels.map((l) => l.field?.column),
      ['zone', 'channel'],
    );
  });

  it('只有一个非日期字段，或不是带类别轴的图：没有层级', () => {
    assert.equal(drillLevels(model, chart([item('channel')])).length, 0);
    assert.equal(drillLevels(model, chart([item('order_date')], 'pie')).length, 0);
    assert.equal(drillLevels(model, chart([])).length, 0);
  });

  it('下钻到某一级时只按那一级的字段分组，越界的级数收回到范围内', () => {
    const v = chart([item('zone'), item('channel')]);
    assert.deepEqual(
      applyDrill(model, v, 1).wells.axis!.map((i) => i.field?.column),
      ['channel'],
    );
    assert.deepEqual(
      applyDrill(model, v, 99).wells.axis!.map((i) => i.field?.column),
      ['channel'],
    );
    assert.equal(applyDrill(model, v, undefined), v);
    // 没有层级的图不受影响
    const flat = chart([item('channel')]);
    assert.equal(applyDrill(model, flat, 0), flat);
  });
});

describe('连线', () => {
  const a = { x: 0, y: 0, w: 100, h: 60 };
  const b = { x: 300, y: 200, w: 100, h: 60 };

  it('连接点在边的中点', () => {
    assert.deepEqual(anchor(a, 'right'), { x: 100, y: 30 });
    assert.deepEqual(anchor(a, 'bottom'), { x: 50, y: 60 });
  });

  it('离鼠标最近的边', () => {
    assert.equal(nearestSide(b, { x: 290, y: 230 }), 'left');
    assert.equal(nearestSide(b, { x: 350, y: 190 }), 'top');
  });

  it('折线：从右边出、左边进，中间只走横平竖直', () => {
    const r = routeLink(a, 'right', b, 'left', 'step');
    assert.deepEqual(r.start, { x: 100, y: 30 });
    assert.deepEqual(r.end, { x: 300, y: 230 });
    // 最后一段水平向右指向终点
    assert.ok(Math.abs(r.endAngle) < 1e-9);
    // 路径里的拐点都在同一条水平线或竖直线上
    const nums = r.d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    assert.equal(nums[0], 100);
    assert.equal(nums[nums.length - 2], 300);
    assert.equal(nums[nums.length - 1], 230);
  });

  it('箭头要让出位置时，线在终点前收住', () => {
    const r = routeLink(a, 'right', b, 'left', 'straight', 0, 10);
    const nums = r.d.match(/-?\d+(\.\d+)?/g)!.map(Number);
    const end = { x: nums[nums.length - 2]!, y: nums[nums.length - 1]! };
    assert.ok(Math.abs(Math.hypot(300 - end.x, 230 - end.y) - 10) < 0.2);
    // 记录的终点不变，箭头尖还是落在对象的边上
    assert.deepEqual(r.end, { x: 300, y: 230 });
  });

  it('曲线从边的垂直方向出去和进来', () => {
    const r = routeLink(a, 'bottom', b, 'top', 'curve');
    assert.ok(r.d.startsWith('M 50 60 C 50 '));
    assert.ok(Math.abs(r.endAngle - Math.PI / 2) < 1e-9);
  });
});

describe('一键整理', () => {
  const n = (id: string, x: number, y: number) => ({ id, x, y, w: 120, h: 60 });

  it('一条直线的流程排成从左到右，间隔相等', () => {
    const nodes = [n('c', 40, 300), n('a', 500, 20), n('b', 200, 120)];
    const { pos, back } = layoutFlow(
      nodes,
      [
        { id: 'e1', from: 'a', to: 'b' },
        { id: 'e2', from: 'b', to: 'c' },
      ],
      'LR',
    );
    assert.equal(back.size, 0);
    const [a, b, c] = ['a', 'b', 'c'].map((id) => pos.get(id)!);
    assert.ok(a!.x < b!.x && b!.x < c!.x);
    assert.equal(b!.x - a!.x, c!.x - b!.x);
    assert.equal(a!.y, b!.y);
    assert.equal(b!.y, c!.y);
    // 整块的左上角留在原来的位置
    assert.equal(a!.x, 40);
    assert.equal(a!.y, 20);
  });

  it('分叉的两个下游排在同一层，上下分开', () => {
    const { pos } = layoutFlow(
      [n('a', 0, 0), n('b', 10, 200), n('c', 10, 0)],
      [
        { id: 'e1', from: 'a', to: 'b' },
        { id: 'e2', from: 'a', to: 'c' },
      ],
      'LR',
    );
    assert.equal(pos.get('b')!.x, pos.get('c')!.x);
    assert.ok(pos.get('c')!.y < pos.get('b')!.y);
    assert.ok(pos.get('b')!.y - pos.get('c')!.y >= 60);
  });

  it('主线走成直线，分叉的两个下游一上一下排在上游两侧', () => {
    const { pos } = layoutFlow(
      [n('a', 0, 100), n('b', 10, 100), n('c', 20, 0), n('d', 20, 200), n('e', 30, 0)],
      [
        { id: 'e1', from: 'a', to: 'b' },
        { id: 'e2', from: 'b', to: 'c' },
        { id: 'e3', from: 'b', to: 'd' },
        { id: 'e4', from: 'c', to: 'e' },
      ],
      'LR',
    );
    const y = (id: string) => pos.get(id)!.y;
    assert.equal(y('a'), y('b'));
    assert.ok(y('c') < y('b') && y('d') > y('b'));
    // c 和 d 的中间正对着 b（坐标按 4 取整，允许差一格）
    assert.ok(Math.abs((y('c') + y('d')) / 2 - y('b')) <= 4);
    assert.equal(y('e'), y('c'));
    assert.ok(y('d') - y('c') >= 60 + 28);
  });

  it('从上到下排：层按纵向展开', () => {
    const { pos } = layoutFlow([n('a', 0, 0), n('b', 300, 0)], [{ id: 'e', from: 'a', to: 'b' }], 'TB');
    assert.equal(pos.get('a')!.x, pos.get('b')!.x);
    assert.ok(pos.get('b')!.y > pos.get('a')!.y);
  });

  it('有回路时不会卡死，往回指的那条线单独标出来', () => {
    const { pos, back } = layoutFlow(
      [n('a', 0, 0), n('b', 200, 0), n('c', 400, 0)],
      [
        { id: 'e1', from: 'a', to: 'b' },
        { id: 'e2', from: 'b', to: 'c' },
        { id: 'e3', from: 'c', to: 'a' },
      ],
      'LR',
    );
    assert.deepEqual([...back], ['e3']);
    assert.ok(pos.get('a')!.x < pos.get('b')!.x && pos.get('b')!.x < pos.get('c')!.x);
  });
});

/** 按 zip 的格式把包里的文件读出来（只为测试用） */
function unzip(bytes: Uint8Array): Map<string, Uint8Array> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const out = new Map<string, Uint8Array>();
  const eocd = bytes.length - 22;
  assert.equal(view.getUint32(eocd, true), 0x06054b50);
  const count = view.getUint16(eocd + 10, true);
  let at = view.getUint32(eocd + 16, true);
  for (let i = 0; i < count; i++) {
    assert.equal(view.getUint32(at, true), 0x02014b50);
    const method = view.getUint16(at + 10, true);
    const crc = view.getUint32(at + 16, true);
    const csize = view.getUint32(at + 20, true);
    const usize = view.getUint32(at + 24, true);
    const nameLen = view.getUint16(at + 28, true);
    const local = view.getUint32(at + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLen));
    assert.equal(view.getUint32(local, true), 0x04034b50);
    const dataAt = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
    const packed = bytes.subarray(dataAt, dataAt + csize);
    const data = method === 8 ? new Uint8Array(inflateRawSync(packed)) : packed;
    assert.equal(data.length, usize);
    assert.equal(crc32(data), crc, `${name} 的校验值`);
    out.set(name, data);
    at += 46 + nameLen;
  }
  return out;
}

describe('导出 Excel', () => {
  it('列名：A、Z、AA、AB', () => {
    assert.deepEqual([0, 25, 26, 27, 701, 702].map(colName), ['A', 'Z', 'AA', 'AB', 'ZZ', 'AAA']);
  });

  it('表头加粗冻结，数字是数字，文字里的符号转义，带小数的列统一两位小数', () => {
    const xml = sheetXml({
      name: '表',
      headerRows: 1,
      rows: [
        ['地区', '销售额', '单数'],
        ['华东 <A&B>', 1234.5, 12],
        ['华南', 800, 7],
      ],
    });
    assert.match(xml, /<pane ySplit="1" topLeftCell="A2"/);
    assert.match(xml, /<c r="A1" s="1" t="inlineStr"><is><t xml:space="preserve">地区<\/t>/);
    assert.match(xml, /华东 &lt;A&amp;B&gt;/);
    // 销售额这一列里有小数，800 也按两位小数的样式（3）；单数这一列是整数样式（2）
    assert.match(xml, /<c r="B2" s="3"><v>1234.5<\/v><\/c>/);
    assert.match(xml, /<c r="B3" s="3"><v>800<\/v><\/c>/);
    assert.match(xml, /<c r="C2" s="2"><v>12<\/v><\/c>/);
  });

  for (const compress of [true, false]) {
    it(`生成的文件是合法的 zip，里面的每一份都读得回来（${compress ? '压缩' : '不压缩'}）`, async () => {
      const bytes = await buildXlsx({ name: '各地区/销售*', headerRows: 1, rows: [['地区', '销售额'], ...Array.from({ length: 500 }, (_x, i) => [`地区${i}`, i * 1.5])] }, compress);
      const files = unzip(bytes);
      assert.deepEqual([...files.keys()], ['[Content_Types].xml', '_rels/.rels', 'xl/workbook.xml', 'xl/_rels/workbook.xml.rels', 'xl/styles.xml', 'xl/worksheets/sheet1.xml']);
      const text = (name: string) => new TextDecoder().decode(files.get(name)!);
      // 表名里不能有的符号被换掉了
      assert.match(text('xl/workbook.xml'), /<sheet name="各地区 销售" sheetId="1"/);
      assert.match(text('xl/worksheets/sheet1.xml'), /<c r="A501" s="0" t="inlineStr"><is><t xml:space="preserve">地区499<\/t>/);
      assert.equal(text('xl/styles.xml').match(/<xf /g)!.length, 10);
    });
  }
});

describe('导出 PDF', () => {
  it('每页一张图，交叉引用表里的位置都对得上', () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 0xff, 0xd9]);
    const pdf = buildPdf(
      [
        { width: 1280, height: 720, pxWidth: 2560, pxHeight: 1440, jpeg },
        { width: 960, height: 720, pxWidth: 1920, pxHeight: 1440, jpeg },
      ],
      '示例报表',
    );
    const text = Buffer.from(pdf).toString('latin1');
    assert.ok(text.startsWith('%PDF-1.4'));
    assert.ok(text.trimEnd().endsWith('%%EOF'));
    assert.match(text, /\/Type \/Pages \/Kids \[4 0 R 7 0 R\] \/Count 2/);
    // 1280 × 720 像素 = 960 × 540 磅
    assert.match(text, /\/MediaBox \[0 0 960 540\]/);
    assert.match(text, /\/MediaBox \[0 0 720 540\]/);
    assert.match(text, /\/Width 2560 \/Height 1440 .*\/Filter \/DCTDecode \/Length 10 /);
    const xrefAt = Number(text.match(/startxref\n(\d+)\n/)![1]);
    assert.equal(text.slice(xrefAt, xrefAt + 4), 'xref');
    const entries = text.slice(xrefAt).match(/^\d{10} 00000 n $/gm)!;
    assert.equal(entries.length, 9);
    entries.forEach((e, i) => assert.equal(text.slice(Number(e.slice(0, 10))).startsWith(`${i + 1} 0 obj`), true, `第 ${i + 1} 个对象的位置`));
  });
});
