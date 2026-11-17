/** Graph edges carry a dataType-specific store. Keep model and painted graph in sync. */
function hasSankey(option: unknown): boolean {
  if (!option || typeof option !== 'object') return false;
  const series = (option as { series?: unknown }).series;
  return (Array.isArray(series) ? series : [series]).some(item =>
    !!item && typeof item === 'object' && (item as { type?: unknown }).type === 'sankey');
}

export function requiresSynchronousChartUpdate(previous: unknown, next: unknown): boolean {
  // Cover entering/leaving Sankey as well as selection/resize-driven option updates.
  // Other chart families keep their existing lazy-update scheduling.
  return hasSankey(previous) || hasSankey(next);
}
