'use client';

// One match, for everybody who has something to do in it.
//
// The bracket tab had a match dialog whose whole player half (report a score,
// confirm the opponent's, dispute it) sat inside a block only the organiser
// could reach, so on this platform a player could never report or confirm
// their own result. This replaces it, and it is the same dialog for all four
// people a match concerns:
//
//   the two sides   check in, post or read the room code, report the score,
//                   confirm or dispute what the other side reported
//   staff           (organiser, scorekeeper, admin) record the result outright
//
// It reads how the match is played from the match itself (best of, draws,
// penalties, legs), because those were fixed when it was drawn. A level score
// in a knockout asks for the penalties in the same form, and a group match
// takes a draw, which the old flow refused outright.
//
// Anybody else is handed the public fixture view by the caller; this dialog is
// never shown to a stranger, and the server refuses them anyway.

import { useCallback, useEffect, useMemo, useState } from 'react';
import { IoClose } from 'react-icons/io5';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { formatDateTime, formatWithZone, isoToLocalInput, localInputToISO } from '@/lib/datetime';
import DateField from '@/components/date-field/DateField';
import { roomText, statusWord } from './matchWords';
import styles from './match-room.module.css';
import { matchName } from '@/lib/matchName';
import { useAutoRefresh } from '@/lib/useLiveData';
import { sideLabel } from '@/lib/slotLabel';
import { rulesSource } from '@/lib/rulesSource';
import { PREVIEW_SHOWN, matchLine, undoSentence } from '@/lib/undoPreview';
import { markScrimDown, isScrimClick } from '@/lib/scrim';

const API = process.env.NEXT_PUBLIC_API_URL;

const OPEN = ['scheduled', 'in_progress'];

async function call(path, { method = 'GET', token, body, form } = {}) {
  const res = await fetch(`${API}${path}`, {
    method,
    headers: {
      ...(form ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    body: form || (body ? JSON.stringify(body) : undefined),
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && data.status === 'success', status: res.status, body: data };
}

const num = value => (value === '' || value == null ? '' : Math.max(0, parseInt(value, 10) || 0));

export default function MatchRoom({ matchId, tournamentRef, token, canRecord = false,
                                    onClose, onChanged }) {
  const tt = useT();
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');

  const [s1, setS1] = useState('');
  const [s2, setS2] = useState('');
  const [p1, setP1] = useState('');
  const [p2, setP2] = useState('');
  const [shot, setShot] = useState(null);
  const [roomCode, setRoomCode] = useState('');
  const [roomPassword, setRoomPassword] = useState('');
  const [when, setWhen] = useState('');
  const [station, setStation] = useState('');
  const [wave, setWave] = useState('');
  // The tournament's stations (B6). Empty means none are set up, and the
  // box stays free text as it always was.
  const [stationNames, setStationNames] = useState([]);
  // A save that would clash with another match waits here: the clashes the
  // server named, and the same request again with allow_clash set.
  const [clash, setClash] = useState(null);
  // A two-leg tie is entered leg by leg; the totals are what they add up to.
  const [legs, setLegs] = useState([['', ''], ['', '']]);
  const [disputing, setDisputing] = useState(false);
  const [reason, setReason] = useState('');
  // Whoever runs the tournament fixing this match after the draw (inbox 452):
  // the second press before a result comes off, and the rules being edited.
  const [confirmReopen, setConfirmReopen] = useState(false);
  // What taking the result off would undo, read from the server before the
  // confirm press (P4b). Nothing is changed until that press.
  const [reopenPreview, setReopenPreview] = useState(null);
  const [rules, setRules] = useState(null);
  // This match's game setting values being changed (B5): {values, whole_round}.
  const [gsEdit, setGsEdit] = useState(null);

  const load = useCallback(async ({ quiet = false } = {}) => {
    // The poll leaves a refusal on screen: a player told why their result
    // could not stand lost the sentence at the next refresh (walk, 17
    // October 2026).
    if (!quiet) setProblem('');
    try {
      const got = await call(`/tournament/match/${matchId}/`, { token });
      if (got.ok) {
        setMatch(got.body.data);
        if (!quiet) setRoomCode(got.body.data.room_code || '');
        if (!quiet) setRoomPassword(got.body.data.room_password || '');
        if (!quiet) setWhen(got.body.data.scheduled_at ? isoToLocalInput(got.body.data.scheduled_at) : '');
        if (!quiet) setStation(got.body.data.station || '');
        if (!quiet) setWave(got.body.data.wave || '');
        if (!quiet && canRecord) {
          const list = await call(`/tournament/${tournamentRef}/stations/`, { token });
          if (list.ok) setStationNames((list.body.data.stations || []).map(s => s.name));
        }
      } else {
        if (!quiet) setProblem(apiMessage(tt, got.body, 'match.loadFailed', 'This match could not be opened.'));
      }
    } catch {
      if (!quiet) setProblem(tt('api.NETWORK_UNREACHABLE',
        'Could not reach the server. Check the connection and try again.'));
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [matchId, token, canRecord, tournamentRef]);

  useEffect(() => { load(); }, [load]);
  // Current without a reload: on a timer, and at once after any save on this
  // page (CEO, 28 September 2026, inbox 312: "all page should be like this").
  useAutoRefresh(() => load({ quiet: true }));

  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const slot = match?.your_slot || null;
  const one = sideLabel(tt, match, 1, match?.format);
  const two = sideLabel(tt, match, 2, match?.format);
  // The @username under a person's full name (CEO: "both").
  const handle = side => (side?.handle && side.handle !== side.name ? `@${side.handle}` : null);
  const bothKnown = Boolean(match?.participant_1 && match?.participant_2);
  const open = match && OPEN.includes(match.status);
  const level = s1 !== '' && s2 !== '' && Number(s1) === Number(s2);
  const needsPens = level && match && !match.draw_allowed;
  const pending = match?.status === 'pending_opponent_confirm';
  const twoLegs = Number(match?.legs) > 1;
  // A club member plays on a side without acting for it.
  const memberOnly = !slot && Boolean(match?.your_side);
  const noShowSide = match?.forfeit_reason === 'no_show' && match?.winner_registration_id
    ? (match.winner_registration_id === match.participant_1?.registration_id ? two : one)
    : null;

  // The score waiting for confirmation: the newest submission not yet
  // confirmed. The server marks the viewer's own with `mine`, which is the
  // only thing this needs to know: the side that sent it waits, the other
  // side confirms.
  const waiting = useMemo(() => (match?.score_submissions || [])
    .find(s => !s.confirmed) || null, [match]);
  const mineWaiting = Boolean(waiting?.mine);

  const hostSlot = match?.room_host === 'p2' ? 2 : match?.room_host === 'p1' ? 1 : null;
  const iHost = slot && hostSlot === slot;

  // `onClash` is given by the saves that can clash with another match; it
  // repeats the same save with allow_clash set, for "Keep it anyway".
  const run = async (fn, okText, onClash) => {
    setBusy(true);
    setProblem('');
    setNote('');
    setClash(null);
    try {
      const got = await fn();
      if (got.ok) {
        if (okText) setNote(okText);
        await load();
        if (onChanged) onChanged();
        return true;
      }
      if (onClash && got.status === 409 && got.body?.code === 'MATCH_CLASH') {
        setClash({ clashes: got.body.data?.clashes || [], retry: onClash });
        return false;
      }
      setProblem(apiMessage(tt, got.body, 'match.actionFailed', 'That did not go through.'));
      return false;
    } catch {
      setProblem(tt('api.NETWORK_UNREACHABLE',
        'Could not reach the server. Check the connection and try again.'));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const resultBody = () => ({
    score_p1: Number(s1),
    score_p2: Number(s2),
    ...(needsPens ? { penalties_p1: Number(p1), penalties_p2: Number(p2) } : {}),
    // Each leg as played, so a dispute over leg two has something to point
    // at. The server checks they add up to the totals.
    ...(twoLegs ? { games: legs.map(([a, b]) => ({ p1: Number(a), p2: Number(b) })) } : {}),
  });

  const setLeg = (leg, side, value) => {
    const next = legs.map(pair => [...pair]);
    next[leg][side] = num(value);
    setLegs(next);
    const filled = next.every(pair => pair.every(v => v !== ''));
    setS1(filled ? next[0][0] + next[1][0] : '');
    setS2(filled ? next[0][1] + next[1][1] : '');
  };

  const checkIn = () => run(
    () => call(`/tournament/match/${matchId}/check-in/`, { method: 'POST', token, body: {} }),
    tt('match.checkedIn', 'You are checked in.'));

  const postRoom = () => run(
    () => call(`/tournament/match/${matchId}/room/`, {
      method: 'POST', token, body: { room_code: roomCode.trim(), room_password: roomPassword.trim() },
    }),
    tt('match.roomPosted', 'Room posted. Your opponent can see it now.'));

  // Staff move one match. The time typed is the organiser's own clock, so it
  // becomes an instant here, where the zone is known.
  const moveMatch = (allow = false) => run(
    () => call(`/tournament/match/${matchId}/time/`, {
      method: 'POST', token, body: { scheduled_at: localInputToISO(when), allow_clash: allow },
    }),
    tt('match.moved', 'Match moved. Both sides have been told.'),
    () => moveMatch(true));

  // Staff set the station and the wave. An empty box clears it.
  const placeMatch = (allow = false) => run(
    () => call(`/tournament/match/${matchId}/place/`, {
      method: 'POST', token, body: { station: station.trim(), wave: wave.trim(), allow_clash: allow },
    }),
    tt('match.placed', 'Station and wave saved.'),
    () => placeMatch(true));

  const clashLine = c => {
    const when = formatDateTime(c.scheduled_at);
    const tournament = c.tournament?.title || '';
    return c.kind === 'person'
      ? tt('match.clashPerson', '{person} is due at another match in {tournament} at {time}')
        .replace('{person}', () => c.person).replace('{tournament}', () => tournament).replace('{time}', () => when)
      : tt('match.clashStation', '{station} already has a match in {tournament} at {time}')
        .replace('{station}', () => c.station).replace('{tournament}', () => tournament).replace('{time}', () => when);
  };
  const staff = Boolean(canRecord || match?.can_record);

  const report = () => {
    if (shot) {
      const form = new FormData();
      Object.entries(resultBody()).forEach(([k, v]) => form.append(k, String(v)));
      form.append('screenshot', shot);
      return run(() => call(`/tournament/match/${matchId}/report-score/`,
        { method: 'POST', token, form }),
      tt('match.reported', 'Result sent. Your opponent confirms it next.'));
    }
    return run(() => call(`/tournament/match/${matchId}/report-score/`,
      { method: 'POST', token, body: resultBody() }),
    tt('match.reported', 'Result sent. Your opponent confirms it next.'));
  };

  const confirm = () => run(
    () => call(`/tournament/match/${matchId}/confirm-score/`, { method: 'POST', token, body: { agree: true } }),
    tt('match.confirmed', 'Result confirmed.'));

  const dispute = async () => {
    const path = pending && !mineWaiting
      ? `/tournament/match/${matchId}/confirm-score/`
      : `/tournament/match/${matchId}/raise-dispute/`;
    const body = pending && !mineWaiting
      ? { agree: false, dispute_description: reason.trim() }
      : { description: reason.trim(), evidence_urls: [] };
    const done = await run(() => call(path, { method: 'POST', token, body }),
      tt('match.disputed', 'Dispute sent to the organiser.'));
    if (done) { setDisputing(false); setReason(''); }
  };

  const record = () => run(
    () => call(`/tournament/update-bracket/${tournamentRef}/`, {
      method: 'POST', token, body: { match_id: matchId, ...resultBody() },
    }),
    tt('match.recorded', 'Result recorded.'));

  // Taking a result back off is the results desk's ('report'); how a match is
  // played is the structure's ('structure'). What the viewer holds comes from
  // the server (P7); the organiser holds both. The winner comes back out of
  // the next match, and the server refuses when that one has been played.
  const held = match?.permissions || [];
  const mayReopen = held.includes('report');
  const mayShape = held.includes('structure');
  const reopenPath = `/tournament/${tournamentRef}/matches/${matchId}/reopen/`;
  const previewReopen = async () => {
    setBusy(true);
    setProblem('');
    setNote('');
    try {
      let got = await call(reopenPath, { method: 'POST', token, body: { preview: true } });
      // The next match has been played (B10): ask what one press would
      // take back with it, and name each result before anything moves.
      if (!got.ok && got.body?.code === 'NEXT_MATCH_ALREADY_PLAYED' && got.body?.detail?.built_on > 0) {
        got = await call(reopenPath, { method: 'POST', token, body: { preview: true, cascade: true } });
      }
      if (got.ok) {
        setReopenPreview(got.body.data);
        setConfirmReopen(true);
      } else {
        setProblem(apiMessage(tt, got.body, 'match.actionFailed', 'That did not go through.'));
      }
    } catch {
      setProblem(tt('api.NETWORK_UNREACHABLE',
        'Could not reach the server. Check the connection and try again.'));
    } finally {
      setBusy(false);
    }
  };
  const reopenResult = async () => {
    const cascade = Boolean(reopenPreview?.cascade);
    const taken = (reopenPreview?.results_taken || []).length;
    const done = await run(
      () => call(reopenPath, { method: 'POST', token, body: { cascade } }),
      cascade
        ? tt('match.reopenedMany', '{n} results are off. Each one stays in the bracket history with who entered it.').replace('{n}', taken)
        : tt('match.reopened', 'The result is off. The match can be played and recorded again.'));
    if (done) { setConfirmReopen(false); setReopenPreview(null); }
  };
  const cancelReopen = () => { setConfirmReopen(false); setReopenPreview(null); };
  // One result as the history keeps it (B10): where, who, the score.
  const takenLine = (r) => {
    const place = tt('match.titleRound', 'Round {r}, match {m}').replace('{r}', r.round_number).replace('{m}', r.match_number);
    const score = Array.isArray(r.score) ? `${r.score[0]} - ${r.score[1]}` : '';
    const pens = Array.isArray(r.penalties) ? ` (${r.penalties[0]} - ${r.penalties[1]})` : '';
    const pair = r.p1 && r.p2 ? `${r.p1} ${score}${pens} ${r.p2}` : score;
    return [place, pair].filter(Boolean).join(' · ');
  };
  const nameOfSide = id => [match?.participant_1, match?.participant_2]
    .find(p => p?.registration_id === id)?.name || '';

  // How this match is played, after the draw: best of, two legs, whether a
  // draw stands. For this match or every match in its round.
  // The organiser's game settings for this match (B5). A blank value falls
  // back to the round, stage or tournament value.
  const saveGameSettings = async () => {
    const done = await run(
      () => call(`/tournament/${tournamentRef}/matches/${matchId}/game-settings/`, {
        method: 'POST', token, body: { values: gsEdit.values, whole_round: gsEdit.whole_round },
      }),
      gsEdit.whole_round
        ? tt('match.gsRound', 'Every match in this round uses these game settings now.')
        : tt('match.gsOne', 'This match uses these game settings now.'));
    if (done) setGsEdit(null);
  };
  const gsFrom = (from) => ({
    match: tt('match.gsFromMatch', 'set for this match'),
    round: tt('match.gsFromRound', 'set for this round'),
    stage: tt('match.gsFromStage', 'set for this stage'),
  }[from] || '');

  const saveRules = async () => {
    const done = await run(
      () => call(`/tournament/${tournamentRef}/matches/${matchId}/rules/`, {
        method: 'POST', token,
        body: { best_of: rules.best_of, legs: rules.legs, draw_allowed: rules.draw_allowed,
                whole_round: rules.whole_round },
      }),
      rules.whole_round
        ? tt('match.rulesRound', 'Every match in this round is played that way now.')
        : tt('match.rulesOne', 'This match is played that way now.'));
    if (done) setRules(null);
  };

  const scoreReady = s1 !== '' && s2 !== '' && (!needsPens || (p1 !== '' && p2 !== '' && Number(p1) !== Number(p2)));

  // What the organiser asked players to set up in the game. A preset stores
  // a key; an organiser's own words are shown as written.
  const roomSettingsText = roomText(tt, match?.room_settings);

  const bestOfText = match
    ? (match.legs > 1
      ? tt('match.twoLegs', 'Two legs, decided on total goals')
      : match.best_of > 1
        ? tt('match.bestOf', 'Best of {n}. Enter games won.').replace('{n}', match.best_of)
        : tt('match.oneGame', 'One game. Enter the goals.'))
    : '';

  // Where that rule comes from (P1c): "set for this round", "from Playoff".
  const playedFrom = match ? rulesSource(tt, match.rules, match.legs > 1 ? 'legs' : 'best_of') : null;

  const statusText = status => statusWord(tt, status);

  return (
    <div className={styles.overlay}
         onPointerDown={markScrimDown} data-scrim="" onClick={e => { if (isScrimClick(e)) onClose(); }}>
      <div className={styles.panel} role="dialog" aria-modal="true"
           aria-label={tt('match.title', 'Match')}>
        <div className={styles.head}>
          <p className={styles.title}>
            {match
              ? (matchName(tt, { ...match, side: match.bracket_side }, match.format)
                || tt('match.titleRound', 'Round {r}, match {m}')
                  .replace('{r}', match.round_number).replace('{m}', match.match_number))
              : tt('match.title', 'Match')}
          </p>
          <button type="button" className={styles.close} onClick={onClose}
                  aria-label={tt('ui.close.4c1a', 'Close')}>
            <IoClose />
          </button>
        </div>

        {loading && <p className={styles.muted}>{tt('ui.loading.33ce', 'Loading…')}</p>}
        {!loading && problem && !match && (
          <div className={styles.block}>
            <p className={styles.problem} role="alert">{problem}</p>
            <button type="button" className={styles.quiet} onClick={() => { setLoading(true); load(); }}>
              {tt('ui.retry.9f5c', 'Retry')}
            </button>
          </div>
        )}

        {match && <>
          {/* The headline. */}
          <div className={styles.score}>
            <p className={`${styles.side} ${match.winner_registration_id
              && match.winner_registration_id === match.participant_1?.registration_id ? styles.won : ''}`}>
              {one}
              {handle(match.participant_1) && <span className={styles.handle}>{handle(match.participant_1)}</span>}
              {slot === 1 && <span className={styles.you}>{tt('match.you', 'You')}</span>}
            </p>
            <p className={styles.nums}>
              {['completed', 'pending_opponent_confirm', 'disputed'].includes(match.status)
                ? `${match.score_p1} - ${match.score_p2}` : tt('match.vs', 'v')}
              {Number(match.legs) > 1 && (match.games || []).length === 2 && (
                <span className={styles.pens}>
                  {match.games.map((g, i) => tt('match.legScore', 'Leg {n}: {a} - {b}')
                    .replace('{n}', i + 1).replace('{a}', g.p1).replace('{b}', g.p2)).join(', ')}
                </span>
              )}
              {match.penalties_p1 != null && match.penalties_p2 != null && (
                <span className={styles.pens}>
                  {tt('match.onPens', '{a} - {b} on penalties')
                    .replace('{a}', match.penalties_p1).replace('{b}', match.penalties_p2)}
                </span>
              )}
            </p>
            <p className={`${styles.side} ${match.winner_registration_id
              && match.winner_registration_id === match.participant_2?.registration_id ? styles.won : ''}`}>
              {two}
              {handle(match.participant_2) && <span className={styles.handle}>{handle(match.participant_2)}</span>}
              {slot === 2 && <span className={styles.you}>{tt('match.you', 'You')}</span>}
            </p>
          </div>

          <dl className={styles.facts}>
            <div><dt>{tt('match.statusLabel', 'Status')}</dt><dd>{statusText(match.status)}</dd></div>
            <div><dt>{tt('match.formatLabel', 'Played as')}</dt><dd>{bestOfText}{playedFrom ? ` (${playedFrom})` : ''}</dd></div>
            {open && match.scheduled_at && (
              <div><dt>{tt('match.startsLabel', 'Starts')}</dt>
                <dd>{formatWithZone(match.scheduled_at)}</dd></div>
            )}
            {match.station && (
              <div><dt>{tt('match.stationLabel', 'Station')}</dt><dd>{match.station}</dd></div>
            )}
            {/* The organiser's game settings (B5): what players see, and
                for the staff the ones kept to them, marked. */}
            {(match.game_settings || []).map(s => (
              <div key={`gs-${s.label}`}>
                <dt>{s.label}</dt>
                <dd>
                  {s.value || tt('match.gsNoValue', 'Not set')}
                  {mayShape && (s.from !== 'tournament' || s.shown === false) && (
                    <span className={styles.muted}>
                      {' '}({[gsFrom(s.from), s.shown === false ? tt('gameSettings.hidden', 'Staff only') : ''].filter(Boolean).join(', ')})
                    </span>
                  )}
                </dd>
              </div>
            ))}
            {match.wave && (
              <div><dt>{tt('match.waveLabel', 'Wave')}</dt><dd>{match.wave}</dd></div>
            )}
            {match.forfeit_reason === 'no_show' && (
              <div><dt>{tt('match.forfeit', 'Forfeit')}</dt>
                <dd>{noShowSide
                  ? tt('match.noShowNamed', '{name} did not check in in time.').replace('{name}', noShowSide)
                  : tt('match.noShow', 'The other side did not check in in time.')}</dd></div>
            )}
            {match.status === 'completed' && match.winner_registration_id == null && (
              <div><dt>{tt('match.resultLabel', 'Result')}</dt><dd>{tt('match.draw', 'A draw')}</dd></div>
            )}
          </dl>

          {open && match.scheduled_at && match.break_minutes > 0 && match.after_a_break && (
            <p className={styles.muted}>
              {tt('match.breakNote', 'Every side gets a {n} minute break after its last match before the next one starts.')
                .replace('{n}', match.break_minutes)}
            </p>
          )}

          {note && <p className={styles.ok} role="status">{note}</p>}
          {problem && <p className={styles.problem} role="alert">{problem}</p>}

          {clash && (
            <section className={styles.block} role="alert">
              <p className={styles.blockTitle}>{tt('match.clashTitle', 'This clashes with another match')}</p>
              <ul className={styles.previewList}>
                {clash.clashes.map((c, i) => (
                  <li key={i} className={styles.previewRow}>{clashLine(c)}</li>
                ))}
              </ul>
              <div className={styles.row}>
                <button type="button" className={styles.primary} disabled={busy}
                        onClick={() => clash.retry()}>
                  {tt('match.clashKeep', 'Keep it anyway')}
                </button>
                <button type="button" className={styles.quiet} disabled={busy}
                        onClick={() => setClash(null)}>
                  {tt('match.clashDismiss', 'Dismiss')}
                </button>
              </div>
            </section>
          )}

          {/* ---------------------------------------------------- check-in */}
          {open && bothKnown && match.check_in?.deadline && (
            <section className={styles.block}>
              <p className={styles.blockTitle}>{tt('match.checkInTitle', 'Check in')}</p>
              <p className={styles.muted}>
                {tt('match.checkInBy', 'Both sides check in by {time}. A side that has not, when the other has, loses 0-3.')
                  .replace('{time}', formatWithZone(match.check_in.deadline))}
              </p>
              <ul className={styles.checks}>
                <li className={match.check_in.p1_at ? styles.in : styles.notIn}>
                  {one}: {match.check_in.p1_at
                    ? tt('match.isIn', 'checked in') : tt('match.notIn', 'not yet')}
                </li>
                <li className={match.check_in.p2_at ? styles.in : styles.notIn}>
                  {two}: {match.check_in.p2_at
                    ? tt('match.isIn', 'checked in') : tt('match.notIn', 'not yet')}
                </li>
              </ul>
              {slot && !match.check_in[`p${slot}_at`] && (
                <button type="button" className={styles.primary} disabled={busy} onClick={checkIn}>
                  {tt('match.checkInNow', 'I am here, check me in')}
                </button>
              )}
            </section>
          )}

          {/* --------------------------------------------------------- room */}
          {open && bothKnown && (slot || canRecord || memberOnly) && (
            <section className={styles.block}>
              <p className={styles.blockTitle}>{tt('match.roomTitle', 'The room in the game')}</p>
              {roomSettingsText && <p className={styles.muted}>{roomSettingsText}</p>}
              {match.room_code ? (
                <p className={styles.room}>
                  <span>{tt('match.roomCode', 'Room')}: <strong>{match.room_code}</strong></span>
                  {match.room_password && (
                    <span>{tt('match.roomPassword', 'Password')}: <strong>{match.room_password}</strong></span>
                  )}
                </p>
              ) : (
                <p className={styles.muted}>
                  {iHost || canRecord
                    ? tt('match.roomYouHost', 'You make the room. Create it in the game, then post its code here.')
                    : memberOnly
                      ? tt('match.roomMember', 'The room code appears here as soon as it is posted.')
                      : tt('match.roomWaiting', 'The other side makes the room and posts its code here.')}
                </p>
              )}
              {(iHost || canRecord) && (
                <div className={styles.row}>
                  <label className={styles.field}>
                    <span className={styles.label}>{tt('match.roomCode', 'Room')}</span>
                    <input className={styles.input} value={roomCode} maxLength={64}
                           onChange={e => setRoomCode(e.target.value)} disabled={busy} />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.label}>{tt('match.roomPassword', 'Password')}</span>
                    <input className={styles.input} value={roomPassword} maxLength={64}
                           onChange={e => setRoomPassword(e.target.value)} disabled={busy} />
                  </label>
                  <button type="button" className={styles.quiet}
                          disabled={busy || !roomCode.trim()} onClick={postRoom}>
                    {match.room_code ? tt('match.roomUpdate', 'Update the room')
                      : tt('match.roomPost', 'Post the room')}
                  </button>
                </div>
              )}
            </section>
          )}

          {/* ---------------------------------------------------------- time */}
          {open && staff && (
            <section className={styles.block}>
              <p className={styles.blockTitle}>{tt('match.timeTitle', 'Match time')}</p>
              <p className={styles.muted}>
                {tt('match.timeHelp', 'Set when this match starts. Its check-in moves with it, and both sides are told.')}
              </p>
              <div className={styles.row}>
                <label className={styles.field}>
                  <span className={styles.label}>{tt('match.startsLabel', 'Starts')}</span>
                  <DateField value={when} onChange={e => setWhen(e.target.value)} withTime
                             className={styles.input} ariaLabel={tt('match.startsLabel', 'Starts')} />
                </label>
                <button type="button" className={styles.quiet}
                        disabled={busy || !when} onClick={() => moveMatch()}>
                  {tt('match.move', 'Move the match')}
                </button>
              </div>
              <p className={styles.muted}>
                {tt('match.placeHelp', 'Which station and which wave this match is played on. Both sides see it.')}
              </p>
              <div className={styles.row}>
                <label className={styles.field}>
                  <span className={styles.label}>{tt('match.stationLabel', 'Station')}</span>
                  {stationNames.length > 0
                    ? <select className={styles.input} value={station}
                              onChange={e => setStation(e.target.value)} disabled={busy}>
                        <option value="">{tt('match.noStation', 'No station yet')}</option>
                        {station && !stationNames.includes(station) &&
                          <option value={station}>{station}</option>}
                        {stationNames.map(name => <option key={name} value={name}>{name}</option>)}
                      </select>
                    : <input className={styles.input} value={station} maxLength={40}
                             onChange={e => setStation(e.target.value)} disabled={busy} />}
                </label>
                <label className={styles.field}>
                  <span className={styles.label}>{tt('match.waveLabel', 'Wave')}</span>
                  <input className={styles.input} value={wave} maxLength={40}
                         onChange={e => setWave(e.target.value)} disabled={busy} />
                </label>
                <button type="button" className={styles.quiet} disabled={busy}
                        onClick={() => placeMatch()}>
                  {tt('match.placeSave', 'Save station and wave')}
                </button>
              </div>
            </section>
          )}

          {/* ------------------------------------------------------- result */}
          {bothKnown && ((open && slot) || (canRecord && (open || pending || match.status === 'disputed'))) && (
            <section className={styles.block}>
              <p className={styles.blockTitle}>
                {canRecord && (!slot || !open)
                  ? tt('match.recordTitle', 'Record the result')
                  : tt('match.reportTitle', 'Report the result')}
              </p>
              {twoLegs ? (
                <>
                  {[0, 1].map(leg => (
                    <div key={leg}>
                      <p className={styles.muted}>{tt('match.legN', 'Leg {n}').replace('{n}', leg + 1)}</p>
                      <div className={styles.scoreInputs}>
                        <label className={styles.field}>
                          <span className={styles.label}>{one}</span>
                          <input className={styles.input} type="number" min="0" inputMode="numeric"
                                 value={legs[leg][0]} onChange={e => setLeg(leg, 0, e.target.value)} disabled={busy} />
                        </label>
                        <label className={styles.field}>
                          <span className={styles.label}>{two}</span>
                          <input className={styles.input} type="number" min="0" inputMode="numeric"
                                 value={legs[leg][1]} onChange={e => setLeg(leg, 1, e.target.value)} disabled={busy} />
                        </label>
                      </div>
                    </div>
                  ))}
                  {s1 !== '' && s2 !== '' && (
                    <p className={styles.muted}>
                      {tt('match.aggregateIs', 'On aggregate: {a} - {b}').replace('{a}', s1).replace('{b}', s2)}
                    </p>
                  )}
                </>
              ) : (
                <div className={styles.scoreInputs}>
                  <label className={styles.field}>
                    <span className={styles.label}>{one}</span>
                    <input className={styles.input} type="number" min="0" inputMode="numeric"
                           value={s1} onChange={e => setS1(num(e.target.value))} disabled={busy} />
                  </label>
                  <label className={styles.field}>
                    <span className={styles.label}>{two}</span>
                    <input className={styles.input} type="number" min="0" inputMode="numeric"
                           value={s2} onChange={e => setS2(num(e.target.value))} disabled={busy} />
                  </label>
                </div>
              )}
              {needsPens && (
                <>
                  <p className={styles.muted}>
                    {tt('match.pensHint', 'Level in a knockout, so it went to penalties. Enter the shoot-out.')}
                  </p>
                  <div className={styles.scoreInputs}>
                    <label className={styles.field}>
                      <span className={styles.label}>{tt('match.pensFor', 'Penalties, {name}').replace('{name}', one)}</span>
                      <input className={styles.input} type="number" min="0" inputMode="numeric"
                             value={p1} onChange={e => setP1(num(e.target.value))} disabled={busy} />
                    </label>
                    <label className={styles.field}>
                      <span className={styles.label}>{tt('match.pensFor', 'Penalties, {name}').replace('{name}', two)}</span>
                      <input className={styles.input} type="number" min="0" inputMode="numeric"
                             value={p2} onChange={e => setP2(num(e.target.value))} disabled={busy} />
                    </label>
                  </div>
                </>
              )}
              {level && match.draw_allowed && (
                <p className={styles.muted}>{tt('match.drawCounts', 'A draw counts here. Both sides get the draw points.')}</p>
              )}
              {slot && open && !canRecord && (
                <label className={styles.field}>
                  <span className={styles.label}>{tt('match.screenshot', 'Screenshot of the result')}</span>
                  <input className={styles.file} type="file" accept="image/png,image/jpeg,image/webp"
                         onChange={e => setShot(e.target.files?.[0] || null)} disabled={busy} />
                </label>
              )}
              <button type="button" className={styles.primary}
                      disabled={busy || !scoreReady}
                      onClick={canRecord && (!slot || !open) ? record : report}>
                {canRecord && (!slot || !open)
                  ? tt('match.recordNow', 'Record this result')
                  : tt('match.reportNow', 'Send the result')}
              </button>
              {canRecord && slot && open && (
                <button type="button" className={styles.quiet} disabled={busy || !scoreReady} onClick={record}>
                  {tt('match.recordAsStaff', 'Record it as the organiser instead')}
                </button>
              )}
            </section>
          )}

          {/* --------------------------------------- waiting for confirmation */}
          {pending && (
            <section className={styles.block}>
              <p className={styles.blockTitle}>{tt('match.pendingTitle', 'Waiting for confirmation')}</p>
              {waiting && (
                <p className={styles.muted}>
                  {tt('match.pendingScore', 'Reported: {a} - {b}').replace('{a}', waiting.score_p1).replace('{b}', waiting.score_p2)}
                  {waiting.penalties_p1 != null && ` ${tt('match.onPens', '{a} - {b} on penalties')
                    .replace('{a}', waiting.penalties_p1).replace('{b}', waiting.penalties_p2)}`}
                </p>
              )}
              {waiting?.evidence_url && (
                <a className={styles.link} href={waiting.evidence_url} target="_blank" rel="noopener noreferrer">
                  {tt('match.seeScreenshot', 'See the screenshot')}
                </a>
              )}
              {slot && !mineWaiting && !disputing && (
                <div className={styles.row}>
                  <button type="button" className={styles.primary} disabled={busy} onClick={confirm}>
                    {tt('match.confirmNow', 'That is right, confirm it')}
                  </button>
                  <button type="button" className={styles.quiet} disabled={busy} onClick={() => setDisputing(true)}>
                    {tt('match.disputeNow', 'That is wrong')}
                  </button>
                </div>
              )}
              {slot && mineWaiting && (
                <p className={styles.muted}>{tt('match.waitingOther', 'You sent this. The other side confirms it.')}</p>
              )}
              {canRecord && (
                <p className={styles.muted}>{tt('match.staffCanOverride', 'As staff you can record the result yourself, above, if the two sides do not agree.')}</p>
              )}
            </section>
          )}

          {/* --------------------------------------------- a club member */}
          {memberOnly && (
            <p className={styles.muted}>
              {tt('match.memberOnly', 'You play for {side}. Whoever runs {side} reports and confirms the result.')
                .replace(/\{side\}/g, match.your_side === 1 ? one : two)}
            </p>
          )}

          {/* ------------------------------------------------------- dispute */}
          {match.my_dispute && ['open', 'under_review'].includes(match.my_dispute.status) && (
            <p className={styles.muted} role="status">
              {tt('match.myDisputeOpen', 'You disputed this result. It is with the organiser, who decides.')}
            </p>
          )}
          {match.my_dispute && ['resolved', 'dismissed'].includes(match.my_dispute.status) && (
            <p className={styles.muted}>
              {(match.my_dispute.status === 'resolved'
                ? tt('match.myDisputeResolved', 'Your dispute was settled.')
                : tt('match.myDisputeDismissed', 'Your dispute was dismissed.'))}
              {match.my_dispute.note ? ` ${match.my_dispute.note}` : ''}
            </p>
          )}
          {slot && !disputing && ['completed'].includes(match.status)
            && !(match.my_dispute && ['open', 'under_review'].includes(match.my_dispute.status)) && (
            <button type="button" className={styles.quiet} disabled={busy} onClick={() => setDisputing(true)}>
              {tt('match.disputeResult', 'Dispute this result')}
            </button>
          )}
          {/* ------------------------------------- fixing it (whoever runs it) */}
          {mayReopen && ['completed', 'walkover_p1', 'walkover_p2'].includes(match.status) && (
            <section className={styles.block}>
              <p className={styles.blockTitle}>{tt('match.reopenTitle', 'Take this result off')}</p>
              <p className={styles.muted}>
                {tt('match.reopenHelpAll', 'The score is cleared and the match is open again. The winner comes back out of the next match; if that one has been played, its result comes back off too, and you see every result it takes before anything changes.')}
              </p>
              {!confirmReopen ? (
                <button type="button" className={styles.quiet} disabled={busy} onClick={previewReopen}>
                  {tt('match.reopenStart', 'Take the result off')}
                </button>
              ) : (
                <>
                  {reopenPreview?.cascade && (
                    <>
                      <p className={styles.muted}>
                        {tt('match.cascadeSentence', 'A later match was played from this result, so this takes back {n} results: this one and every one built on it. Each stays in the bracket history with who entered it.')
                          .replace('{n}', (reopenPreview.results_taken || []).length)}
                      </p>
                      <ul className={styles.previewList}>
                        {(reopenPreview.results_taken || []).slice(0, PREVIEW_SHOWN).map(r => (
                          <li key={r.match} className={styles.previewRow}>{takenLine(r)}</li>
                        ))}
                      </ul>
                    </>
                  )}
                  {reopenPreview && !reopenPreview.cascade && (
                    <>
                      <p className={styles.muted}>{undoSentence(tt, reopenPreview)}</p>
                      <ul className={styles.previewList}>
                        {(reopenPreview.matches_undone || []).slice(0, PREVIEW_SHOWN).map((m, i) => (
                          <li key={i} className={styles.previewRow}>{matchLine(tt, m, match?.format, nameOfSide)}</li>
                        ))}
                      </ul>
                      {(reopenPreview.matches_undone || []).length > PREVIEW_SHOWN && (
                        <p className={styles.muted}>
                          {tt('undo.more', 'and {n} more').replace('{n}', reopenPreview.matches_undone.length - PREVIEW_SHOWN)}
                        </p>
                      )}
                    </>
                  )}
                  <div className={styles.row}>
                  <button type="button" className={styles.danger} disabled={busy} onClick={reopenResult}>
                    {reopenPreview?.cascade
                      ? tt('match.reopenConfirmMany', 'Yes, take back all {n}').replace('{n}', (reopenPreview.results_taken || []).length)
                      : tt('match.reopenConfirm', 'Yes, clear this result')}
                  </button>
                  <button type="button" className={styles.quiet} disabled={busy} onClick={cancelReopen}>
                    {tt('ui.cancel.0f8e', 'Cancel')}
                  </button>
                  </div>
                </>
              )}
            </section>
          )}
          {mayShape && (match.game_settings || []).length > 0 && match.status !== 'completed' && (
            <section className={styles.block}>
              <p className={styles.blockTitle}>{tt('match.gsTitle', 'Game settings for this match')}</p>
              {!gsEdit ? (
                <button type="button" className={styles.quiet} disabled={busy}
                        onClick={() => setGsEdit({
                          values: Object.fromEntries((match.game_settings || [])
                            .map(s => [s.label, s.from === 'match' ? s.value : ''])),
                          whole_round: false,
                        })}>
                  {tt('match.gsChange', 'Change them for this match')}
                </button>
              ) : (
                <>
                  <p className={styles.muted}>
                    {tt('match.gsHelp', 'Leave a box empty to use the value set for the round, stage or tournament.')}
                  </p>
                  {(match.game_settings || []).map(s => (
                    <label key={`gse-${s.label}`} className={styles.field}>
                      <span className={styles.label}>{s.label}</span>
                      <input className={styles.input} value={gsEdit.values[s.label] ?? ''} maxLength={80}
                             disabled={busy} placeholder={s.from === 'match' ? '' : s.value}
                             onChange={e => setGsEdit(prev => ({ ...prev, values: { ...prev.values, [s.label]: e.target.value } }))} />
                    </label>
                  ))}
                  <div className={styles.choiceRow} role="group" aria-label={tt('match.rulesScope', 'Change it for')}>
                    {[[false, tt('match.rulesThis', 'This match')], [true, tt('match.rulesWholeRound', 'Every match in this round')]].map(([v, text]) => (
                      <button key={String(v)} type="button" disabled={busy} aria-pressed={gsEdit.whole_round === v}
                              className={`${styles.choice} ${gsEdit.whole_round === v ? styles.choiceOn : ''}`}
                              onClick={() => setGsEdit(prev => ({ ...prev, whole_round: v }))}>{text}</button>
                    ))}
                  </div>
                  <div className={styles.row}>
                    <button type="button" className={styles.primary} disabled={busy} onClick={saveGameSettings}>
                      {tt('match.gsSave', 'Save game settings')}
                    </button>
                    <button type="button" className={styles.quiet} disabled={busy} onClick={() => setGsEdit(null)}>
                      {tt('ui.cancel.0f8e', 'Cancel')}
                    </button>
                  </div>
                </>
              )}
            </section>
          )}
          {mayShape && match.status === 'scheduled' && (
            <section className={styles.block}>
              <p className={styles.blockTitle}>{tt('match.rulesTitle', 'How this match is played')}</p>
              <p className={styles.muted}>{bestOfText}</p>
              {!rules ? (
                <button type="button" className={styles.quiet} disabled={busy}
                        onClick={() => setRules({
                          best_of: Number(match.best_of) || 1, legs: Number(match.legs) || 1,
                          draw_allowed: Boolean(match.draw_allowed), whole_round: false,
                        })}>
                  {tt('match.rulesChange', 'Change how it is played')}
                </button>
              ) : (
                <>
                  <div className={styles.choiceRow} role="group" aria-label={tt('match.rulesLegs', 'A tie is')}>
                    {[[1, tt('match.rulesOneMatch', 'One match')], [2, tt('match.rulesTwoLegs', 'Two legs, total goals')]].map(([v, text]) => (
                      <button key={v} type="button" disabled={busy} aria-pressed={rules.legs === v}
                              className={`${styles.choice} ${rules.legs === v ? styles.choiceOn : ''}`}
                              onClick={() => setRules(prev => ({ ...prev, legs: v }))}>{text}</button>
                    ))}
                  </div>
                  {rules.legs === 1 && (
                    <div className={styles.choiceRow} role="group" aria-label={tt('stages.bestOf', 'Best of')}>
                      {[1, 3, 5, 7].map(n => (
                        <button key={n} type="button" disabled={busy} aria-pressed={rules.best_of === n}
                                className={`${styles.choice} ${rules.best_of === n ? styles.choiceOn : ''}`}
                                onClick={() => setRules(prev => ({ ...prev, best_of: n }))}>
                          {tt('stages.bestOfN', 'best of {n}').replace('{n}', n)}
                        </button>
                      ))}
                    </div>
                  )}
                  <div className={styles.choiceRow} role="group" aria-label={tt('match.rulesDraw', 'When it ends level')}>
                    {[[true, tt('match.rulesDrawStands', 'A draw stands')], [false, tt('match.rulesNeedsWinner', 'It needs a winner')]].map(([v, text]) => (
                      <button key={String(v)} type="button" disabled={busy} aria-pressed={rules.draw_allowed === v}
                              className={`${styles.choice} ${rules.draw_allowed === v ? styles.choiceOn : ''}`}
                              onClick={() => setRules(prev => ({ ...prev, draw_allowed: v }))}>{text}</button>
                    ))}
                  </div>
                  <div className={styles.choiceRow} role="group" aria-label={tt('match.rulesScope', 'Change it for')}>
                    {[[false, tt('match.rulesThis', 'This match')], [true, tt('match.rulesWholeRound', 'Every match in this round')]].map(([v, text]) => (
                      <button key={String(v)} type="button" disabled={busy} aria-pressed={rules.whole_round === v}
                              className={`${styles.choice} ${rules.whole_round === v ? styles.choiceOn : ''}`}
                              onClick={() => setRules(prev => ({ ...prev, whole_round: v }))}>{text}</button>
                    ))}
                  </div>
                  <div className={styles.row}>
                    <button type="button" className={styles.primary} disabled={busy} onClick={saveRules}>
                      {tt('match.rulesSave', 'Save how it is played')}
                    </button>
                    <button type="button" className={styles.quiet} disabled={busy} onClick={() => setRules(null)}>
                      {tt('ui.cancel.0f8e', 'Cancel')}
                    </button>
                  </div>
                </>
              )}
            </section>
          )}

          {disputing && (
            <section className={styles.block}>
              <p className={styles.blockTitle}>{tt('match.disputeTitle', 'What is wrong with it')}</p>
              <textarea className={styles.textarea} rows={3} maxLength={500} value={reason}
                        onChange={e => setReason(e.target.value)} disabled={busy}
                        placeholder={tt('match.disputePlaceholder', 'Say what happened. The organiser reads this.')} />
              <div className={styles.row}>
                <button type="button" className={styles.primary} disabled={busy || !reason.trim()} onClick={dispute}>
                  {tt('match.disputeSend', 'Send the dispute')}
                </button>
                <button type="button" className={styles.quiet} disabled={busy}
                        onClick={() => { setDisputing(false); setReason(''); }}>
                  {tt('ui.cancel.0f8e', 'Cancel')}
                </button>
              </div>
            </section>
          )}
        </>}
      </div>
    </div>
  );
}
