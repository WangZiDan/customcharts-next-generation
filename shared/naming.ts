// 从数据库的注释里给字段和表起中文名；认出在很多张表里重复出现的技术字段；认出不该取示例值的敏感字段。
// 前后端共用，纯函数。

/** 注释里说「这个字段从哪来」的那一段，不是字段的含义 */
const SOURCE_SEGMENT = /^\s*(源|来源|源字段|源表|源端|数据来源|来自|source|src|from)\s*[：:]/i;
/** 「含义：」「说明：」这类引导词，去掉后面才是真正的内容 */
const LEAD_WORD = /^\s*(含义|意义|说明|备注|描述|中文名|名称|字段名|注释|comment|desc(ription)?)\s*[：:]\s*/i;
/** 一段里的短语到这些符号为止 */
const PHRASE_END = /[（(【\[{，,。：:；;、|｜？?！!—–]/;

export const NAME_MAX = 16;

const visibleLength = (s: string) => [...s].length;

/**
 * 从注释里取一个短的显示名。取不出来时返回 undefined（这时界面上继续用英文原名）。
 *   「源：ods.order.amt；成交金额（已扣折扣）」→「成交金额」
 *   「订单状态；源：ods.order.status」→「订单状态」
 *   「状态：0 正常 1 停用」→「状态」
 */
export function deriveName(comment: string | undefined | null): string | undefined {
  if (!comment) return undefined;
  const segments = comment
    .split(/[；;\r\n]+/)
    .map((s) => s.trim())
    .filter(Boolean);
  for (const seg of segments) {
    if (SOURCE_SEGMENT.test(seg)) continue;
    const body = seg.replace(LEAD_WORD, '');
    const end = body.search(PHRASE_END);
    let phrase = (end >= 0 ? body.slice(0, end) : body).trim();
    // 太长的话，再试试在空格处断开
    if (visibleLength(phrase) > NAME_MAX) {
      const sp = phrase.search(/\s/);
      if (sp > 0) phrase = phrase.slice(0, sp);
    }
    phrase = phrase.replace(/^[\s"'“”‘’「」『』*#\-]+|[\s"'“”‘’「」『』*#\-]+$/g, '');
    if (!phrase) continue;
    // 没有可识别的短语边界时保留英文原名，不能拿说明的开头硬截成名字。
    if (visibleLength(phrase) > NAME_MAX) return undefined;
    return phrase;
  }
  return undefined;
}

/** 注释里去掉「源：…」这类来源说明，只留含义。给看报表的人看说明时用。 */
export function meaningText(comment: string | undefined | null): string {
  if (!comment) return '';
  return comment
    .split(/[；;\r\n]+/)
    .map((s) => s.trim())
    .filter((s) => s && !SOURCE_SEGMENT.test(s))
    .join('；');
}

/** 一张表里的字段各自取名；取出来重名的，后面带上英文原名区分开。返回 列名 → 显示名。 */
export function deriveColumnNames(columns: { name: string; comment?: string; label?: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  const taken = new Map<string, number>();
  for (const c of columns) {
    const n = c.label || deriveName(c.comment);
    if (n) taken.set(n, (taken.get(n) ?? 0) + 1);
  }
  for (const c of columns) {
    if (c.label) continue;
    const n = deriveName(c.comment);
    if (!n) continue;
    out.set(c.name, (taken.get(n) ?? 0) > 1 ? `${n}（${c.name}）` : n);
  }
  return out;
}

// ------------------------------------------------------------ 技术字段
/**
 * 在很多张表里都出现的字段名（同步时间、删除标记、代理主键这类）。
 * 规则：在至少 ratio 比例的表里出现，并且不少于 min 张表。
 */
export function commonColumnNames(tables: { columns: string[] }[], ratio = 0.3, min = 5): Set<string> {
  const count = new Map<string, number>();
  for (const t of tables) for (const name of new Set(t.columns.map((c) => c.toLowerCase()))) count.set(name, (count.get(name) ?? 0) + 1);
  const need = Math.max(min, Math.ceil(tables.length * ratio));
  return new Set([...count.entries()].filter(([, k]) => k >= need).map(([n]) => n));
}

// ------------------------------------------------------------ 敏感字段
const SENSITIVE = /(pass(word|wd)?|pwd|secret|token|api_?key|access_?key|private_?key|credential|salt|密码|口令|密钥|秘钥|令牌|凭证|证书私钥)/i;

/** 名字或注释看起来是密码、密钥、令牌一类的字段：不取示例值 */
export function isSensitiveColumn(name: string, comment?: string): boolean {
  return SENSITIVE.test(name) || (!!comment && SENSITIVE.test(comment));
}
