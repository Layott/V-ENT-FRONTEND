// Which way in this device used last (R92): the name of the method and nothing
// else. Never the address, never a token.

const KEY = 'vent:last-way';

export function lastWay() {
  try { return window.localStorage.getItem(KEY) || ''; } catch { return ''; }
}

export function rememberWay(way) {
  try { window.localStorage.setItem(KEY, way); } catch { /* storage refused */ }
}
