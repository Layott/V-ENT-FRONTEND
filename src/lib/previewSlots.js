'use client';

// A small pool of live preview slots, so a long list of overlay cards never
// mounts dozens of real overlay pages at once.
//
// Each uploaded overlay is a scripted page of about 1.3 MB that polls the feed
// every few seconds. Thirty cards in view at once is about 40 MB of HTML and
// thirty feed polls per cycle, on a server that the OBS sources are already
// polling during a live event. A group allows `limit` live previews at a time.
// A card without a slot rests, and can take one by being pressed, which hands
// the oldest live card's slot over.

import { useCallback, useEffect, useState } from 'react';

//: The live previews of a page share these places, whoever draws them: the
//: ready overlays and the organiser's own tiles together (inbox 725).
export const PAGE_PREVIEWS = { group: 'page', most: 6 };

const groups = new Map();

function group(name) {
  if (!groups.has(name)) groups.set(name, { order: [], listeners: new Set() });
  return groups.get(name);
}

function emit(g) {
  g.listeners.forEach((fn) => fn());
}

/** Give `id` a slot now, taking the oldest one's when all are in use. For a
    press from outside the preview itself. */
export function takeSlot(name, id, limit = 4) {
  if (!name) return;
  const g = group(name);
  if (g.order.includes(id)) return;
  while (g.order.length >= limit) g.order.shift();
  g.order.push(id);
  emit(g);
}

export function useSlot(name, id, wanted, limit = 4) {
  const [, bump] = useState(0);

  useEffect(() => {
    if (!name) return undefined;
    const g = group(name);
    const fn = () => bump((n) => n + 1);
    g.listeners.add(fn);
    return () => { g.listeners.delete(fn); };
  }, [name]);

  // Take a free slot when the card is wanted, give it back when it is not.
  useEffect(() => {
    if (!name) return undefined;
    const g = group(name);
    const has = g.order.includes(id);
    if (wanted && !has && g.order.length < limit) {
      g.order.push(id);
      emit(g);
    } else if (!wanted && has) {
      g.order = g.order.filter((x) => x !== id);
      emit(g);
    }
    return undefined;
  });

  useEffect(() => {
    if (!name) return undefined;
    return () => {
      const g = group(name);
      if (g.order.includes(id)) {
        g.order = g.order.filter((x) => x !== id);
        emit(g);
      }
    };
  }, [name, id]);

  const take = useCallback(() => takeSlot(name, id, limit), [name, id, limit]);

  if (!name) return { live: wanted, take };
  return { live: wanted && group(name).order.includes(id), take };
}
