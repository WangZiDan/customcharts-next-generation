import { resolveFormat } from '../visuals/defaults.ts';
import type { Page, Visual, VisualType } from '../../../shared/types.ts';

// Conservative first slice: no freeform/connector composition or overlapping objects.
const supported = new Set<VisualType>(['text', 'rankingCard', 'card', 'statusCard', 'progressCard', 'trendKpi', 'table', 'slicer', 'actionButton', 'columnClustered', 'barClustered', 'line', 'pie', 'donut', 'boxplot']);
export function mobilePageReason(page: Page): string | null {
  if (page.links?.length) return '此页包含连线，请使用原始画布。';
  if (!page.visuals.length) return '此页没有可重排的组件。';
  if (page.visuals.some(v => !supported.has(v.type))) return '此页包含自由布局组件，请使用原始画布。';
  if (page.visuals.some(v => ![v.x,v.y,v.w,v.h,v.z].every(Number.isFinite) || v.w <= 0 || v.h <= 0)) return '此页布局无法安全重排，请使用原始画布。';
  for (let i = 0; i < page.visuals.length; i++) for (const b of page.visuals.slice(i + 1)) {
    const a = page.visuals[i]!;
    if (a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y) return '此页包含叠放组件，请使用原始画布。';
  }
  return null;
}
/** Conservative estimate, capped so a long note cannot displace the whole workspace.
 * Actual typography can vary; the mobile-only safe, nonshrinking scroll body remains the fallback. */
export function mobileTextHeight(visual: Visual, width: number): number {
  const fmt = resolveFormat(visual);
  const bounded = (value: number, fallback: number, lo: number, hi: number) => Number.isFinite(value) ? Math.max(lo, Math.min(hi, value)) : fallback;
  const font = bounded(fmt.text.fontSize, 18, 8, 120), padding = bounded(fmt.padding, 12, 0, 80);
  const contentWidth = Math.max(font, width - padding * 2 - 20);
  const columns = Math.max(1, Math.floor(contentWidth / font));
  const content = typeof fmt.text.content === 'string' ? fmt.text.content : '';
  if (content.length > 2048) return 480;
  const lines = content.replace(/\r\n?/g, '\n').split('\n').reduce((n, line) => n + Math.max(1, Math.ceil(Array.from(line).length / columns)), 0);
  const heading = fmt.title.show || visual.description ? bounded(fmt.title.fontSize, 14, 8, 120) * 1.4 + 12 : 0;
  return Math.ceil(Math.max(96, Math.min(480, Math.max(visual.h, lines * font * 1.4 + padding * 2 + heading + 8))));
}
export function mobileLayout(page: Page, width: number) {
  if (mobilePageReason(page) || !Number.isFinite(width) || width < 200) return null;
  const ordered = [...page.visuals].sort((a,b) => a.y-b.y || a.x-b.x || a.z-b.z || a.id.localeCompare(b.id));
  let y = 12;
  const frames = new Map<string, { x:number; y:number; w:number; h:number }>();
  for (const v of ordered) {
    const h = v.type === 'text' ? mobileTextHeight(v, width - 24) : v.type === 'actionButton' ? 64 : v.type === 'rankingCard' ? 360 : v.type === 'card' ? 144 : v.type === 'statusCard' ? 188 : v.type === 'progressCard' ? 260 : v.type === 'trendKpi' ? 220 : v.type === 'table' ? 400 : v.type === 'slicer' ? 260 : v.type === 'boxplot' ? 380 : 280;
    frames.set(v.id, { x:12, y, w:width-24, h });
    y += h + 12;
  }
  return { ordered, frames, width, height:y };
}
