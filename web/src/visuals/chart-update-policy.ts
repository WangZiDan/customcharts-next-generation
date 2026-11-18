/** A pointer leaving an old edge or slice can read its series during replacement. */
function hasInteractiveSeriesRequiringSync(option: unknown): boolean {
  if (!option || typeof option !== 'object') return false;
  const series = (option as { series?: unknown }).series;
  return (Array.isArray(series) ? series : [series]).some(item =>
    item?.type === 'sankey' || item?.type === 'pie');
}

export function requiresSynchronousChartUpdate(
  previous: unknown, next: unknown, previousCategoryPicker = false, nextCategoryPicker = false,
): boolean {
  return previousCategoryPicker || nextCategoryPicker ||
    hasInteractiveSeriesRequiringSync(previous) || hasInteractiveSeriesRequiringSync(next);
}
