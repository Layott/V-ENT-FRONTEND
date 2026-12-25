// What the Program page has mounted, worked out from the feed's `program` list.
//
// Pure, so it can be run without a browser. The server owns which things are on
// air and in what order; this only remembers what has just left, so it can
// leave the way it does on its own link.

// How long something taken off Program stays mounted. A graphic plays its exit
// (under half a second). An uploaded file is told by its own state address,
// which it asks every two seconds, so it needs longer.
export const LEAVE_MS = { element: 600, overlay: 3000 };

/** An uploaded file's address for a page that is itself on air. The file takes a
 *  frame for the editor (sample names, faded unfilled pieces) unless told. */
export const onAirUrl = (url) => (url ? `${url}${url.includes('?') ? '&' : '?'}air=1` : url);

export const stackKey = (entry) => `${entry.type}:${entry.type === 'element' ? entry.kind : entry.id}`;

/**
 * The next set of mounted things, from the last one and a feed.
 *
 * `z` is the server's order. The array keeps the order things first appeared
 * in: moving an iframe in the document reloads it, so nothing is ever moved,
 * only restacked. Something a layer holds (`slot`) is in the same stack, under
 * the same key, so loading it into a layer never draws it again from nothing.
 * `seen` is the last feed the thing was on air in.
 */
export function mergeStack(before, feed) {
  const list = feed.program || [];
  const wanted = new Map(list.map((entry, at) => [stackKey(entry), { entry, z: 10 + at }]));
  const next = [];
  for (const item of before) {
    const now = wanted.get(item.key);
    if (now) {
      next.push({ key: item.key, ...now, seen: feed, leaving: false });
      wanted.delete(item.key);
    } else {
      next.push(item.leaving ? item : { ...item, leaving: true });
    }
  }
  for (const [key, now] of wanted) next.push({ key, ...now, seen: feed, leaving: false });
  return next;
}

/** The feed a graphic on its way out is drawn from: itself, switched off. */
export function switchedOff(feed, seen, kind) {
  const from = feed.elements?.[kind] ? feed : seen;
  return {
    ...from,
    elements: { ...from.elements, [kind]: { ...from.elements?.[kind], active: false } },
  };
}
