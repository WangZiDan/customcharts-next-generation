// 最小的 Excel（.xlsx）生成器：一张表、表头加粗冻结、数字带千分位。不依赖任何库，浏览器和 Node 都能用。
// xlsx 本质是一个 zip 包，里面是几份 XML。

export type XCell = string | number | null | undefined;

export interface XSheet {
  name: string;
  rows: XCell[][];
  /** 前几行是表头：加粗、带底色、滚动时固定 */
  headerRows?: number;
  /** 这些行整行加粗（比如合计行），行号从 0 起 */
  boldRows?: number[];
  /** 这些列的数字按百分比显示，列号从 0 起 */
  percentCols?: number[];
  /** 合并的单元格，如 "A1:C1" */
  merges?: string[];
}

const enc = new TextEncoder();

// ------------------------------------------------------------ XML
const esc = (s: string) =>
  s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g, '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

export function colName(i: number): string {
  let s = '';
  for (let n = i + 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

/** 样式编号，对应 STYLES 里 cellXfs 的顺序 */
const S = { text: 0, head: 1, int: 2, dec: 3, bold: 4, boldInt: 5, boldDec: 6, pct: 7, boldPct: 8 };

const STYLES = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="#,##0"/><numFmt numFmtId="166" formatCode="0.0%"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Microsoft YaHei"/></font><font><b/><sz val="11"/><name val="Microsoft YaHei"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFF1F0ED"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="9"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="165" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="166" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="166" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;

/** 中文字符按两个字符宽算 */
const textWidth = (s: string) => {
  let w = 0;
  for (const ch of s) w += ch.charCodeAt(0) > 255 ? 2 : 1;
  return w;
};

export function sheetXml(sheet: XSheet): string {
  const head = sheet.headerRows ?? 0;
  const bold = new Set(sheet.boldRows ?? []);
  const pct = new Set(sheet.percentCols ?? []);
  const nCols = Math.max(0, ...sheet.rows.map((r) => r.length));
  // 一列里只要有带小数的数字，整列都按两位小数显示，免得同一列里有的带小数有的不带
  const hasDecimal: boolean[] = Array.from({ length: nCols }, () => false);
  const widths: number[] = Array.from({ length: nCols }, () => 6);
  sheet.rows.forEach((row, ri) => {
    row.forEach((v, ci) => {
      if (typeof v === 'number') {
        if (ri >= head && !Number.isInteger(v)) hasDecimal[ci] = true;
        widths[ci] = Math.max(widths[ci]!, Math.min(24, String(Math.round(v)).length + 5));
      } else if (v !== null && v !== undefined && ri < 200) {
        widths[ci] = Math.max(widths[ci]!, Math.min(48, textWidth(String(v)) + 2));
      }
    });
  });

  const out: string[] = [];
  out.push('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">');
  out.push(
    head > 0
      ? `<sheetViews><sheetView workbookViewId="0"><pane ySplit="${head}" topLeftCell="A${head + 1}" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>`
      : '<sheetViews><sheetView workbookViewId="0"/></sheetViews>',
  );
  if (nCols) out.push(`<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>`);
  out.push('<sheetData>');
  sheet.rows.forEach((row, ri) => {
    const isHead = ri < head;
    const isBold = bold.has(ri);
    const cells: string[] = [];
    row.forEach((v, ci) => {
      if (v === null || v === undefined || v === '') {
        if (isHead) cells.push(`<c r="${colName(ci)}${ri + 1}" s="${S.head}"/>`);
        return;
      }
      const ref = `${colName(ci)}${ri + 1}`;
      if (typeof v === 'number' && Number.isFinite(v) && !isHead) {
        const s = pct.has(ci) ? (isBold ? S.boldPct : S.pct) : hasDecimal[ci] ? (isBold ? S.boldDec : S.dec) : isBold ? S.boldInt : S.int;
        cells.push(`<c r="${ref}" s="${s}"><v>${v}</v></c>`);
      } else {
        cells.push(`<c r="${ref}" s="${isHead ? S.head : isBold ? S.bold : S.text}" t="inlineStr"><is><t xml:space="preserve">${esc(String(v))}</t></is></c>`);
      }
    });
    out.push(`<row r="${ri + 1}">${cells.join('')}</row>`);
  });
  out.push('</sheetData>');
  if (sheet.merges?.length) out.push(`<mergeCells count="${sheet.merges.length}">${sheet.merges.map((m) => `<mergeCell ref="${m}"/>`).join('')}</mergeCells>`);
  out.push('</worksheet>');
  return out.join('');
}

/** Excel 的表名最长 31 个字符，且不能有这些符号 */
const safeName = (s: string) => (s.replace(/[\[\]:*?/\\]/g, ' ').trim() || 'Sheet1').slice(0, 31);

export function xlsxFiles(sheet: XSheet): { path: string; data: Uint8Array }[] {
  const f = (path: string, text: string) => ({ path, data: enc.encode(text) });
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
  return [
    f(
      '[Content_Types].xml',
      `${x}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    ),
    f(
      '_rels/.rels',
      `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    ),
    f(
      'xl/workbook.xml',
      `${x}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(safeName(sheet.name)).replace(/"/g, '&quot;')}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    ),
    f(
      'xl/_rels/workbook.xml.rels',
      `${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`,
    ),
    f('xl/styles.xml', STYLES),
    f('xl/worksheets/sheet1.xml', sheetXml(sheet)),
  ];
}

// ------------------------------------------------------------ zip
let crcTable: Uint32Array | null = null;

export function crc32(bytes: Uint8Array): number {
  if (!crcTable) {
    crcTable = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcTable[n] = c >>> 0;
    }
  }
  let crc = 0xffffffff;
  for (let i = 0; i < bytes.length; i++) crc = crcTable[(crc ^ bytes[i]!) & 0xff]! ^ (crc >>> 8);
  return (crc ^ 0xffffffff) >>> 0;
}

async function deflateRaw(data: Uint8Array): Promise<Uint8Array | null> {
  if (typeof CompressionStream === 'undefined') return null;
  try {
    const stream = new Blob([data as unknown as ArrayBuffer]).stream().pipeThrough(new CompressionStream('deflate-raw'));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  } catch {
    return null;
  }
}

/** 打成 zip。环境支持的话压缩一下，不支持就原样存进去（也是合法的 zip）。 */
export async function zip(files: { path: string; data: Uint8Array }[], compress = true): Promise<Uint8Array> {
  const parts: Uint8Array[] = [];
  const central: Uint8Array[] = [];
  let offset = 0;
  for (const file of files) {
    const name = enc.encode(file.path);
    const packed = compress ? await deflateRaw(file.data) : null;
    const body = packed && packed.length < file.data.length ? packed : file.data;
    const method = body === file.data ? 0 : 8;
    const crc = crc32(file.data);
    const local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true); // 文件名是 UTF-8
    local.setUint16(8, method, true);
    local.setUint16(10, 0, true);
    local.setUint16(12, 0x21, true); // 1980-01-01
    local.setUint32(14, crc, true);
    local.setUint32(18, body.length, true);
    local.setUint32(22, file.data.length, true);
    local.setUint16(26, name.length, true);
    local.setUint16(28, 0, true);
    parts.push(new Uint8Array(local.buffer), name, body);

    const cen = new DataView(new ArrayBuffer(46));
    cen.setUint32(0, 0x02014b50, true);
    cen.setUint16(4, 20, true);
    cen.setUint16(6, 20, true);
    cen.setUint16(8, 0x0800, true);
    cen.setUint16(10, method, true);
    cen.setUint16(12, 0, true);
    cen.setUint16(14, 0x21, true);
    cen.setUint32(16, crc, true);
    cen.setUint32(20, body.length, true);
    cen.setUint32(24, file.data.length, true);
    cen.setUint16(28, name.length, true);
    cen.setUint32(42, offset, true);
    central.push(new Uint8Array(cen.buffer), name);
    offset += 30 + name.length + body.length;
  }
  const centralSize = central.reduce((n, p) => n + p.length, 0);
  const end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, files.length, true);
  end.setUint16(10, files.length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  const all = [...parts, ...central, new Uint8Array(end.buffer)];
  const out = new Uint8Array(all.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of all) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export const buildXlsx = (sheet: XSheet, compress = true): Promise<Uint8Array> => zip(xlsxFiles(sheet), compress);
