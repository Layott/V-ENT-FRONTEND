// Put one ready design on a tournament or an event, and remember which editor to
// open when its console comes up. The memory is the tab's own, never the
// address: an overlay's number does not belong in a URL.

import { apiMessage } from '@/lib/apiMessage';

const API = process.env.NEXT_PUBLIC_API_URL;
const OPEN = 'vent:open-overlay';

/** `{overlay}` when added, else `{error}` in the reader's words. */
export async function addTemplate(tt, { kind, ref, token, key, name }) {
  const failed = tt('overlay.templateFailed', 'That overlay did not load. Try again.');
  try {
    const res = await fetch(`${API}/${kind}/${ref}/overlays/`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      // Named what was pressed: an event's "Doors open" is not "Intro".
      body: JSON.stringify({ template: key, name }),
    });
    const data = await res.json().catch(() => ({}));
    if (data?.status === 'success' && data.data?.overlay) return { overlay: data.data.overlay };
    // The server's own sentence for these names door staff, who may not.
    if (data?.code === 'NOT_ORGANIZER' || data?.code === 'NOT_TOURNAMENT_ORGANIZER') {
      return { error: tt('library.notYours', 'Only the people who run this broadcast can add an overlay to it.') };
    }
    return { error: apiMessage(tt, data, 'overlay.templateFailed', 'That overlay did not load. Try again.') };
  } catch {
    return { error: failed };
  }
}

export function openWhenThere({ kind, ref }, id) {
  try {
    sessionStorage.setItem(OPEN, JSON.stringify({ kind, ref: String(ref), id }));
  } catch {
    // Storage refused: the overlay is still added and sits first in the list.
  }
}

/** The overlay this console was asked to open, once. */
export function takeAsked(kind, ref) {
  try {
    const asked = JSON.parse(sessionStorage.getItem(OPEN) || 'null');
    if (!asked || asked.kind !== kind || asked.ref !== String(ref)) return null;
    sessionStorage.removeItem(OPEN);
    return asked.id;
  } catch {
    return null;
  }
}
