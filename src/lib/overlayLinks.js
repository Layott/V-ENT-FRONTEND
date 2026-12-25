// The one place an overlay link is pinned to a match or a station (inbox 715).
//
// The overlay server reads `?m=<match id|final|third>` first, then
// `?station=<slug>`, and reads both names case blind. A link carries one pin or
// none; every other option it already has (`?s=`, `?t=`, `?always`) stays.

const PINS = ['m', 'station'];
const NO_HOST = 'http://relative.invalid';

/**
 * `url` pinned to match `m`, else to `station`; given neither, the pin is taken
 * off and the link shows whatever is on air.
 */
export function pinnedLink(url, { m, station } = {}) {
  if (!url) return '';
  const parsed = new URL(url, NO_HOST);
  const params = new URLSearchParams(parsed.search);
  for (const key of Array.from(params.keys())) {
    if (PINS.includes(key.toLowerCase())) params.delete(key);
  }
  if (m) params.set('m', String(m));
  else if (station) params.set('station', String(station));
  parsed.search = params.toString();
  return parsed.origin === NO_HOST ? `${parsed.pathname}${parsed.search}${parsed.hash}` : parsed.toString();
}
