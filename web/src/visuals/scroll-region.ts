export function hasScrollOverflow(size: { scrollWidth: number; clientWidth: number; scrollHeight: number; clientHeight: number }): boolean {
  return size.clientWidth > 0 && size.clientHeight > 0 &&
    (size.scrollWidth > size.clientWidth || size.scrollHeight > size.clientHeight);
}
