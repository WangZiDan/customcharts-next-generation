import type { Visual, VisualType } from '../../../shared/types.ts';
import { resolveFormat } from '../visuals/defaults.ts';
import { deepMerge } from '../visuals/format.ts';
export const STYLE_TYPES: VisualType[] = ['card','columnClustered','barClustered','line','pie','donut'];
export interface StyleTemplate { id:string; name:string; type:VisualType; format:Visual['format'] }
const color = (v:unknown) => typeof v==='string' && /^#[0-9a-f]{6}$/i.test(v);
const bool = (v:unknown) => typeof v==='boolean';
const number = (min:number,max:number) => (v:unknown) => typeof v==='number' && Number.isFinite(v) && v>=min && v<=max;
const choice = (...values:string[]) => (v:unknown) => typeof v==='string' && values.includes(v);
// Explicit leaf allowlist: no titles/text, field IDs, series keys, rules, URLs or events.
const rules: Record<string,(v:unknown)=>boolean> = {
  'title.show':bool,'title.fontSize':number(8,48),'title.color':color,'title.bold':bool,'title.align':choice('left','center','right'),
  'background.show':bool,'background.color':color,'border.show':bool,'border.color':color,'border.width':number(0,8),'border.radius':number(0,40),shadow:bool,padding:number(0,48),
  'card.fontSize':number(12,120),'card.color':color,'card.align':choice('left','center','right'),'card.labelShow':bool,'card.labelSize':number(8,36),
  'legend.show':bool,'legend.position':choice('top','bottom','left','right'),'legend.fontSize':number(8,36),
  'labels.show':bool,'labels.fontSize':number(8,36),'labels.color':color,'labels.unit':choice('auto','none','k','wan','m','yi'),'labels.decimals':v=>v===null || (number(0,6)(v) && Number.isInteger(v)),
  'catAxis.show':bool,'catAxis.fontSize':number(8,36),'catAxis.line':bool,'valAxis.show':bool,'valAxis.fontSize':number(8,36),'valAxis.grid':bool,
  'bar.radius':number(0,30),'bar.maxWidth':number(1,100),'line.width':number(1,12),'line.smooth':bool,'line.symbolSize':number(1,30),
};
export function safeStyle(format:unknown, type:VisualType):Visual['format'] {
  const out:Visual['format']={};
  if (!STYLE_TYPES.includes(type) || !format || typeof format!=='object' || Array.isArray(format)) return out;
  for(const [path, valid] of Object.entries(rules)) {
    if (path.startsWith('card.') !== (type==='card') && (path.startsWith('card.') || !/^(title|background|border|shadow|padding)(\.|$)/.test(path))) continue;
    const [key,leaf]=path.split('.');
    const value=leaf ? (format as any)[key!]?.[leaf] : (format as any)[key!];
    if (!valid(value)) continue;
    if (leaf) (out[key!]??={})[leaf]=value; else out[key!]=value;
  }
  return out;
}
export const STYLE_TEMPLATES_EVENT = 'cc:style-templates';
export const styleTemplateKey=(userId:string)=>`cc:style-templates:v1:${encodeURIComponent(userId)}`;
export function parseStyleTemplates(raw:string|null):StyleTemplate[] {
  try {
    const values=raw && raw.length<=65536 ? JSON.parse(raw) : [];
    if(!Array.isArray(values)) return [];
    const seen=new Set<string>(); const out:StyleTemplate[]=[];
    for(const v of values) {
      if(!v || typeof v.id!=='string' || !/^[a-zA-Z0-9-]{1,64}$/.test(v.id) || seen.has(v.id) || typeof v.name!=='string' || !v.name.trim() || v.name.length>40 || /[\u0000-\u001f]/.test(v.name) || !STYLE_TYPES.includes(v.type)) continue;
      seen.add(v.id); out.push({id:v.id,name:v.name.trim(),type:v.type,format:safeStyle(v.format,v.type)});
      if(out.length===20) break;
    }
    return out;
  } catch {return [];}
}
export function readStyleTemplates(userId:string|undefined):StyleTemplate[] {
  try {return parseStyleTemplates(userId ? localStorage.getItem(styleTemplateKey(userId)) : null);} catch{return [];}
}
export function writeStyleTemplates(userId:string|undefined, templates:StyleTemplate[]):boolean {
  if(!userId) return false;
  try {
    localStorage.setItem(styleTemplateKey(userId), JSON.stringify(parseStyleTemplates(JSON.stringify(templates))));
  } catch { return false; }
  // The native storage event only reaches other documents.
  const target = globalThis as typeof globalThis & { dispatchEvent?(event: Event): boolean };
  target.dispatchEvent?.(new Event(STYLE_TEMPLATES_EVENT));
  return true;
}
export function createStyleTemplate(visual:Visual,name:string,id:string):StyleTemplate|null {
  const value={id,name:name.trim(),type:visual.type,format:safeStyle(resolveFormat(visual),visual.type)};
  return parseStyleTemplates(JSON.stringify([value]))[0]??null;
}
export function applyStyleTemplate(visual:Visual, template:StyleTemplate):Visual['format']|null {
  if(visual.type!==template.type || !STYLE_TYPES.includes(visual.type)) return null;
  // Existing merge helper preserves target content/axis labels and all non-allowlisted settings.
  return deepMerge(visual.format??{},safeStyle(template.format,template.type));
}
