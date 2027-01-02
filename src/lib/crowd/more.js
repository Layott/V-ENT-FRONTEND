// The eight games added after the first seven: what the server says about each,
// turned into what the stage and the phone draw. Pure, like scene.js. Only what
// the server sent is passed on, so nothing secret can be drawn early.

export const MORE = new Set(['predictions', 'this_or_that', 'finish_it', 'find_it',
  'pairs', 'bingo', 'imposter', 'card_table']);
/** They end by themselves when their time is up, as the tapping games do. */
export const CLOCK = new Set(['pairs', 'bingo', 'card_table']);

/** The ready pictures of Match the pairs, 0 to 7, each drawn in a box of 100. */
export const FACES = [
  'M50 8a42 42 0 1 1 0 84a42 42 0 1 1 0-84z',
  'M14 14h72v72H14z',
  'M50 10L92 86H8z',
  'M50 6L90 50L50 94L10 50z',
  'M50 6l12 28 30 3-23 20 7 30-26-16-26 16 7-30-23-20 30-3z',
  'M36 10h28v26h26v28H64v26H36V64H10V36h26z',
  'M62 8a44 44 0 1 0 30 62a34 34 0 1 1-30-62z',
  'M56 4L18 56h26l-6 40 42-56H52z',
];

/** The four shapes of Empty hands, each drawn in a box of 100. */
export const SHAPES = {
  drum: 'M18 24c0-8 14-14 32-14s32 6 32 14l-8 58c-4 6-13 8-24 8s-20-2-24-8z',
  leaf: 'M86 12C40 12 14 36 14 66c0 8 2 16 6 22c6-24 20-40 40-50c-16 14-26 30-30 52c34 4 56-26 56-78z',
  sun: 'M50 28a22 22 0 1 1 0 44a22 22 0 1 1 0-44zM45 2h10v18H45zM45 80h10v18H45zM2 45h18v10H2zM80 45h18v10H80zM13 20l7-7 13 13-7 7zM74 67l13 13-7 7-13-13zM80 13l7 7-13 13-7-7zM26 67l7 7-13 13-7-7z',
  wave: 'M4 40c12-16 24-16 36 0s24 16 36 0c6-8 12-11 20-10v22c-8-1-14 2-20 10c-12 16-24 16-36 0s-24-16-36 0z',
};

/** "drum-9" is a shape and a number; "wild-2" has neither. */
export function cardOf(card) {
  const [shape, n] = String(card || '').split('-');
  return SHAPES[shape] ? { shape, n: Number(n) } : { shape: 'wild', n: 0 };
}

const ms = (value) => (value ? Date.parse(value) : 0);
const left = (value, now) => Math.max(0, (ms(value) - now) / 1000);

const MAPPERS = {
  predictions: (play, game) => ({
    ask: play.text, opts: play.options, right: play.answer ?? null,
    // What the room's right picks were paid, as the server counted it.
    paid: Math.max(0, ...(game.standings || []).map((r) => r.gained || 0)),
  }),
  this_or_that: (play, game, { photo }) => ({
    ask: play.text, opts: play.options.map((o) => o.text),
    images: play.options.map((o) => photo(o.picture)),
  }),
  finish_it: (play) => ({
    before: play.before, after: play.after, opts: play.options, right: play.answer ?? null,
  }),
  find_it: (play, game, { photo }) => ({
    ask: play.text, image: photo(play.picture), spot: play.spot || null,
  }),
  pairs: (play, game) => ({
    pairs: play.pairs, words: play.faces, faces: FACES, finished: play.finished,
    // Which pairs lie open on the stream says how far the leader is, no more.
    open: Math.round((game.standings?.[0]?.points || 0) / 100),
  }),
  bingo: (play, game, { now }) => ({
    numbers: play.numbers, balls: play.balls, total: play.total, claimed: play.claimed,
    // Whoever has it, first first, with their card and the rows they filled.
    won: play.won || [], full: play.claimed >= play.winners,
    // How long ago the last one fell.
    age: play.next_at ? Math.max(0, play.every - (ms(play.next_at) - now) / 1000) : 99,
  }),
  imposter: (play, game, { photo }) => ({
    n: play.round, rounds: play.rounds, topic: play.topic, turn: play.turn, vote: play.vote,
    typed: play.typed, first: game.step === 1,
    chairs: play.chairs.map((c) => ({ ...c, look: c.chair * 7 + 5, photo: photo(c.picture) })),
    clues: play.clues, imposter: play.imposter ?? null, word: play.word ?? null, voided: !!play.void,
  }),
  card_table: (play, game, { photo, now }) => ({
    chairs: play.chairs.map((c) => ({ ...c, look: c.chair * 7 + 5, photo: photo(c.picture) })),
    turn: play.turn, due: left(play.due_at, now), top: cardOf(play.top), shape: play.shape,
    pile: play.pile, last: play.last, over: play.over, winners: play.winners || [],
    backing: left(play.backing_until, now), shapes: SHAPES,
  }),
};

/** What the stage needs for one of the eight, on top of what every scene has. */
export function moreScene(game, kit) {
  if (!MORE.has(game.kind) || !game.play) return {};
  return { counts: game.counts || null, p: MAPPERS[game.kind](game.play, game, kit) };
}
