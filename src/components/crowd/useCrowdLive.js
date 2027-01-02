'use client';

// The public state of a show, asked for again and again, and the server's clock.
//
// Every beat is timed from the server's own times, so a phone whose clock is
// four minutes wrong still opens its question with everybody else.
import { useCallback, useRef } from 'react';
import useLiveData from '@/lib/useLiveData';
import { crowd, showPath } from '@/lib/crowd/api';

const inPlay = (state) => state?.game?.phase === 'ready' || state?.game?.phase === 'open';

/**
 * `every` is how often to ask while a game is being played, `rest` how slowly it
 * may drift to when nothing is. `rest` stays under the three seconds a game is
 * announced before it opens, or a phone would miss the start.
 */
export default function useCrowdLive(slug, { every = 1000, rest = 2200, enabled = true, screen = false } = {}) {
  const heard = useRef([]);
  const clock = useRef(0);
  const live = useLiveData(async ({ signal }) => {
    const sent = Date.now();
    // The stream screen asks for its own copy; phones share one a second.
    const state = await crowd(showPath(slug, screen ? 'live/?screen=1' : 'live/'), { signal });
    const back = Date.now();
    // A shared answer can be a second old, which only ever puts its time behind.
    // So the furthest ahead of the last few is the truest, plus the way back.
    heard.current = [...heard.current.slice(-39), { off: Date.parse(state.now) - back, trip: back - sent }];
    const quick = Math.min(400, ...heard.current.map((h) => h.trip));
    clock.current = Math.max(...heard.current.map((h) => h.off)) + quick / 2;
    return state;
  }, [slug, screen], { interval: every, maxInterval: rest, enabled, changed: inPlay });
  /** The server's time now, in milliseconds. Steady: safe to call in a frame. */
  const now = useCallback(() => Date.now() + clock.current, []);
  return { ...live, state: live.data, now };
}
