// 最小的 PDF 生成器：每页放一张铺满的 JPEG 图片。导出整份报表时用，不依赖任何库。

export interface PdfPage {
  /** 页面大小，单位是 CSS 像素（96 dpi） */
  width: number;
  height: number;
  /** 图片本身的像素尺寸 */
  pxWidth: number;
  pxHeight: number;
  jpeg: Uint8Array;
}

const enc = new TextEncoder();
const PT = 72 / 96;
const n2 = (n: number) => String(Math.round(n * 100) / 100);

export function buildPdf(pages: PdfPage[], title = ''): Uint8Array {
  const chunks: Uint8Array[] = [];
  const offsets: number[] = [];
  let size = 0;
  const push = (data: Uint8Array | string) => {
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    chunks.push(bytes);
    size += bytes.length;
  };
  /** 写一个对象，编号从 1 起，按写入顺序递增 */
  const obj = (body: string, stream?: Uint8Array) => {
    offsets.push(size);
    const id = offsets.length;
    push(`${id} 0 obj\n${body}\n`);
    if (stream) {
      push('stream\n');
      push(stream);
      push('\nendstream\n');
    }
    push('endobj\n');
    return id;
  };

  push('%PDF-1.4\n%âãÏÓ\n');
  // 对象编号：1 目录，2 页面树，3 信息，之后每页三个（页、图片、内容）
  const pageIds = pages.map((_p, i) => 4 + i * 3);
  obj('<< /Type /Catalog /Pages 2 0 R >>');
  obj(`<< /Type /Pages /Kids [${pageIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`);
  // 标题用 UTF-16BE 的十六进制写，中文也不会乱
  const hex = [0xfe, 0xff, ...[...title].flatMap((ch) => {
    const c = ch.codePointAt(0)!;
    if (c > 0xffff) {
      const v = c - 0x10000;
      const hi = 0xd800 + (v >> 10);
      const lo = 0xdc00 + (v & 0x3ff);
      return [hi >> 8, hi & 0xff, lo >> 8, lo & 0xff];
    }
    return [c >> 8, c & 0xff];
  })]
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
  obj(`<< /Title <${hex}> /Producer (CustomCharts) >>`);
  pages.forEach((p, i) => {
    const w = n2(p.width * PT);
    const h = n2(p.height * PT);
    const id = pageIds[i]!;
    obj(`<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${w} ${h}] /Resources << /XObject << /Im0 ${id + 1} 0 R >> >> /Contents ${id + 2} 0 R >>`);
    obj(`<< /Type /XObject /Subtype /Image /Width ${p.pxWidth} /Height ${p.pxHeight} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${p.jpeg.length} >>`, p.jpeg);
    const content = enc.encode(`q ${w} 0 0 ${h} 0 0 cm /Im0 Do Q`);
    obj(`<< /Length ${content.length} >>`, content);
  });

  const xref = size;
  push(`xref\n0 ${offsets.length + 1}\n0000000000 65535 f \n`);
  for (const o of offsets) push(`${String(o).padStart(10, '0')} 00000 n \n`);
  push(`trailer\n<< /Size ${offsets.length + 1} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);

  const out = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    out.set(c, at);
    at += c.length;
  }
  return out;
}
