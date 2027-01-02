'use client';

// The thumb's own count. It moves at once, and a running total goes to the
// server every `send_every` milliseconds while it changed and once more at the
// close, so a lost request costs nothing: the next one carries it.
import { useCallback, useEffect, useRef, useState } from 'react';
import { crowd, showPath } from '@/lib/crowd/api';
import { phaseNow, TAPS } from '@/lib/crowd/scene';

/** The server still takes a count this long after the close. */
const LATE = 700;
/** This close to the end the count goes at once, whatever is still on its way. */
const LAST = 200;

export default function useTaps({ slug, secret, state, mine, now, onLost }) {
  const own = useRef({ n: 0, hits: [], near: [], photo: null });
  const counter = useRef(null);
  const latest = useRef(state);
  const lost = useRef(onLost);
  const sent = useRef({ id: null, n: 0, flying: 0, at: 0, busy: 0, wait: 0, hold: 0 });
  const [rank, setRank] = useState(null);
  useEffect(() => { latest.current = state; lost.current = onLost; });

  const gameId = state?.game_id ?? null;
  if (sent.current.id !== gameId) {
    sent.current = { id: gameId, n: 0, flying: 0, at: 0, busy: 0, wait: 0, hold: 0 };
    Object.assign(own.current, { n: 0, hits: [], near: [] });
  }

  // A reload in the middle of a game carries on from what the server has.
  const kept = mine && mine.game_id === gameId ? mine.seat?.taps || 0 : 0;
  if (kept > own.current.n) { own.current.n = kept; sent.current.n = kept; }
  const seatRank = mine && mine.game_id === gameId ? mine.seat?.rank ?? null : null;
  useEffect(() => { setRank(seatRank); }, [seatRank, gameId]);

  const press = useCallback(() => {
    const game = latest.current?.game;
    const at = now();
    if (!game || !TAPS.has(game.kind) || phaseNow(game, at) !== 'open') return;
    const goal = game.live?.goal;
    if (goal && own.current.n >= goal) return;
    own.current.n += 1;
    own.current.hits = [...own.current.hits.filter((x) => at / 1000 - x < 1.2), at / 1000];
    if (counter.current) counter.current.textContent = own.current.n;
    navigator.vibrate?.(12);
  }, [now]);

  const taps = TAPS.has(state?.game?.kind);
  useEffect(() => {
    if (!secret || !taps) return undefined;
    const tick = async () => {
      const { game, send_every: every } = latest.current || {};
      const book = sent.current;
      if (!game || own.current.n <= book.n) return;
      const at = now();
      const closes = Date.parse(game.closes_at);
      // The last word does not wait its turn: it is a running total, so one
      // sent beside a request still on its way can only add to it.
      const last = closes - at <= LAST;
      if (last) {
        if (at - closes >= LATE || at - book.at < 100) return;
        if (book.busy && own.current.n <= book.flying) return;
      } else if (book.busy || phaseNow(game, at) !== 'open' || at - book.at < every || at < book.hold) return;
      const count = own.current.n;
      book.busy += 1;
      book.flying = count;
      book.at = at;
      try {
        const got = await crowd(showPath(slug, 'taps/'), { body: { count }, player: secret });
        book.n = Math.max(book.n, count);
        book.wait = 0;
        own.current.near = got.near || [];
        setRank(got.rank);
      } catch (err) {
        book.flying = book.n;
        if (err.code === 'CROWD_CLOSED') book.n = count;
        else if (err.code === 'CROWD_NOT_IN') { book.n = count; lost.current?.(); }
        else {
          // Refused or lost: ask less often until it goes through.
          book.wait = Math.min(8000, (book.wait || every) * 2);
          book.hold = now() + book.wait;
        }
      } finally {
        book.busy -= 1;
      }
      // Whatever was tapped while that was away goes now if the game is closing.
      if (closes - now() <= LAST) tick();
    };
    const id = setInterval(tick, 100);
    return () => clearInterval(id);
  }, [slug, secret, taps, now]);

  return { own, counter, press, rank };
}
