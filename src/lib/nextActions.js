// The words for what a person has to do next, and for what the people running
// a tournament have to settle (P4a, design section 12).
//
// The API sends instants and keys, never sentences (V-ENT-BACKEND
// vent_tournament/next_actions.py). This turns them into what the reader sees,
// in the language they chose, and every deadline goes through formatWithZone
// so the time is in their zone and the zone is named.

import { formatWithZone } from '@/lib/datetime';
import { titleOf } from '@/lib/formatDecision';

const when = (value) => (value ? formatWithZone(value) : '');

/** The sentence for one of the viewer's next actions (`for_viewer` row). */
export function nextActionText(tt, action) {
  const deadline = when(action.deadline);
  const opponent = action.match?.opponent || tt('next.theOpponent', 'your opponent');
  switch (action.action) {
    case 'decline_place':
      return tt('next.decline_place', 'You can decline your place. Decide by {deadline}.')
        .replace('{deadline}', deadline);
    case 'check_in':
      return tt('next.check_in', 'Check in by {deadline} or you are taken out.')
        .replace('{deadline}', deadline);
    case 'check_in_match':
      return tt('next.check_in_match', 'Check in for your match against {opponent} by {deadline}.')
        .replace('{opponent}', opponent)
        .replace('{deadline}', deadline);
    case 'confirm_score':
      return tt('next.confirm_score', 'Confirm or dispute the score reported for your match against {opponent}.')
        .replace('{opponent}', opponent);
    case 'report':
      return tt('next.report', 'Report the result of your match against {opponent}.')
        .replace('{opponent}', opponent);
    case 'play':
      return tt('next.play', 'Play {opponent} at {deadline}.')
        .replace('{opponent}', opponent)
        .replace('{deadline}', deadline);
    case 'vote_format':
      return deadline
        ? tt('next.vote_format', 'Vote for the format before {deadline}.').replace('{deadline}', deadline)
        : tt('next.vote_formatOpen', 'Vote for the format before registration closes.');
    case 'register':
      return tt('next.register', 'Register before {deadline}.')
        .replace('{deadline}', deadline);
    default:
      return '';
  }
}

/** The sentence for one row of the actions list (`actions_list` item). */
export function todoText(tt, item) {
  const stage = item.stage ? titleOf(tt, item.stage) : tt('todo.aStage', 'a stage');
  const sides = item.match?.sides || [];
  const matchSides = tt('todo.sides', '{a} vs {b}')
    .replace('{a}', sides[0] || '')
    .replace('{b}', sides[1] || '');
  const detail = item.detail || {};
  switch (item.kind) {
    case 'dispute':
      if (detail.period === 'half') {
        return tt('todo.disputeHalf', '{sides}: the half-time score is disputed. Open the match and decide who is right.')
          .replace('{sides}', matchSides);
      }
      return tt('todo.dispute', '{sides}: the result is disputed. Open the match and decide who is right.')
        .replace('{sides}', matchSides);
    case 'no_show':
      return tt('todo.no_show', 'Neither side of {sides} checked in. Open the match and say what happened.')
        .replace('{sides}', matchSides);
    case 'unconfirmed':
      return tt('todo.unconfirmed', '{sides}: one side sent a score and the other has not confirmed it. Open the match and settle it.')
        .replace('{sides}', matchSides);
    case 'late':
      return tt('todo.late', '{sides} was due more than two hours ago and has not started.')
        .replace('{sides}', matchSides);
    case 'tie': {
      const [first, last] = detail.places || [];
      return tt('todo.tie', '{stage}: {names} are level for places {first} to {last}. Choose their order.')
        .replace('{first}', first)
        .replace('{last}', last)
        .replace('{stage}', stage)
        .replace('{names}', (detail.names || []).join(', '));
    }
    case 'declined':
      if (Number(detail.count) === 1) {
        return tt('todo.declinedOne', 'Somebody turned down their place in {stage}. Give it to somebody else.')
          .replace('{stage}', stage);
      }
      return tt('todo.declined', '{count} places in {stage} were turned down. Give them to others.')
        .replace('{count}', String(detail.count || 0))
        .replace('{stage}', stage);
    case 'advance':
      return tt('todo.advance', '{stage} has finished. Check who goes through, then send them on.')
        .replace('{stage}', stage);
    case 'pull':
      return tt('todo.pull', '{stage} has finished. Send its players on when you are ready.')
        .replace('{stage}', stage);
    case 'finish':
      return tt('todo.finish', '{stage} is played out. Finish it to write the final places.')
        .replace('{stage}', () => stage);
    case 'close_check_in':
      return tt('todo.close_check_in2', 'Check-in time has ended. Close check-in to remove anyone who has not checked in.');
    default:
      return '';
  }
}

/** The console tab that settles each kind of item. */
export const TAB_FOR_KIND = {
  dispute: 'match-control',
  no_show: 'match-control',
  unconfirmed: 'match-control',
  late: 'match-control',
  tie: 'brackets',
  declined: 'brackets',
  advance: 'brackets',
  pull: 'brackets',
  finish: 'brackets',
};
