// The words for the server's station kinds and console counts.

export const KINDS = ['console', 'pc', 'vr', 'table', 'other'];

export function kindLabel(tt, kind) {
  if (kind === 'console') return tt('orgHouse.kindConsole', 'Console');
  if (kind === 'pc') return tt('orgHouse.kindPc', 'PC');
  if (kind === 'vr') return tt('orgHouse.kindVr', 'VR');
  if (kind === 'table') return tt('orgHouse.kindTable', 'Table');
  return tt('orgHouse.kindOther', 'Other');
}

export function consolesLabel(tt, n) {
  return n === 2 ? tt('stations.twoConsoles', 'Two consoles') : tt('stations.oneConsole', 'One console');
}
