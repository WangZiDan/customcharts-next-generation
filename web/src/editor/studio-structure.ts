import type { DataType, VisualType } from '../../../shared/types.ts';
export type GalleryGroup = 'all' | 'compare' | 'trend' | 'detail' | 'content';
export function inGalleryGroup(type: VisualType, group: GalleryGroup): boolean {
  if (group === 'all') return true;
  if (group === 'compare') return /column|bar|pie|donut|treemap|funnel|waterfall/i.test(type);
  if (group === 'trend') return /line|area|scatter|combo/i.test(type);
  if (group === 'detail') return ['table','matrix','parentChildTable','card','multiCard','slicer'].includes(type);
  return ['text','flowCard','colorCards'].includes(type);
}
export function matchesFieldKind(type: DataType, mode: 'all' | 'dimensions' | 'metrics'): boolean {
  return mode === 'all' || (mode === 'metrics' ? type === 'number' : type !== 'number');
}

export function requestedStudioView(search: string): 'model' | 'data' | 'report' | null {
  const params = new URLSearchParams(search);
  const value = params.get('design') ?? params.get('view');
  return value === 'model' || value === 'data' || value === 'report' ? value : null;
}
