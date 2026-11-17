/** Syntactic static-link policy only. No DNS lookup; domain resolution/redirects are not certified. */
export function externalLink(value: unknown): { href: string; hostname: string } | null {
  if (typeof value !== 'string' || value.length > 2048 || value !== value.trim() || !/^https:\/\/[a-z0-9.-]+(?:\/[-a-z0-9_./]*)?$/i.test(value)) return null;
  try {
    const url = new URL(value), host = url.hostname.toLowerCase(), labels = host.split('.');
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash || labels.length < 2 || labels.some(label => !/^[a-z0-9](?:[a-z0-9-]*[a-z0-9])?$/i.test(label) || label.length > 63 || label.startsWith('xn--')) || !/^[a-z]{2,63}$/.test(labels.at(-1)!)) return null;
    if (['localhost','local','internal','intranet','lan','home','corp','test','onion'].some(suffix => host === suffix || host.endsWith('.' + suffix)) || host === 'home.arpa' || host.endsWith('.home.arpa')) return null;
    return { href: url.href, hostname: host };
  } catch { return null; }
}
