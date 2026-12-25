// The ready overlays, sorted for finding one. The formats, games and moments are
// the server's lists (GET overlay-library/); nothing here names a format.

import { MIN_SCORE, bestScore, normalise } from '../../lib/fuzzy.js';

//: The two things that own overlays. A game key equal to one of these ("event")
//: means the formats made for that owner.
const OWNERS = ['tournament', 'event'];

const ANY = 'any';

/** The game chips a shelf offers. An event's console has no game to choose, a
    tournament's never offers events, and nor does a list of event designs. */
export function gamesFor(games, formats, kind) {
  if (kind === 'event' || !formats.some((f) => f.for.includes('tournament'))) return [];
  return games.filter((g) => !kind || !OWNERS.includes(g.key));
}

/** The formats that fit one game. A format for any game fits every game. */
export function forGame(formats, game) {
  if (!game || game === ANY) return formats;
  if (OWNERS.includes(game)) return formats.filter((f) => f.for.includes(game));
  return formats.filter((f) => f.for.includes('tournament')
    && (f.games.includes(game) || f.games.includes(ANY)));
}

/** `[{key, label, formats}]`: each format under its first moment, in the
    server's order of moments, the ones made for the chosen game first. */
export function byMoment(formats, moments, game) {
  const made = (f) => (game && game !== ANY && f.games.includes(game) ? 0 : 1);
  return moments
    .map((m) => ({
      ...m,
      formats: formats.filter((f) => f.moments[0] === m.key)
        .sort((a, b) => made(a) - made(b)),
    }))
    .filter((m) => m.formats.length > 0);
}

//: How many of one moment are shown before "Show all".
export const FIRST = 6;

//: Words people type for a design that is called something else.
const ALSO = {
  vs: ['versus', 'head to head'],
  versus: ['head to head'],
  scoreboard: ['score bar', 'score bug', 'score'],
  'score bug': ['score bar'],
  'lower third': ['name strap'],
  countdown: ['starting soon'],
  standings: ['table'],
  table: ['standings'],
  winner: ['champion'],
  sponsor: ['partner'],
  intro: ['starting soon', 'doors open'],
  break: ['be right back'],
  ticker: ['crawl'],
};

const labelsOf = (keys, list) => keys.map((k) => list.find((x) => x.key === k)?.label || '');

//: A sentence or a heading has to fit more closely than a name does: letters
//: in order alone would find nearly anything in one.
const LOOSE = 0.7;
//: A name that holds the words, or all but a typo.
const CLOSE = 0.65;

/** The formats a search finds: names first, then moments and games, then what
    the description says. */
export function searchFormats(formats, query, games, moments) {
  const words = normalise(query);
  if (!words) return formats;
  const also = ALSO[words] || ALSO[words.replace(/s$/, '')] || [];
  const rank = (f) => {
    const name = bestScore(words, [f.name]);
    if (name >= CLOSE) return 4 + name;
    // What the word means to people, before a loose likeness of spelling.
    const meant = also.findIndex((a) => normalise(f.name).includes(a));
    if (meant >= 0) return 4 - meant / 10;
    if (name >= MIN_SCORE) return 2.5 + name;
    const group = bestScore(words, [...labelsOf(f.moments, moments), ...labelsOf(f.games, games)]);
    if (group >= LOOSE) return 2 + group;
    const says = bestScore(words, [f.says]);
    return says >= LOOSE ? 1 + says : 0;
  };
  return formats.map((f, i) => [rank(f), i, f]).filter((r) => r[0] > 0)
    .sort((a, b) => b[0] - a[0] || a[1] - b[1]).map((r) => r[2]);
}

/** The games a format was made for, in words, when the tournament is another
    kind; else ''. Nothing is said about a tournament whose kind is not known. */
export function otherGame(format, tournament, games) {
  const kind = gameOfTournament(tournament);
  if (kind === ANY || format.games.includes(ANY) || format.games.includes(kind)) return '';
  const battleRoyaleOnly = format.games.every((g) => g === 'battle_royale');
  if (!tournament.game_kind && kind !== 'battle_royale' && !battleRoyaleOnly) return '';
  if (format.games.includes('one_v_one') && tournament.participant_type === 'individual') return '';
  return labelsOf(format.games.filter((g) => !OWNERS.includes(g)), games)
    .filter(Boolean).map((l) => l.toLowerCase()).join(', ');
}

/** 'event' or 'tournament' when another format has the same name, so that each
    page can say which it is; else ''. */
export function twinOf(format, formats) {
  const twin = formats.some((f) => f.slug !== format.slug && f.name === format.name);
  if (!twin) return '';
  return format.for.includes('tournament') ? 'tournament' : 'event';
}

/** Which design is previewed and added: the console's own kind, else the
    tournament one where there is one. */
export const kindFor = (format, kind) => kind || (format.for.includes('tournament') ? 'tournament' : 'event');

/** The game a tournament opens the shelf on, from what the server says about
    it. Anything it does not say stays "any". */
export function gameOfTournament(t) {
  if (!t) return ANY;
  if (t.format === 'battle_royale' || t.bracket_type === 'battle_royale') return 'battle_royale';
  if (t.game_kind) return t.game_kind;
  if (t.participant_type === 'individual') return 'one_v_one';
  return ANY;
}
