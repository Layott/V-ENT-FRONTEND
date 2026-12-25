// What is happening to one entrant right now (inbox 720, N40, N41, K51).
// Pure, so scripts/test-player-state.mjs can hold it. The server's next actions
// say what may be pressed; the bracket says where the entrant stands; this
// picks the one box the page draws.

const OPEN = new Set(['scheduled', 'in_progress', 'pending_opponent_confirm', 'disputed']);
const DECIDED = new Set(['completed', 'walkover_p1', 'walkover_p2']);
const TABLE = new Set(['round_robin', 'league', 'league_phase', 'swiss', 'swiss_system', 'ladder',
  'aggregate_2v2', 'challenge_ladder', 'winner_stays_on']);

export const formatOf = f => String(f || '').trim().toLowerCase().replace(/[\s-]+/g, '_');

export const matchesOf = bracket => (bracket?.rounds || []).flatMap(r => r.matches || []);

const sideOf = (match, regId) => {
  if (match.participant_1?.registration_id === regId) return 1;
  if (match.participant_2?.registration_id === regId) return 2;
  return 0;
};

const byPlay = (a, b) => (a.round_number - b.round_number) || (a.match_number - b.match_number);

const RANK = { disputed: 0, pending_opponent_confirm: 1, in_progress: 2, scheduled: 3 };

/** The open match that matters most: a problem, then one to act on, then the next. */
export function currentMatch(matches, regId) {
  return matches
    .filter(m => OPEN.has(m.status) && sideOf(m, regId))
    .sort((a, b) => {
      const known = m => (m.participant_1 && m.participant_2 ? 0 : 1);
      return known(a) - known(b) || RANK[a.status] - RANK[b.status] || byPlay(a, b);
    })[0] || null;
}

export function placeOf(standings, regId) {
  return (standings || []).find(r => r.registration_id === regId)?.rank || null;
}

/** The result still waiting to be confirmed, from the match record. */
export const waitingReport = match => (match?.score_submissions || [])
  .find(s => !s.confirmed && s.period !== 'half') || null;

/**
 * Who sent the result that is waiting, from the match record and never from
 * what the viewer may press: 'you', 'your_side' (somebody else on it), 'them',
 * or 'unknown' when the record does not say which side it was. One person acts
 * for a side, so for that person a result they did not send is the other
 * side's.
 * @param {object} detail the match as `/tournament/match/<id>/` answers it
 */
export function reportFrom(detail) {
  const report = waitingReport(detail);
  if (!report) return 'unknown';
  if (report.mine) return 'you';
  const mySide = detail.your_side || detail.your_slot;
  if (report.side && mySide) return report.side === mySide ? 'your_side' : 'them';
  return detail.your_slot ? 'them' : 'unknown';
}

/** What somebody whose place here has ended is told. */
export function placeEndedWords(tt, why, refund = 0) {
  if (why === 'place_given_up') {
    return {
      title: tt('topbox.placeGivenUp', 'Your place here was given up'),
      detail: tt('topbox.placeGivenUpDetail', 'It was declined or taken back, so you are not in this tournament. Ask the organiser about it.'),
      short: tt('tournament.placeGivenUp', 'Place given up'),
    };
  }
  return {
    title: tt('topbox.notAccepted', 'The organiser did not accept your entry'),
    detail: [
      tt('topbox.notAcceptedDetail', 'You are not in this tournament and you cannot register for it again. Ask the organiser about it.'),
      Number(refund) > 0 && tt('topbox.notAcceptedRefund', 'Your {n} VENT COINS are back in your wallet.')
        .replace('{n}', () => String(refund)),
    ].filter(Boolean).join(' '),
    short: tt('tournament.notAccepted', 'Entry not accepted'),
  };
}

/**
 * @returns {null | {kind: string, match?: object, side?: number, place?: number,
 *   round?: number, action?: object, from?: string, why?: string}}
 */
export function playerState({ status, entry, registered, actions = [], bracket, earlier = null, place: final = null,
  ended = null, report = 'unknown' }) {
  if (!entry && ended && status !== 'cancelled') return { kind: 'place_ended', why: ended };
  if (!entry) return registered && status !== 'draft' ? { kind: 'removed' } : null;
  if (status === 'cancelled') return { kind: 'cancelled' };
  const regId = entry.registration_id;
  const matches = matchesOf(bracket);
  if (status === 'completed') {
    const place = final || placeOf(bracket?.standings, regId);
    const neither = matches.some(m => m.forfeit_reason === 'both_no_show' && sideOf(m, regId));
    return { kind: place === 1 ? 'won' : 'finished', place, ...(neither ? { neither } : {}) };
  }
  if (entry.status === 'pending') return { kind: 'approval' };
  const checkIn = actions.find(a => a.action === 'check_in');
  if (checkIn) return { kind: 'check_in', action: checkIn };

  const format = formatOf(bracket?.bracket_type);
  const stages = bracket?.stages || [];
  const at = stages.findIndex(s => s.id === bracket?.stage_id);
  const stage = at >= 0 ? stages[at] : null;
  const later = at >= 0 && stages.slice(at + 1).length > 0;

  if (format === 'battle_royale') return { kind: status === 'live' ? 'lobbies' : 'in' };

  const open = currentMatch(matches, regId);
  if (open) {
    const side = sideOf(open, regId);
    const mine = actions.filter(a => a.match?.id === open.match_id);
    if (open.status === 'disputed') return { kind: 'disputed', match: open, side };
    if (open.status === 'pending_opponent_confirm') {
      // Only the person who acts for the other side is asked to confirm.
      return report === 'them' && entry.you_act !== false
        ? { kind: 'confirm', match: open, side }
        : { kind: 'sent', match: open, side, from: report };
    }
    if (!open.participant_1 || !open.participant_2) return { kind: 'waiting', match: open, side };
    return { kind: 'play', match: open, side, action: mine[0] || null };
  }

  if (matches.length === 0 && !stage?.drawn) {
    if (at > 0) return standingAfter(earlier, regId);
    return { kind: 'in' };
  }

  const mine = matches.filter(m => sideOf(m, regId)).sort(byPlay);
  const row = (bracket?.standings || []).find(r => r.registration_id === regId) || null;
  if (mine.length === 0 && !row) {
    if (at > 0) return standingAfter(earlier, regId);
    return { kind: matches.length ? 'not_drawn_in' : 'in' };
  }
  if (row?.status === 'eliminated') return { kind: 'out', place: row.rank || null };
  if (row?.status === 'qualified') return { kind: 'qualified' };

  if (TABLE.has(format)) {
    const stageDone = stage ? stage.status === 'complete' : false;
    if (!stageDone) return { kind: 'next_round' };
    return later ? { kind: 'next_stage' } : { kind: 'finished', place: row?.rank || null };
  }

  const last = [...mine].reverse().find(m => DECIDED.has(m.status) || m.status === 'bye');
  if (!last) return { kind: 'next_round' };
  if (last.winner_registration_id !== regId) {
    const side = sideOf(last, regId);
    return { kind: 'out', place: row?.rank || last.loser_place || null, round: last.round_number, match: last, side };
  }
  return later ? { kind: 'next_stage' } : { kind: 'next_round' };
}

/** Somebody who is not in the stage being played: what the stage before said. */
function standingAfter(earlier, regId) {
  const row = (earlier?.standings || []).find(r => r.registration_id === regId);
  if (row?.status === 'qualified') return { kind: 'next_stage' };
  return { kind: 'out', place: row?.rank || null };
}

/**
 * What to open after a result is in: for whoever records, the next match that
 * can be played, the one the winner walks into first; for a player, their own.
 */
export function nextMatch(matches, done, { regId = null } = {}) {
  const ready = m => (m.status === 'scheduled' || m.status === 'in_progress')
    && m.participant_1 && m.participant_2 && m.match_id !== done?.match_id;
  if (regId) return currentMatch(matches.filter(m => m.match_id !== done?.match_id), regId);
  const winner = done?.winner_registration_id;
  const list = matches.filter(ready).sort(byPlay);
  return list.find(m => winner && sideOf(m, winner)) || list[0] || null;
}

/** The winner, second and third of a finished tournament, from the
 *  `final_position` on each row of the participants list. */
export function podium(rows) {
  const at = n => (rows || []).filter(r => r.final_position === n);
  const first = at(1);
  if (!first.length) return null;
  return { first, second: at(2), third: at(3) };
}
