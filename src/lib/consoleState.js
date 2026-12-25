// What the organiser's console shows, decided in one place (inbox 720, B4a):
// whether the bracket is still to be drawn, what "Needs you" adds to the
// server's list, the order of Match Control's list, and who can be moved
// inside a drawn bracket. Pure, so scripts/test-console-state.mjs can hold it.
// The server decides what is allowed; this only keeps off the screen what it
// would refuse.

const OPEN = new Set(['scheduled', 'in_progress', 'pending_opponent_confirm', 'disputed']);
const RANK = { disputed: 0, pending_opponent_confirm: 1, in_progress: 2, scheduled: 3 };
const OVER = new Set(['completed', 'cancelled']);

const both = m => Boolean(m.p1 && m.p2);

/** A match the console still has something to do with. */
export const isOpen = m => OPEN.has(m.status);

/**
 * Match Control's three piles: what can be played now (a problem first, then
 * what is waiting, then what is on), what waits for a side, and what is over.
 */
export function sortMatches(matches, byTime = false) {
  const place = m => (Number(m.round) || 0) * 10000 + (Number(m.match_number) || 0);
  const when = m => (m.scheduled_at ? Date.parse(m.scheduled_at) : Infinity);
  const inOrder = (a, b) => {
    if (byTime && when(a) !== when(b)) return when(a) < when(b) ? -1 : 1;
    if (byTime) {
      return String(a.wave || '').localeCompare(String(b.wave || ''), undefined, { numeric: true })
        || String(a.station || '').localeCompare(String(b.station || ''), undefined, { numeric: true })
        || place(a) - place(b);
    }
    return place(a) - place(b);
  };
  const ready = matches.filter(m => isOpen(m) && both(m))
    .sort((a, b) => (byTime ? inOrder(a, b) : (RANK[a.status] - RANK[b.status]) || inOrder(a, b)));
  const waiting = matches.filter(m => isOpen(m) && !both(m)).sort(inOrder);
  const finished = matches.filter(m => !isOpen(m)).sort(inOrder);
  return { ready, waiting, finished };
}

/** The matches waiting to be recorded. A disputed one is listed as a dispute. */
export function toRecord(matches) {
  return sortMatches(matches).ready.filter(m => m.status !== 'disputed');
}

/**
 * Where the one-format draw box stands: null when it has no place here, 'draft'
 * when the tournament is still a draft, 'draw' when the bracket is to be made.
 * A plan in stages draws from the plan, and a battle royale from its console.
 */
export function drawBoxState({ status, drawn, staged, battleRoyale }) {
  if (drawn || staged || battleRoyale || OVER.has(status)) return null;
  return status === 'draft' ? 'draft' : 'draw';
}

/** How many are needed and how many are still missing. The server's own rule:
 *  two, the tournament's minimum, and what the format itself takes. */
export function entrantsNeeded({ confirmed, tournamentMin, formatMin }) {
  const need = Math.max(2, Number(tournamentMin) || 0, Number(formatMin) || 0);
  return { need, missing: Math.max(0, need - (Number(confirmed) || 0)) };
}

/** Round one of a knockout: how many matches, how many byes. */
export function firstRound(format, entrants) {
  if (!['single_elimination', 'double_elimination'].includes(format) || entrants < 2) return null;
  let size = 2;
  while (size < entrants) size *= 2;
  return { matches: entrants - size / 2, byes: size - entrants };
}

/** Full, or no longer taking entries, with nothing drawn: time to draw. */
export function drawIsDue({ status, drawn, confirmed, capacity, closesAt, now = Date.now() }) {
  if (drawn || status === 'draft' || OVER.has(status)) return false;
  if (confirmed < 2) return false;
  if (status === 'registration_closed') return true;
  if (capacity > 0 && confirmed >= capacity) return true;
  return Boolean(closesAt) && Date.parse(closesAt) <= now;
}

/**
 * The people inside a drawn bracket, by registration id: who can trade places
 * (everything of theirs is still to play) and who can be replaced (something of
 * theirs is still to play). A table that pairs round by round keeps everybody
 * in it replaceable.
 */
export function bracketPeople(rounds, { pairedByRound = false } = {}) {
  const mine = new Map();
  (rounds || []).forEach(r => (r.matches || []).forEach(m => {
    [m.participant_1, m.participant_2].forEach(p => {
      if (!p?.registration_id) return;
      const row = mine.get(p.registration_id) || { movable: 0, held: 0 };
      // A bye only carried somebody on; nobody played it.
      if (m.status === 'scheduled' || (m.status === 'bye' && m.forfeit_reason !== 'both_no_show')) row.movable += 1;
      else row.held += 1;
      mine.set(p.registration_id, row);
    });
  }));
  const all = [...mine.keys()];
  return {
    all,
    swappable: all.filter(id => mine.get(id).movable > 0 && mine.get(id).held === 0),
    leaving: all.filter(id => mine.get(id).movable > 0 || pairedByRound),
  };
}

/** Match states with nothing left to play. */
export const ENDED = new Set(['completed', 'bye', 'walkover_p1', 'walkover_p2', 'cancelled']);

/** The finished groups that have already sent somebody on, so opening one
 *  again has something to take back. */
export function groupsToReopen(rounds, lines, stageId) {
  const sent = (lines || []).filter(l => String(l.source) === String(stageId) && l.fired_at);
  if (!sent.length) return [];
  const groups = new Map();
  (rounds || []).forEach(r => {
    if (!r.group_number) return;
    const done = (r.matches || []).every(m => ENDED.has(m.status));
    groups.set(r.group_number, (groups.get(r.group_number) ?? true) && done);
  });
  return [...groups.keys()].filter(g => groups.get(g) && sent.some(l => l.group == null || l.group === g))
    .sort((a, b) => a - b);
}

/** Every place a finished tournament wrote, best first. */
export function finalPlaces(rows) {
  return (rows || []).filter(r => Number(r.final_position) > 0)
    .sort((a, b) => a.final_position - b.final_position);
}
