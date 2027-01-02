// What the server says about a crowd game, turned into what the stage draws
// (inbox 766, 773, 776). Pure: no fetch, no React, no clock of its own, so
// scripts/test-crowd-scene.mjs can read every beat of every game.
//
// The server owns the time. Every beat is counted from `beat_at`, so a stream
// screen opened late is on the same frame as the one that was open all along.

import { CLOCK, moreScene } from './more.js';

/** How long the wheel turns before the name it stopped on may be said. */
export const SPIN = 6.5;
/** A result stays this long, then the screen goes back to inviting people. */
export const REST = 25;
/** Names a wheel can carry and still be read. */
const WHEEL_MOST = 48;
/** How many rows the scores between questions have room for. */
const ROWS = 5;

const STAGE_NAME = {
  trivia: 'trivia', last_standing: 'last', tug_of_war: 'tug', sprint: 'sprint',
  penalty: 'penalty', higher_lower: 'hilo', wheel: 'wheel',
  predictions: 'predictions', this_or_that: 'this_or_that', finish_it: 'finish_it', find_it: 'find_it',
  pairs: 'pairs', bingo: 'bingo', imposter: 'imposter', card_table: 'card_table',
};
export const TAPS = new Set(['tug_of_war', 'sprint']);
export const SIDES = new Set(['tug_of_war', 'penalty']);

const ms = (value) => (value ? Date.parse(value) : 0);
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** A steady number for a piece of text, so every screen scatters alike. */
export const seedOf = (text) => [...String(text || '')]
  .reduce((a, ch) => (a * 31 + ch.charCodeAt(0)) % 9973, 7);

/** Where the game is right now: ready, open, closed, held, shown, spinning, done, or none. */
export function phaseNow(game, now) {
  if (!game || game.phase === 'waiting') return 'none';
  if (game.phase === 'done') {
    return game.kind === 'wheel' && now < ms(game.beat_at) + SPIN * 1000 ? 'spinning' : 'done';
  }
  if (game.phase === 'revealed') return 'shown';
  if (game.phase === 'held') return 'held';
  if (now < ms(game.opens_at)) return 'ready';
  return now <= ms(game.closes_at) ? 'open' : 'closed';
}

/** Seconds left to answer or tap. 0 once it has closed. */
export const leftOf = (game, now) => Math.max(0, (ms(game?.closes_at) - now) / 1000);

/** A finished game gives the screen back after a while, unless nothing follows. */
export function resting(state, now) {
  const game = state?.game;
  if (phaseNow(game, now) !== 'done' || state.status !== 'live') return false;
  const end = ms(game.beat_at) + (game.kind === 'wheel' ? SPIN * 1000 : 0);
  return now > end + REST * 1000;
}

const person = (photo) => (row) => row && ({
  id: row.player, name: row.name, look: row.number * 7 + 5, team: row.team,
  n: row.taps ?? row.points ?? 0, rate: row.rate ?? 0, photo: photo(row.picture),
});

/** Scores before and after this round, for the climb. */
export function climb(standings, photo = () => null) {
  const rows = (standings || []).slice(0, ROWS).map((r, to) => ({
    name: r.name, photo: photo(r.picture), look: r.number * 7 + 5, to,
    now: r.points, was: r.points - (r.gained || 0),
  }));
  const before = [...rows].sort((a, b) => b.was - a.was || a.to - b.to);
  rows.forEach((r) => { r.from = before.indexOf(r); });
  return rows;
}

/** The names on the wheel and which of them it stops on. A very long list turns
 *  as a sample that always holds the one picked; the server has already picked. */
export function wheelOf(result) {
  const entries = result?.entries || [];
  const [first = 0, ...rest] = result?.picked || [];
  if (entries.length <= WHEEL_MOST) {
    return { names: entries, won: first, also: rest.map((i) => entries[i]), outOf: entries.length };
  }
  const start = clamp(first - (first % WHEEL_MOST), 0, entries.length - WHEEL_MOST);
  return {
    names: entries.slice(start, start + WHEEL_MOST), won: first - start,
    also: rest.map((i) => entries[i]), outOf: entries.length,
  };
}

/**
 * The scene for `CrowdStage.draw`, the seconds since its beat began, and a key
 * that changes when the beat does.
 *
 * `dress` is what the page adds: {how(kind), prize(prizes, sponsor), won(prizes), note(state), qr,
 * address, photo(url)}.
 */
export function sceneOf(state, now, dress) {
  const photo = dress.photo || (() => null);
  const who = person(photo);
  const game = state.game;
  const phase = phaseNow(game, now);
  const clock = now / 1000;
  const base = {
    clock, players: state.players, code: state.code, address: dress.address, qr: dress.qr,
    tiktok: state.platform === 'tiktok', sub: state.name, prize: '', won: '',
    note: dress.note?.(state) || '', seed: seedOf(state.slug),
  };
  if (phase === 'none' || resting(state, now)) {
    const next = state.next;
    const since = phase === 'none' ? ms(state.started_at) : ms(game.beat_at) + REST * 1000;
    return {
      key: `lobby:${next?.title || ''}`, t: Math.max(0, (now - since) / 1000),
      scene: {
        ...base, game: 'lobby', beat: 'lobby', title: next?.title || state.name, sub: next ? state.name : '',
        how: next ? dress.how(next.kind) : dress.how('none'),
        prize: dress.prize?.(next?.prizes, state.sponsor) || '',
      },
    };
  }

  const taps = TAPS.has(game.kind);
  const beat = { ready: 'open', open: 'open', closed: taps || CLOCK.has(game.kind) ? 'open' : 'closed',
    held: 'held', shown: 'shown', spinning: 'open', done: 'done' }[phase];
  const begun = ms(game.beat_at) + (phase === 'done' && game.kind === 'wheel' ? SPIN * 1000 : 0);
  const live = game.live || {};
  const scene = {
    ...base, game: STAGE_NAME[game.kind], beat, n: game.step, title: game.title,
    left: phase === 'ready' ? (ms(game.closes_at) - ms(game.opens_at)) / 1000 : leftOf(game, now),
    dur: Math.max(0.1, (ms(game.closes_at) - ms(game.opens_at)) / 1000),
    lead: (ms(game.opens_at) - ms(game.beat_at)) / 1000, spin: SPIN,
    answered: live.players != null && live.answered != null
      ? { count: live.answered, total: live.players, latest: live.latest } : null,
    teams: (live.sides || state.teams || []).map((side) => ({
      name: side.name, size: side.players, rate: side.rate || 0,
      top: (side.top || []).map(who), least: side.least ? who(side.least) : null,
    })),
    rows: [], winner: null, won: phase === 'done' ? dress.won?.(game.prizes) || '' : '',
  };

  if (game.question) {
    const q = game.question;
    scene.q = {
      n: game.step, total: game.steps, text: q.text, opts: q.options,
      right: q.answer ?? null, counts: game.counts || q.options.map(() => 0),
    };
  }
  if (game.floor) {
    Object.assign(scene, {
      entered: Math.max(1, game.floor.entered), earlier: game.floor.earlier,
      before: game.floor.before, after: game.floor.after ?? game.floor.before,
      seed: seedOf(state.slug) + game.step,
    });
  }
  if (game.kick) {
    const k = game.kick;
    const shown = k.result;
    scene.pen = {
      n: game.step, total: game.steps, shooter: k.side, before: k.before, goals: k.goals,
      aim: shown?.aim || [0, 0, 0], shot: shown ? shown.shot - 1 : 0, dive: shown ? shown.dive - 1 : 0,
    };
  }
  if (game.cards) {
    const d = game.cards;
    scene.hl = {
      n: game.step, total: game.steps, card: d.card, next: d.next, trail: d.seen.slice(-16),
      counts: game.counts || [0, 0], right: d.answer,
    };
  }
  if (game.kind === 'tug_of_war') {
    scene.place = clamp(50 - (game.rope?.place || 0) / 2, 8, 92);
    scene.tie = phase === 'done' && game.result?.winner == null;
    // A result by a hair still has a winner on screen.
    if (phase === 'done' && !scene.tie) {
      scene.place = game.result.winner === 0 ? Math.max(51, scene.place) : Math.min(49, scene.place);
    }
  }
  if (game.kind === 'sprint') {
    const runners = (live.top || []).map(who);
    scene.race = {
      goal: live.goal || 1, size: live.players || 0, runners,
      least: live.least ? who(live.least) : null,
    };
    scene.rows = runners.slice(0, 3).map((r, to) => ({ ...r, from: to, to, was: r.n, now: r.n }));
  } else {
    scene.rows = climb(game.standings, photo);
  }
  if (game.kind === 'last_standing' && game.standings?.length) scene.winner = who(game.standings[0]);
  if (game.kind === 'wheel') Object.assign(scene, wheelOf(game.result));
  Object.assign(scene, moreScene(game, { photo, now }));
  // A round of Imposter is many steps: only a new round cuts the picture.
  if (scene.p?.n) scene.n = scene.p.n;
  return {
    key: [state.game_id, game.step, beat].join(':'),
    t: Math.max(0, (now - begun) / 1000), scene,
  };
}

/**
 * How one player is doing, for `CrowdStage.me`: wait, ready, play, picked,
 * right, wrong, out, won or lost. Right and wrong come from the server and only
 * once everybody has been told.
 */
export function standingOf(state, mine, now) {
  const game = state?.game;
  const phase = phaseNow(game, now);
  if (!mine || phase === 'none' || phase === 'spinning') return 'wait';
  const fresh = mine.game_id === state.game_id;
  const answer = fresh && mine.answer?.step === game.step ? mine.answer : null;
  const out = fresh && game.kind === 'last_standing' && mine.seat?.out;
  if (phase === 'done') {
    if (SIDES.has(game.kind)) {
      if (game.result?.winner == null || mine.team == null) return 'wait';
      return game.result.winner === mine.team ? 'won' : 'lost';
    }
    if (game.kind === 'sprint') return game.live?.top?.[0]?.player === mine.player ? 'won' : 'wait';
    return fresh && mine.won ? 'won' : 'wait';
  }
  if (out && phase !== 'shown') return 'out';
  if (phase === 'ready') return 'ready';
  if (phase === 'held') return answer ? 'picked' : 'wait';
  if (TAPS.has(game.kind)) return phase === 'open' ? 'play' : 'wait';
  if (phase === 'open') return answer ? 'picked' : 'play';
  if (phase === 'closed') return answer ? 'picked' : 'wait';
  if (out) return 'out';
  if (!answer) return 'wait';
  if (answer.correct == null) return 'picked';
  return answer.correct ? 'right' : 'wrong';
}

/** What the phone's own picture is drawn from. `own` is {n, hits, photo, near}:
 *  the count and the times of taps come from the thumb, never from the server. */
export function meOf(state, mine, now, own) {
  const game = state?.game;
  const who = person(own.photoOf || (() => null));
  const all = game?.kind === 'tug_of_war'
    ? (game.live?.sides || []).flatMap((side) => side.top || [])
    : own.near?.length ? own.near : game?.live?.top || [];
  return {
    game: STAGE_NAME[game?.kind] || 'lobby', state: standingOf(state, mine, now),
    clock: now / 1000, side: mine?.team === 1 ? 1 : 0, look: (mine?.number || 0) * 7 + 5,
    photo: own.photo || null, n: own.n || 0, hits: own.hits || [],
    place: clamp(50 - (game?.rope?.place || 0) / 2, 8, 92), goal: game?.live?.goal || 1,
    near: all.filter((row) => row.player !== mine?.player).map(who),
  };
}

/** The address that plays this stream inside our page, or null when it cannot
 *  be played there (TikTok, Instagram, or a link we do not know). */
export function embedOf(address, parent) {
  let url;
  try { url = new URL(address); } catch { return null; }
  const host = url.hostname.replace(/^(www|m)\./, '');
  const part = url.pathname.split('/').filter(Boolean);
  const safe = (v) => (/^[\w-]{2,64}$/.test(v || '') ? v : null);
  if (host === 'youtu.be' || host === 'youtube.com') {
    const id = safe(host === 'youtu.be' ? part[0]
      : url.searchParams.get('v') || (['live', 'embed', 'shorts'].includes(part[0]) ? part[1] : ''));
    return id && `https://www.youtube.com/embed/${id}?autoplay=1&mute=1&playsinline=1`;
  }
  if (host === 'twitch.tv') {
    const channel = safe(part[0]);
    if (!channel || part[0] === 'videos') return null;
    return `https://player.twitch.tv/?channel=${channel}&parent=${encodeURIComponent(parent)}&muted=true`;
  }
  if (host === 'kick.com') {
    const channel = safe(part[0]);
    return channel && `https://player.kick.com/${channel}?autoplay=true&muted=true`;
  }
  return null;
}
