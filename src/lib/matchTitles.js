// Each match's name in the bracket's own words for its round, by match id:
// the group in front, and the number where the round holds more than one.
// The match list and every "this is what would be undone" preview read it, so
// a Final is not "Round 3, match 1" in one of them (B4a review, finding 17).

import { roundTitle } from '@/components/view-tournament/bracket-visualizer/BracketVisualizer';
import { matchName } from '@/lib/matchName';

export function matchTitles(tt, rounds, format) {
  const sideOf = r => r.bracket_side || r.matches?.[0]?.bracket_side || 'winners';
  const groupOf = r => r.group_number || r.matches?.[0]?.group_number || null;
  const titles = new Map();
  (rounds || []).forEach(r => {
    const peers = rounds.filter(x => sideOf(x) === sideOf(r) && groupOf(x) === groupOf(r));
    const title = roundTitle(tt, r, peers.indexOf(r), peers.length, sideOf(r), format);
    const group = groupOf(r)
      ? tt('bracket.groupN', 'Group {g}').replace('{g}', String.fromCharCode(64 + groupOf(r))) : '';
    (r.matches || []).forEach(m => {
      const own = matchName(tt, {
        ...m, round: r.round, side: m.bracket_side || sideOf(r),
      }, format);
      const name = own || (r.matches.length === 1 ? title
        : `${title}, ${tt('console.matchN', 'match {n}').replace('{n}', () => m.match_number)}`);
      titles.set(m.match_id, [group, name].filter(Boolean).join(' · '));
    });
  });
  return titles;
}
