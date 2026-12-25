'use client';

// The one box at the top of a tournament page (inbox 720, N40, N41, N46, K50,
// K51): for everybody, that it was cancelled or who won; for an entrant, what
// is happening to them now, who they play and what to press.
//
// What may be pressed comes from the server's next actions, where an entrant
// stands from the bracket, and lib/playerState picks between them. Checking in
// and registering stay with NextActions, which carries their deadlines.

import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import Avatar from '@/components/avatar/Avatar';
import { API, ventFetch } from '@/components/tournament-lib/tournamentApi';
import { formatWithZone } from '@/lib/datetime';
import { useViewer } from '@/lib/gating';
import { currentMatch, matchesOf, placeEndedWords, playerState, podium, reportFrom } from '@/lib/playerState';
import { sideLabel } from '@/lib/slotLabel';
import { useAutoRefresh } from '@/lib/useLiveData';
import styles from './top-box.module.css';

export default function TopBox({ tournament, tournamentRef, token, onOpenMatch, onOpenTab, onEntry }) {
  const tt = useT();
  const viewer = useViewer();
  const status = tournament?.status;
  const completed = status === 'completed';
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);

  const registered = Boolean(token && tournament?.is_registered);
  const load = useCallback(async ({ quiet = false } = {}) => {
    if (viewer.loading) return;
    if (!quiet) setFailed(false);
    try {
      const mine = token
        ? await ventFetch(API.TOURNAMENT.NEXT_ACTIONS(tournamentRef), { token }) : null;
      const entry = mine?.my_entry || null;
      let bracket = null;
      let earlier = null;
      let rows = null;
      if (completed) {
        rows = (await ventFetch(API.TOURNAMENT.PARTICIPANTS(tournamentRef), { token }))?.participants || [];
      }
      // Who sent a waiting result is on the match record.
      let report = 'unknown';
      if (entry) {
        const url = API.TOURNAMENT.BRACKETS(tournamentRef);
        bracket = await ventFetch(url, { token });
        const at = (bracket?.stages || []).findIndex(s => s.id === bracket?.stage_id);
        const here = matchesOf(bracket).some(m => [m.participant_1, m.participant_2]
          .some(p => p?.registration_id === entry.registration_id));
        if (at > 0 && !here) earlier = await ventFetch(`${url}?stage=${bracket.stages[at - 1].id}`, { token });
        const current = currentMatch(matchesOf(bracket), entry.registration_id);
        if (current?.status === 'pending_opponent_confirm') {
          report = reportFrom(await ventFetch(`/tournament/match/${current.match_id}/`, { token }).catch(() => null));
        }
      }
      // Kept with what was read, so a page that learns of a registration
      // before this has read again never calls it removed.
      setData({ entry, actions: mine?.actions || [], bracket, earlier, rows, registered, report,
        ended: mine?.place_ended || null });
      onEntry?.(entry, !entry && Boolean(registered) && status !== 'draft');
    } catch {
      if (!quiet) setFailed(true);
    }
    // onEntry is the page's setter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentRef, token, completed, viewer.loading, registered, status]);

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(() => load({ quiet: true }));

  if (failed) {
    return (
      <div className={styles.box} role="alert">
        <p className={styles.detail}>{tt('topbox.failed', 'Could not load where things stand.')}</p>
        <button type="button" className={styles.button} onClick={() => load()}>
          {tt('common.tryAgain', 'Try again')}
        </button>
      </div>
    );
  }

  const name = tournament?.name || tournament?.tournament_title || '';
  const entry = data?.entry || null;
  const regId = entry?.registration_id;
  const myRow = (data?.rows || []).find(r => r.registration_id === regId);
  const state = status === 'cancelled' ? { kind: 'cancelled' } : data ? playerState({
    status,
    entry,
    registered: data.registered,
    actions: data.actions,
    bracket: data.bracket,
    earlier: data.earlier,
    place: myRow?.final_position,
    ended: data.ended || tournament?.place_ended || null,
    report: data.report,
  }) : null;

  const match = state?.match;
  const other = state?.side === 1 ? 2 : 1;
  const opponent = match ? sideLabel(tt, match, other, data?.bracket?.bracket_type) : '';
  const mine = state?.side === 1 ? [match?.score_p1, match?.score_p2] : [match?.score_p2, match?.score_p1];
  const open = label => (
    <button type="button" className={styles.button} onClick={() => onOpenMatch(match.match_id)}>{label}</button>
  );
  const bracketButton = label => (
    <button type="button" className={styles.quiet} onClick={() => onOpenTab('bracket')}>{label}</button>
  );
  const placeLine = state?.place
    ? tt('topbox.place', 'You finished in place {n}.').replace('{n}', () => state.place) : '';
  const fill = (text, values) => Object.entries(values)
    .reduce((out, [key, value]) => out.replace(`{${key}}`, () => value), text);

  let title = '';
  let detail = '';
  let action = null;
  let tone = '';
  switch (state?.kind) {
    case 'cancelled':
      title = tt('topbox.cancelled', 'This tournament was cancelled');
      detail = tt('topbox.cancelledDetail', 'Nothing more will be played.');
      break;
    case 'approval':
      title = tt('topbox.approval', 'Your entry is waiting for the organiser');
      // Closing check-in takes out a waiting entry too, so say both at once.
      detail = data.actions.some(a => a.action === 'check_in')
        ? tt('topbox.approvalCheckIn', 'You are not in yet. Check in below all the same: closing check-in takes out a waiting entry that has not checked in.')
        : tt('topbox.approvalDetail', 'You are not in yet. You will be told when they answer.');
      break;
    case 'in':
      title = tt('topbox.in', 'You are in');
      detail = data?.bracket && matchesOf(data.bracket).length
        ? tt('topbox.inDrawn', 'Your first match shows here.')
        : tt('topbox.inDetail', 'Your first match shows here once the draw is made.');
      break;
    case 'lobbies':
      title = tt('topbox.lobbies', 'The tournament is being played');
      detail = tt('topbox.lobbiesDetail', 'Your lobby and its room code are on the Bracket tab.');
      action = bracketButton(tt('topbox.seeLobby', 'See my lobby'));
      break;
    case 'play':
      tone = styles.now;
      // A half-time score never ends a match, so the match still reads as played.
      if (state.action?.action === 'confirm_score') {
        title = fill(tt('topbox.halfConfirm', '{name} sent the half-time score. Is it right?'), { name: opponent });
        detail = tt('topbox.halfConfirmDetail', 'Confirm it, or say what is wrong.');
        action = open(tt('topbox.halfCheck', 'Check the half-time score'));
        break;
      }
      title = fill(tt('topbox.play', 'Your match: you play {name}'), { name: opponent });
      detail = [
        match.scheduled_at ? formatWithZone(match.scheduled_at) : null,
        match.station || null,
        entry.you_act === false ? tt('topbox.captain', 'Whoever runs your side sends the result.') : null,
      ].filter(Boolean).join(', ')
        // Only somebody who is offered the report is told to send it.
        || (state.action?.action === 'report'
          ? tt('topbox.playDetail', 'Play it, then send the score from the match.')
          : tt('topbox.playPlain', 'Your match has the details.'));
      action = open(tt('topbox.openMatch', 'Open my match'));
      break;
    case 'waiting':
      title = tt('topbox.waiting', 'You are waiting for an opponent');
      detail = fill(tt('topbox.waitingDetail', 'You play: {who}. It shows here as soon as it is known.'), { who: opponent });
      action = bracketButton(tt('topbox.seeBracket', 'See the bracket'));
      break;
    case 'sent': {
      const score = mine[0] == null ? null : { a: mine[0], b: mine[1], name: opponent };
      if (state.from === 'you') {
        title = fill(tt('topbox.sent', 'Sent. Waiting for {name} to confirm'), { name: opponent });
        detail = score ? fill(tt('topbox.sentDetail', 'You sent {a} - {b}.'), score) : '';
      } else if (state.from === 'your_side') {
        title = fill(tt('topbox.sideSent', 'Your side sent a result. Waiting for {name} to confirm'), { name: opponent });
        detail = score ? fill(tt('topbox.sideSentDetail', 'It reads: your side {a}, {name} {b}.'), score) : '';
      } else if (state.from === 'them') {
        title = fill(tt('topbox.theySent', '{name} sent a result'), { name: opponent });
        detail = [tt('topbox.theySentDetail', 'Whoever runs your side confirms it.'),
          score ? fill(tt('topbox.sideSentDetail', 'It reads: your side {a}, {name} {b}.'), score) : '']
          .filter(Boolean).join(' ');
      } else {
        title = tt('topbox.resultWaiting', 'A result is waiting to be confirmed');
        detail = [score ? fill(tt('topbox.sideSentDetail', 'It reads: your side {a}, {name} {b}.'), score) : '',
          tt('topbox.otherConfirms', 'The side that did not send it confirms it.')].filter(Boolean).join(' ');
      }
      action = open(tt('topbox.openMatch', 'Open my match'));
      break;
    }
    case 'confirm':
      tone = styles.now;
      title = fill(tt('topbox.confirm', '{name} sent a result. Is it right?'), { name: opponent });
      detail = mine[0] == null ? ''
        : fill(tt('topbox.confirmDetail', 'They say you {a}, them {b}.'), { a: mine[0], b: mine[1] });
      action = open(tt('topbox.check', 'Check the result'));
      break;
    case 'disputed':
      tone = styles.problem;
      title = tt('topbox.matchDisputed', 'Your match is disputed');
      detail = fill(tt('topbox.disputedDetail', 'The organiser decides what stands between you and {name}.'), { name: opponent });
      action = open(tt('topbox.openMatch', 'Open my match'));
      break;
    case 'next_round':
      title = tt('topbox.nextRound', 'You are still in');
      detail = tt('topbox.nextRoundDetail', 'Your next match shows here when the next round is drawn.');
      break;
    case 'qualified':
    case 'next_stage':
      tone = styles.good;
      title = tt('topbox.through', 'You are through to the next stage');
      detail = tt('topbox.throughDetail', 'Your next match shows here once it is drawn.');
      break;
    case 'not_drawn_in':
      title = tt('topbox.notDrawn', 'The draw is made and you are not in it');
      detail = tt('topbox.notDrawnDetail', 'Ask the organiser why.');
      break;
    case 'out':
      title = tt('topbox.out', 'You are out of the tournament');
      detail = [state.match?.forfeit_reason === 'both_no_show'
        ? tt('topbox.outNeither', 'Neither side turned up for your match, so nobody went through.') : '',
      placeLine].filter(Boolean).join(' ');
      action = bracketButton(tt('topbox.seeBracket', 'See the bracket'));
      break;
    case 'place_ended': {
      const words = placeEndedWords(tt, state.why, tournament?.place_refund_vc);
      title = words.title;
      detail = words.detail;
      break;
    }
    case 'removed':
      title = tt('topbox.removed', 'Your place was removed');
      detail = tt('topbox.removedDetail', 'Ask the organiser about it.');
      break;
    case 'won':
      tone = styles.good;
      title = fill(tt('topbox.won', 'You won {name}'), { name });
      break;
    case 'finished':
      title = fill(tt('topbox.over', '{name} is over'), { name });
      detail = [state.neither
        ? tt('topbox.outNeither', 'Neither side turned up for your match, so nobody went through.') : '',
      placeLine].filter(Boolean).join(' ');
      break;
    default:
      break;
  }

  const places = completed ? podium(data?.rows) : null;
  const step = (label, list, first) => list.length > 0 && (
    <li className={`${styles.step} ${first ? styles.stepFirst : ''}`}>
      <span className={styles.stepLabel}>{label}</span>
      {list.map(r => (
        <span key={r.registration_id} className={styles.stepName}>
          <Avatar src={r.participant?.logo || null} size={first ? 40 : 28} name={r.participant?.name} />
          <span>{r.participant?.name}</span>
        </span>
      ))}
    </li>
  );

  // A player is told that it is coming, not shown nothing.
  if (!data && registered && status !== 'cancelled') {
    return (
      <div className={styles.box} role="status">
        <p className={styles.detail}>{tt('topbox.loading', 'Checking where you stand…')}</p>
      </div>
    );
  }

  return (
    <>
      {title && (
        <section className={`${styles.box} ${tone}`} role="status">
          <div className={styles.words}>
            <p className={styles.title}>{title}</p>
            {detail && <p className={styles.detail}>{detail}</p>}
          </div>
          {action}
        </section>
      )}
      {places && (
        <section className={styles.podium} aria-label={tt('topbox.results', 'Results')}>
          <h2 className={styles.podiumTitle}>
            {state?.kind === 'won' ? tt('topbox.results', 'Results')
              : fill(tt('topbox.winnerIs', '{name} won'), { name: places.first.map(r => r.participant?.name).join(', ') })}
          </h2>
          <ol className={styles.steps}>
            {step(tt('topbox.winner', 'Winner'), places.first, true)}
            {step(tt('topbox.second', 'Second'), places.second, false)}
            {step(places.third.length > 1 ? tt('topbox.semis', 'Semi-finals') : tt('topbox.third', 'Third'),
              places.third, false)}
          </ol>
        </section>
      )}
    </>
  );
}
