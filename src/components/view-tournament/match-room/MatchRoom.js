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
// Anybody else, signed in or not, gets the public fixture view: a link to a
// match opens this for whoever follows it, and the server refuses them here.

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { IoClose } from 'react-icons/io5';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { formatDateTime, formatWithZone, isoToLocalInput, localInputToISO } from '@/lib/datetime';
import DateField from '@/components/date-field/DateField';
import MatchStart from '@/components/match-start/MatchStart';
import { roomText, statusWord } from './matchWords';
import styles from './match-room.module.css';
import { matchName } from '@/lib/matchName';
import { useAutoRefresh } from '@/lib/useLiveData';
import { sideLabel } from '@/lib/slotLabel';
import { rulesSource } from '@/lib/rulesSource';
import { PREVIEW_SHOWN, matchLine, undoSentence } from '@/lib/undoPreview';
import { markScrimDown, isScrimClick } from '@/lib/scrim';
import { currentMatch, formatOf, matchesOf, nextMatch, playerState, reportFrom } from '@/lib/playerState';
import PublicFixture from './PublicFixture';
import HalfTime, { useHalfBoxes } from './HalfTime';
import { halfTimeLine } from '@/lib/halfTime';
import InfoTip from '@/components/info-tip/InfoTip';

const API = process.env.NEXT_PUBLIC_API_URL;

const OPEN = ['scheduled', 'in_progress'];
const TABLE = new Set(['round_robin', 'ladder', 'aggregate_2v2', 'swiss', 'swiss_system', 'league', 'league_phase']);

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

// A score box keeps what was typed. Anything but a whole number is refused in
// words at the box, never rounded or turned into 0.
const whole = value => /^\d+$/.test(String(value).trim());
const NO_LEGS = () => [['', ''], ['', '']];
/** The boxes a stored or reported result would fill, as text to compare. */
const boxesOf = (from, twoLegs) => [from?.score_p1 ?? '', from?.score_p2 ?? '',
  from?.penalties_p1 ?? '', from?.penalties_p2 ?? '',
  ...(twoLegs && from?.games?.length === 2 ? from.games.flatMap(g => [g.p1, g.p2]) : ['', '', '', ''])];

/** The room for one match. "Next: A v B" moves it to another match in place,
 *  and the key gives that one its own empty boxes. */
export default function MatchRoom(props) {
  const [id, setId] = useState(props.matchId);
  useEffect(() => { setId(props.matchId); }, [props.matchId]);
  if (!props.token) {
    return <PublicFixture matchId={id} tournamentRef={props.tournamentRef} onClose={props.onClose} />;
  }
  return <Room key={id} {...props} matchId={id} onGo={setId} />;
}

function Room({ matchId, tournamentRef, token, canRecord = false, onClose, onChanged, onGo }) {
  const tt = useT();
  const [match, setMatch] = useState(null);
  const [loading, setLoading] = useState(true);
  const [problem, setProblem] = useState('');
  // Which block the refused press was in, so the sentence is printed there
  // and not far from the button (K30).
  const [problemAt, setProblemAt] = useState('');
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
  const [stationList, setStationList] = useState([]);
  // A save that would clash with another match waits here: the clashes the
  // server named, and the same request again with allow_clash set.
  const [clash, setClash] = useState(null);
  // A two-leg tie is entered leg by leg; the totals are what they add up to.
  const [legs, setLegs] = useState([['', ''], ['', '']]);
  // Signed in with nothing to do in this match: the public view.
  const [outsider, setOutsider] = useState(false);
  // The server's answer to a record over a result that is already there; the
  // second press that replaces it is offered while this is set.
  const [standing, setStanding] = useState(null);
  // Somebody has typed in a score box, and which boxes they have left.
  const [touched, setTouched] = useState(false);
  const [left, setLeft] = useState({});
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
  // The sender putting right a score still waiting to be confirmed (K43).
  const [editing, setEditing] = useState(false);
  // The side named to go through where the rule is "winner named" (K135).
  const [winnerPick, setWinnerPick] = useState(null);
  const [ruling, setRuling] = useState('');
  const [confirmNeither, setConfirmNeither] = useState(false);
  // What was just done, then what is next: {kind} until read, then lines.
  // A new object each time, so a second send gets its sentence too.
  const [done, setDone] = useState(null);
  const [after, setAfter] = useState(null);
  // The tournament itself: where it is played and how long disputes stay open.
  const [info, setInfo] = useState(null);
  // What the boxes were last filled from, and what that put in them.
  const filledFrom = useRef(null);
  const filledWith = useRef(null);
  // The staff's half-time boxes (inbox 653), sent with the result when changed.
  const halfBoxes = useHalfBoxes(match);
  const wasOpen = useRef(null);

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
          if (list.ok) setStationList(list.body.data.stations || []);
        }
      } else if (!quiet && (got.status === 404 || got.status === 403)) {
        setOutsider(true);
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

  useEffect(() => {
    let gone = false;
    call(`/tournament/view-tournament/${tournamentRef}/`, { token })
      .then(got => { if (!gone && got.ok) setInfo(got.body.data); })
      .catch(() => { /* the room works without it */ });
    return () => { gone = true; };
  }, [tournamentRef, token]);

  // A result that was taken off or cleared leaves nothing in the boxes, or
  // one press would record it again.
  useEffect(() => {
    if (!match) return;
    const isOpen = OPEN.includes(match.status);
    if (wasOpen.current === false && isOpen) {
      setS1(''); setS2(''); setP1(''); setP2(''); setLegs(NO_LEGS());
      setShot(null); setWinnerPick(null); setEditing(false); setRuling('');
      setStanding(null); setTouched(false); setLeft({});
      filledFrom.current = null;
      filledWith.current = null;
    }
    wasOpen.current = isOpen;
  }, [match]);

  // Only into boxes nobody has typed in: what was reported, or the live score,
  // for whoever records (K131); the sender's own, to put right (K43). A report
  // that arrives after the room was opened fills them then.
  useEffect(() => {
    if (!match) return;
    const inBoxes = [s1, s2, p1, p2, ...legs.flat()].join('|');
    if (inBoxes.replace(/\|/g, '') !== '' && inBoxes !== filledWith.current) return;
    const recorder = canRecord || match.can_record;
    const sent = (match.score_submissions || []).find(s => !s.confirmed && s.period !== 'half');
    const live = match.status === 'in_progress' && (match.score_p1 || match.score_p2);
    const from = sent && (recorder || sent.mine) ? sent : recorder && live ? match : null;
    if (!from) return;
    const next = [from.score_p1 ?? '', from.score_p2 ?? '',
      from.penalties_p1 ?? '', from.penalties_p2 ?? ''];
    const games = from.games?.length === 2 ? from.games.map(g => [g.p1, g.p2]) : [['', ''], ['', '']];
    const source = JSON.stringify([next, games]);
    if (source === filledFrom.current) return;
    filledFrom.current = source;
    filledWith.current = [...next, ...games.flat()].join('|');
    setS1(next[0]); setS2(next[1]); setP1(next[2]); setP2(next[3]); setLegs(games);
    // The boxes are read, not watched: typing must not run this again.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match, canRecord]);

  // After a result: who goes on, and the next thing this person can open.
  useEffect(() => {
    if (!done || !match) return undefined;
    let gone = false;
    (async () => {
      const stage = match.stage_id ? `?stage=${match.stage_id}` : '';
      const got = await call(`/tournament/get-tournament-brackets/${tournamentRef}/${stage}`, { token })
        .catch(() => ({ ok: false }));
      if (gone) return;
      const all = got.ok ? matchesOf(got.body.data) : [];
      const here = all.find(m => m.match_id === match.match_id) || match;
      const winner = here.winner_registration_id;
      const winnerSide = [here.participant_1, here.participant_2].find(p => p?.registration_id === winner);
      const lines = [];
      if (done.kind === 'reported') {
        lines.push(tt('match.sentWait', 'Sent. It counts when the other side confirms it, and this match shows it as waiting until then.'));
        setAfter({ lines, next: null });
        return;
      }
      if (done.kind === 'disputed') {
        lines.push(tt('match.disputeAfter', 'The organiser reads it and decides. You will be told.'));
        setAfter({ lines, next: null });
        return;
      }
      if (winnerSide) {
        lines.push((currentMatch(all, winner) && !TABLE.has(formatOf(match.format))
          ? tt('match.afterThrough', '{name} goes through.')
          : tt('match.afterWins', '{name} wins.')).replace('{name}', () => winnerSide.name));
      } else if (here.forfeit_reason === 'both_no_show') {
        lines.push(TABLE.has(formatOf(match.format))
          ? tt('match.afterNeitherTable', 'Neither side gets anything from this match.')
          : tt('match.afterNeither', 'Nobody goes through from this match.'));
      } else if (here.status === 'completed') {
        lines.push(tt('match.draw', 'A draw'));
      }
      const mine = got.ok ? got.body.data.you?.registration_ids?.[0] : null;
      const recorder = canRecord || match.can_record;
      let next = null;
      if (recorder) {
        next = nextMatch(all, here);
        if (!next) lines.push(tt('match.afterNoneLeft', 'No other match is ready to record.'));
      } else if (mine && got.ok) {
        const state = playerState({ status: 'live', entry: { registration_id: mine, status: 'confirmed' },
          registered: true, bracket: got.body.data });
        if (state?.kind === 'play') next = state.match;
        else if (state?.kind === 'waiting') {
          const side = state.side === 1 ? 2 : 1;
          lines.push(tt('match.afterWaiting', 'Your next opponent is not known yet: {who}.')
            .replace('{who}', () => sideLabel(tt, state.match, side, match.format)));
        } else if (state?.kind === 'out') lines.push(tt('match.afterOut', 'You are out of the tournament.'));
        else if (state?.kind === 'next_round') lines.push(tt('match.afterRound', 'Wait for the next round to be drawn.'));
      }
      setAfter({ lines: lines.length ? lines : [tt('match.recorded', 'Result recorded.')], next });
    })();
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [done, match?.status, match?.winner_registration_id]);

  const slot = match?.your_slot || null;
  const one = sideLabel(tt, match, 1, match?.format);
  const two = sideLabel(tt, match, 2, match?.format);
  // The @username under a person's full name (CEO: "both").
  const handle = side => (side?.handle && side.handle !== side.name ? `@${side.handle}` : null);
  const bothKnown = Boolean(match?.participant_1 && match?.participant_2);
  const open = match && OPEN.includes(match.status);
  const level = whole(s1) && whole(s2) && Number(s1) === Number(s2);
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
    .find(s => !s.confirmed && s.period !== 'half') || null, [match]);
  // Who sent it, from the record (never from what this viewer may press).
  const from = reportFrom(match);
  const mineWaiting = from === 'you' || from === 'your_side';

  const hostSlot = match?.room_host === 'p2' ? 2 : match?.room_host === 'p1' ? 1 : null;
  const iHost = slot && hostSlot === slot;
  // A refusal is shown beside the button that was pressed.
  const said = at => (problem && match && problemAt === at
    ? <p className={styles.problem} role="alert">{problem}</p> : null);

  // `onClash` is given by the saves that can clash with another match; it
  // repeats the same save with allow_clash set, for "Keep it anyway".
  const run = async (fn, okText, onClash, at = '', onStanding = null) => {
    setBusy(true);
    setProblem('');
    setProblemAt(at);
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
      if (onStanding && got.status === 409 && got.body?.code === 'ALREADY_HAS_RESULT') {
        onStanding(got.body.data);
        await load({ quiet: true });
        return false;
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
    // Both are worked out with the rest of what is drawn, below.
    ...(needsPens ? { penalties_p1: Number(p1), penalties_p2: Number(p2) } : {}),
    ...(namedRule && level && winnerPick ? { winner_registration_id: winnerPick } : {}),
    // Each leg as played, so a dispute over leg two has something to point
    // at. The server checks they add up to the totals.
    ...(twoLegs ? { games: legs.map(([a, b]) => ({ p1: Number(a), p2: Number(b) })) } : {}),
  });

  const type = (set, value) => { setTouched(true); set(value); };
  const setLeg = (leg, side, value) => {
    setTouched(true);
    const next = legs.map(pair => [...pair]);
    next[leg][side] = value;
    setLegs(next);
    const filled = next.every(pair => pair.every(whole));
    setS1(filled ? Number(next[0][0]) + Number(next[1][0]) : '');
    setS2(filled ? Number(next[0][1]) + Number(next[1][1]) : '');
  };

  const checkIn = () => run(
    () => call(`/tournament/match/${matchId}/check-in/`, { method: 'POST', token, body: {} }),
    tt('match.checkedIn', 'You are checked in.'), null, 'checkin');

  const postRoom = () => run(
    () => call(`/tournament/match/${matchId}/room/`, {
      method: 'POST', token, body: { room_code: roomCode.trim(), room_password: roomPassword.trim() },
    }),
    tt('match.roomPosted', 'Room posted. Your opponent can see it now.'), null, 'room');

  // Staff move one match. The time typed is the organiser's own clock, so it
  // becomes an instant here, where the zone is known.
  const moveMatch = (allow = false) => run(
    () => call(`/tournament/match/${matchId}/time/`, {
      method: 'POST', token, body: { scheduled_at: localInputToISO(when), allow_clash: allow },
    }),
    tt('match.moved', 'Match moved. Both sides have been told.'),
    () => moveMatch(true), 'time');

  // Staff set the station and the wave. An empty box clears it.
  const placeMatch = (allow = false) => run(
    () => call(`/tournament/match/${matchId}/place/`, {
      method: 'POST', token, body: { station: station.trim(), wave: wave.trim(), allow_clash: allow },
    }),
    tt('match.placed', 'Station and wave saved.'),
    () => placeMatch(true), 'place');

  const clashLine = c => {
    const when = formatDateTime(c.scheduled_at);
    const tournament = c.tournament?.title || '';
    return c.kind === 'person'
      ? tt('match.clashPerson', '{person} is due at another match in {tournament} at {time}')
        .replace('{person}', () => c.person).replace('{tournament}', () => tournament).replace('{time}', () => when)
      : tt('match.clashStation', '{station} already has a match in {tournament} at {time}')
        .replace('{station}', () => c.station).replace('{tournament}', () => tournament).replace('{time}', () => when);
  };
  // Say what happened, and what can be opened next.
  const nextUp = kind => { setAfter(null); setDone({ kind }); };
  const sent = async (kind, ran) => {
    const ok = await ran;
    if (ok) { setNote(''); nextUp(kind); setEditing(false); setStanding(null); setTouched(false); setLeft({}); }
    return ok;
  };

  const report = () => {
    if (shot) {
      const form = new FormData();
      // A list (the legs) goes as JSON text: String() made "[object Object]".
      Object.entries(resultBody()).forEach(([k, v]) => form.append(k,
        v && typeof v === 'object' ? JSON.stringify(v) : String(v)));
      form.append('screenshot', shot);
      return sent('reported', run(() => call(`/tournament/match/${matchId}/report-score/`,
        { method: 'POST', token, form }), undefined, null, 'form'));
    }
    return sent('reported', run(() => call(`/tournament/match/${matchId}/report-score/`,
      { method: 'POST', token, body: resultBody() }), undefined, null, 'form'));
  };

  const confirm = () => sent('confirmed', run(
    () => call(`/tournament/match/${matchId}/confirm-score/`, { method: 'POST', token, body: { agree: true } }),
    undefined, null, 'confirm'));

  const rule = async (d, decision) => {
    const ok = await run(
      () => call(`/tournament/${tournamentRef}/matches/${matchId}/disputes/${d.dispute_id}/rule/`, {
        method: 'POST', token, body: { ruling: decision, note: ruling.trim() },
      }),
      tt('match.ruled', 'Ruling saved. Both sides have been told.'), null, 'ruling');
    // Dismissed leaves the score standing; upheld clears it or waits for
    // the take off, so there is nothing to move on to.
    if (ok) { setTouched(false); setStanding(null); }
    if (ok && decision === 'dismissed') nextUp('recorded');
  };

  const neither = async () => {
    const ok = await run(
      () => call(`/tournament/match/${matchId}/neither/`, { method: 'POST', token, body: {} }),
      tableFormat ? tt('match.neitherSavedTable', 'Closed. Neither side gets anything from it.')
        : tt('match.neitherSaved', 'Closed. Neither side goes on.'), null, 'absent');
    if (ok) { setConfirmNeither(false); setTouched(false); nextUp('recorded'); }
  };

  const dispute = async () => {
    const path = pending && !mineWaiting
      ? `/tournament/match/${matchId}/confirm-score/`
      : `/tournament/match/${matchId}/raise-dispute/`;
    const body = pending && !mineWaiting
      ? { agree: false, dispute_description: reason.trim() }
      : { description: reason.trim(), evidence_urls: [] };
    const ok = await sent('disputed', run(() => call(path, { method: 'POST', token, body }),
      null, null, 'dispute'));
    if (ok) { setDisputing(false); setReason(''); }
  };

  const record = (replace = false) => sent('recorded', run(
    () => call(`/tournament/update-bracket/${tournamentRef}/`, {
      method: 'POST', token,
      body: {
        match_id: matchId, ...resultBody(), ...(replace ? { replace: true } : {}),
        ...(halfBoxes.changed && halfBoxes.ready ? { half_time: halfBoxes.list() } : {}),
      },
    }), undefined, null, 'form', setStanding)).then(ok => { if (ok) halfBoxes.reset(); return ok; });

  // Half time (inbox 653): each of these leaves the match as it is, so none
  // of them moves on to "what is next".
  const halfPost = (path, body, okText) => run(
    () => call(path, { method: 'POST', token, body }), okText, null, 'half');
  const saveHalf = async () => {
    const ok = await halfPost(`/tournament/match/${matchId}/half-time/`, { half_time: halfBoxes.list() },
      tt('match.htSaved', 'Half time saved.'));
    if (ok) halfBoxes.reset();
  };
  const sendHalf = (game, a, b) => halfPost(`/tournament/match/${matchId}/report-score/`,
    { period: 'half', game, score_p1: a, score_p2: b }, tt('match.htSent', 'Sent. The other side confirms it.'));
  const confirmHalf = game => halfPost(`/tournament/match/${matchId}/confirm-score/`,
    { period: 'half', game, agree: true }, tt('match.htSaved', 'Half time saved.'));
  const rejectHalf = (game, why) => halfPost(`/tournament/match/${matchId}/confirm-score/`,
    { period: 'half', game, agree: false, dispute_description: why },
    tt('match.htSentOrganiser', 'Sent to the organiser. The match goes on.'));
  const ruleHalf = (d, decision) => halfPost(
    `/tournament/${tournamentRef}/matches/${matchId}/disputes/${d.dispute_id}/rule/`,
    { ruling: decision, note: ruling.trim() },
    tt('match.ruled', 'Ruling saved. Both sides have been told.'));
  const keepStanding = () => {
    setStanding(null); setTouched(false); setLeft({}); setProblem('');
    setS1(''); setS2(''); setP1(''); setP2(''); setLegs(NO_LEGS());
    filledFrom.current = null;
    filledWith.current = null;
  };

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
    setProblemAt('reopen');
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
    setAfter(null);
    setDone(null);
    const ok = await run(
      () => call(reopenPath, { method: 'POST', token, body: { cascade } }),
      cascade
        ? tt('match.reopenedMany', '{n} results are off. Each one stays in the bracket history with who entered it.').replace('{n}', taken)
        : tt('match.reopened', 'The result is off. The match can be played and recorded again.'),
      null, 'reopen');
    if (ok) { setConfirmReopen(false); setReopenPreview(null); }
  };
  const cancelReopen = () => { setConfirmReopen(false); setReopenPreview(null); };
  // One result as the history keeps it (B10): where, who, the score.
  const takenLine = (r) => {
    const place = matchLine(tt, { ...r, p1: '', p2: '' }, match?.format);
    const score = Array.isArray(r.score) ? `${r.score[0]} - ${r.score[1]}` : '';
    const pens = Array.isArray(r.penalties) ? ` (${r.penalties[0]} - ${r.penalties[1]})` : '';
    const pair = r.p1 && r.p2 ? `${r.p1} ${score}${pens} ${r.p2}` : score;
    return [place, pair].filter(Boolean).join(' · ');
  };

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
        : tt('match.gsOne', 'This match uses these game settings now.'), null, 'settings');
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
        : tt('match.rulesOne', 'This match is played that way now.'), null, 'rules');
    if (done) setRules(null);
  };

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

  /* ---------------------------------------------------------- what is drawn */

  const staff = Boolean(canRecord || match?.can_record);
  const tableFormat = TABLE.has(formatOf(match?.format));
  const drawStands = Boolean(match?.draw_allowed || (match && !match.stage_id && tableFormat));
  const playersReport = match?.players_report !== false;
  const recordable = open || pending || match?.status === 'disputed';
  const mayReport = Boolean(slot && open && playersReport);
  // A result that arrived under somebody who is typing keeps their boxes: the
  // form says what is there and asks, rather than vanishing with the typing.
  const overtaken = staff && match?.status === 'completed' && (touched || Boolean(standing));
  const showForm = bothKnown && ((staff && recordable) || overtaken || mayReport
    || (slot && pending && from === 'you' && editing));
  // Staff who also play send their own result, and may record instead.
  const asRecorder = staff && !(slot && (open || editing) && playersReport);
  const bestOf = Number(match?.best_of) || 1;
  const needed = Math.floor(bestOf / 2) + 1;
  const series = bestOf > 2 && !twoLegs;
  const unfinished = series && whole(s1) && whole(s2) && !drawStands && Math.max(Number(s1), Number(s2)) < needed;
  const namedRule = match?.draws === 'winner_named';
  const needsPens = level && match && !drawStands && !series && !(namedRule && winnerPick);
  const needsShot = Boolean(mayReport && !asRecorder && match?.screenshot_required);
  const scoreReady = whole(s1) && whole(s2) && !unfinished
    && (!twoLegs || legs.every(pair => pair.every(whole)))
    && (!needsPens || (whole(p1) && whole(p2) && Number(p1) !== Number(p2)));
  const venue = info?.tournament_type === 'physical';
  // Half-time disputes are ruled in the half-time block (inbox 653).
  const disputes = (match?.disputes || []).filter(d => d.period !== 'half');
  const openDisputes = disputes.filter(d => ['open', 'under_review'].includes(d.status));
  const windowMinutes = info?.options?.dispute_window_minutes ?? 24 * 60;
  const windowOver = Boolean(match?.completed_at)
    && Date.now() - new Date(match.completed_at).getTime() > windowMinutes * 60000;
  const myDisputeOpen = match?.my_dispute && ['open', 'under_review'].includes(match.my_dispute.status);
  const absolute = url => (url && url.startsWith('/') ? `${API}${url}` : url);

  const scoreLine = sub => [
    `${one} ${sub.score_p1} - ${sub.score_p2} ${two}`,
    sub.penalties_p1 != null ? tt('match.onPens', '{a} - {b} on penalties')
      .replace('{a}', sub.penalties_p1).replace('{b}', sub.penalties_p2) : null,
  ].filter(Boolean).join(', ');

  const picture = url => url && (
    <a className={styles.picture} href={absolute(url)} target="_blank" rel="noopener noreferrer">
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={absolute(url)} alt={tt('match.screenshot', 'Screenshot of the result')} />
      <span>{tt('match.seeScreenshot', 'See the screenshot')}</span>
    </a>
  );

  // `key` names the box; `beside` is its pair, so a half filled score says which half.
  const numberBox = (label, value, onChange, key, beside = '') => {
    const wrong = value !== '' && !whole(value)
      ? tt('match.wholeOnly', 'Whole numbers only: 0, 1, 2 and so on.')
      : value === '' && (left[key] || beside !== '') ? tt('match.enterNumber', 'Enter a number. Nothing scored is 0.') : '';
    return (
      <label key={key} className={styles.field}>
        <span className={styles.label}>{label}</span>
        <input className={`${styles.input} ${styles.number}`} type="text" inputMode="numeric" maxLength={6}
               value={value} onChange={onChange} disabled={busy} aria-invalid={Boolean(wrong)}
               onBlur={() => setLeft(prev => (prev[key] ? prev : { ...prev, [key]: true }))} />
        {wrong && <span className={styles.problem}>{wrong}</span>}
      </label>
    );
  };

  /* The sentence about the boxes, true at every moment: what they hold, and
     what is on the match when they hold something else. */
  const typedBoxes = [s1, s2, p1, p2, ...(twoLegs ? legs.flat() : ['', '', '', ''])];
  const boxesFilled = (twoLegs ? legs.flat() : [s1, s2, p1, p2]).some(v => v !== '');
  const inBoxesNow = source => boxesOf(source, twoLegs).every((v, i) => String(v) === String(typedBoxes[i]));
  const putInBoxes = source => {
    const next = boxesOf(source, twoLegs);
    setS1(next[0]); setS2(next[1]); setP1(next[2]); setP2(next[3]);
    setLegs([[next[4], next[5]], [next[6], next[7]]]);
    setLeft({}); setTouched(true);
  };
  const aboutBoxes = () => {
    const done = match.status === 'completed';
    const report = (pending || match.status === 'disputed') && waiting && !waiting.mine ? waiting : null;
    const live = match.status === 'in_progress' && (match.score_p1 || match.score_p2) ? match : null;
    const source = done ? match : report || live;
    if (!source) return null;
    if (inBoxesNow(source)) {
      return (
        <p className={styles.muted}>
          {done ? tt('match.boxesResult', 'The boxes hold the result this match already has.')
            : report ? tt('match.prefilledReport', 'The boxes hold what a player reported. Change them if it is wrong.')
              : tt('match.prefilledLive', 'The boxes hold the live score.')}
        </p>
      );
    }
    const line = scoreLine(source);
    return (
      <>
        <p className={styles.muted}>
          {[boxesFilled ? tt('match.boxesTyped', 'The boxes hold what you typed.') : '',
            (done ? tt('match.hasResultNow', 'This match now has the result {line}.')
              : report ? tt('match.playerSent', 'A player reported {line}.')
                : tt('match.liveNow', 'The live score is {line}.')).replace('{line}', () => line),
          ].filter(Boolean).join(' ')}
        </p>
        {/* A replacement being asked about has its own two buttons. */}
        {!standing && (
          <button type="button" className={styles.quiet} disabled={busy} onClick={() => putInBoxes(source)}>
            {tt('match.putInBoxes', 'Put it in the boxes')}
          </button>
        )}
      </>
    );
  };
  // What a press that replaces would write.
  // With the half time where there is one: two recordings can differ in that alone.
  const withHalf = (line, half_time) => [line, halfTimeLine(tt, { half_time })].filter(Boolean).join(', ');
  const typedLine = () => withHalf(
    scoreLine({ score_p1: s1, score_p2: s2, penalties_p1: needsPens ? p1 : null, penalties_p2: p2 }),
    halfBoxes.changed && halfBoxes.ready ? halfBoxes.list() : []);
  const standingLine = () => withHalf(scoreLine({
    score_p1: standing.score?.[0], score_p2: standing.score?.[1],
    penalties_p1: standing.penalties?.[0], penalties_p2: standing.penalties?.[1],
  }), standing.half_time);
  // Recording with one half-time box empty would drop what was typed.
  const halfWait = Boolean(staff) && !halfBoxes.ready;

  const resultForm = showForm && (
    <section className={styles.block} key="form">
      <p className={styles.blockTitle}>
        {asRecorder ? tt('match.recordTitle', 'Record the result')
          : editing ? tt('match.changeTitle', 'Change what you sent')
            : tt('match.reportTitle', 'Report the result')}
      </p>
      <p className={styles.muted}>{bestOfText}</p>
      {asRecorder && aboutBoxes()}
      {twoLegs ? (
        <>
          {[0, 1].map(leg => (
            <div key={leg}>
              <p className={styles.muted}>{tt('match.legN', 'Leg {n}').replace('{n}', leg + 1)}</p>
              <div className={styles.scoreInputs}>
                {numberBox(one, legs[leg][0], e => setLeg(leg, 0, e.target.value), `leg${leg}a`, legs[leg][1])}
                {numberBox(two, legs[leg][1], e => setLeg(leg, 1, e.target.value), `leg${leg}b`, legs[leg][0])}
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
          {numberBox(one, s1, e => type(setS1, e.target.value), 's1', s2)}
          {numberBox(two, s2, e => type(setS2, e.target.value), 's2', s1)}
        </div>
      )}
      {unfinished && (
        <p className={styles.muted} role="status">
          {tt('match.seriesShort', 'Best of {n}: the first to {w} wins. Enter the finished series.')
            .replace('{n}', bestOf).replace('{w}', needed)}
        </p>
      )}
      {level && !drawStands && !series && namedRule && (
        <div className={styles.choiceRow} role="group" aria-label={tt('match.whoThrough', 'Who goes through')}>
          {[[match.participant_1.registration_id, one], [match.participant_2.registration_id, two]].map(([v, text]) => (
            <button key={v} type="button" disabled={busy} aria-pressed={winnerPick === v}
                    className={`${styles.choice} ${winnerPick === v ? styles.choiceOn : ''}`}
                    onClick={() => setWinnerPick(winnerPick === v ? null : v)}>
              {tt('match.namedGoes', '{name} goes through').replace('{name}', () => text)}
            </button>
          ))}
        </div>
      )}
      {needsPens && (
        <>
          <p className={styles.muted}>
            {namedRule
              ? tt('match.pensOrName', 'Level. Name who goes through above, or enter the penalties.')
              : tableFormat
                ? tt('match.pensHintTable', 'Level, and this match needs a winner. Enter the shoot-out.')
                : tt('match.pensHint', 'Level in a knockout, so it went to penalties. Enter the shoot-out.')}
          </p>
          <div className={styles.scoreInputs}>
            {numberBox(tt('match.pensFor', 'Penalties, {name}').replace('{name}', () => one), p1, e => type(setP1, e.target.value), 'p1', p2)}
            {numberBox(tt('match.pensFor', 'Penalties, {name}').replace('{name}', () => two), p2, e => type(setP2, e.target.value), 'p2', p1)}
          </div>
          {whole(p1) && whole(p2) && Number(p1) === Number(p2) && (
            <p className={styles.muted} role="status">
              {tt('match.pensLevel', 'A shoot-out cannot end level. Enter the final shoot-out score.')}
            </p>
          )}
        </>
      )}
      {level && drawStands && (
        <p className={styles.muted}>{tt('match.drawCounts', 'A draw counts here. Both sides get the draw points.')}</p>
      )}
      {!asRecorder && (
        <div className={styles.field}>
          <span className={styles.label}>
            {match.screenshot_required
              ? tt('match.screenshotNeeded', 'Screenshot of the result, required')
              : tt('match.screenshot', 'Screenshot of the result')}
          </span>
          <label className={styles.upload}>
            <input className={styles.fileInput} type="file" accept="image/png,image/jpeg,image/webp"
                   onChange={e => { setShot(e.target.files?.[0] || null); setProblem(''); }} disabled={busy} />
            <span>{shot ? shot.name : tt('match.addScreenshot', 'Add a screenshot')}</span>
          </label>
          {shot && (
            <button type="button" className={styles.textButton} disabled={busy}
                    onClick={() => { setShot(null); setProblem(''); }}>
              {tt('match.removeScreenshot', 'Remove the screenshot')}
            </button>
          )}
        </div>
      )}
      {said('form')}
      {standing && (
        <div className={styles.quote} role="alert">
          <p>
            {tt('match.alreadyHas', 'This match already has a result: {line}.').replace('{line}', standingLine)}{' '}
            {standing.by_players
              ? tt('match.agreedByPlayers', 'The two sides agreed it.')
              : tt('match.enteredByStaff', 'Somebody running the tournament recorded it.')}
          </p>
          <p>
            {scoreReady
              ? tt('match.wouldBecome', 'It would become {line}.').replace('{line}', typedLine)
              : tt('match.wouldBecomeNone', 'Enter a whole result in the boxes to replace it.')}
          </p>
        </div>
      )}
      {halfWait && (
        <p className={styles.muted} role="status">
          {tt('match.htFillBoth', 'Fill in both half-time boxes, or clear both, before recording the result.')}
        </p>
      )}
      <div className={styles.row}>
        {standing ? (
          <>
            <button type="button" className={styles.danger} disabled={busy || !scoreReady || halfWait} onClick={() => record(true)}>
              {tt('match.replaceYes', 'Yes, replace it')}
            </button>
            <button type="button" className={styles.quiet} disabled={busy} onClick={keepStanding}>
              {tt('match.replaceKeep', 'Keep what is there')}
            </button>
          </>
        ) : (
        <button type="button" className={styles.primary}
                disabled={busy || !scoreReady || (needsShot && !shot) || (asRecorder && halfWait)}
                onClick={asRecorder ? () => record() : report}>
          {busy ? tt('match.sending', 'Sending…')
            : asRecorder ? tt('match.recordNow', 'Record this result')
              : tt('match.reportNow', 'Send the result')}
        </button>
        )}
        {staff && !asRecorder && !standing && (
          <button type="button" className={styles.quiet} disabled={busy || !scoreReady || halfWait} onClick={() => record()}>
            {tt('match.recordFinal', 'Record it as final, without confirmation')}
          </button>
        )}
        {editing && (
          <button type="button" className={styles.quiet} disabled={busy} onClick={() => setEditing(false)}>
            {tt('ui.cancel.0f8e', 'Cancel')}
          </button>
        )}
      </div>
      {!asRecorder && (
        <p className={styles.muted}>{tt('match.afterSend', 'Your opponent sees the score and confirms it or says it is wrong.')}</p>
      )}
    </section>
  );

  // What each side wrote, with its picture, and the ruling where it may be made.
  const disputeBlock = staff && disputes.length > 0 && (
    <section className={styles.block} key="disputes">
      <p className={styles.blockTitle}>{tt('match.disputesTitle', 'Disputes')}</p>
      {(match.score_submissions || []).filter(sub => sub.period !== 'half').map(sub => (
        <div key={sub.id} className={styles.quote}>
          <p>{tt('match.reportedAs', 'Reported: {line}').replace('{line}', () => scoreLine(sub))}</p>
          {picture(sub.evidence_url)}
        </div>
      ))}
      {disputes.map(d => (
        <div key={d.dispute_id} className={styles.quote}>
          <p className={styles.quoteWho}>
            {tt('match.disputeBy', '{name} says')
              .replace('{name}', () => (d.side === 1 ? one : d.side === 2 ? two : d.raised_by))}
          </p>
          <p>{d.description}</p>
          {(d.evidence || []).map(url => <span key={url}>{picture(url)}</span>)}
          {!['open', 'under_review'].includes(d.status) && (
            <p className={styles.muted}>
              {d.status === 'resolved' ? tt('match.disputeUpheld', 'Upheld.') : tt('match.disputeThrown', 'Dismissed.')}
              {d.resolution_note ? ` ${d.resolution_note}` : ''}
            </p>
          )}
        </div>
      ))}
      {match.can_rule_disputes && openDisputes.length > 0 && (
        <>
          <label className={styles.field}>
            <span className={styles.label}>{tt('match.ruleNote', 'What you decided, both sides read it')}</span>
            <textarea className={styles.textarea} rows={2} maxLength={500} value={ruling}
                      onChange={e => setRuling(e.target.value)} disabled={busy} />
          </label>
          <p className={styles.muted}>
            {match.status === 'disputed'
              ? (tableFormat
                ? tt('match.ruleHeldTable', 'Keep the reported score and it counts. Clear it and the match is played or entered again.')
                : tt('match.ruleHeld', 'Keep the reported score and the match moves on. Clear it and the match is played or entered again.'))
              : tt('match.ruleDone', 'This result already counts. To change the score, take it off below and record it again.')}
          </p>
          <div className={styles.row}>
            <button type="button" className={styles.primary} disabled={busy}
                    onClick={() => rule(openDisputes[0], 'dismissed')}>
              {match.status === 'disputed'
                ? tt('match.ruleKeep', 'The reported score stands')
                : tt('match.ruleDismiss', 'Dismiss the dispute')}
            </button>
            <button type="button" className={styles.quiet} disabled={busy}
                    onClick={() => rule(openDisputes[0], 'upheld')}>
              {match.status === 'disputed'
                ? tt('match.ruleClear', 'Clear the reported score')
                : tt('match.ruleUphold', 'Uphold the dispute')}
            </button>
          </div>
          {said('ruling')}
        </>
      )}
    </section>
  );

  const checkInBlock = open && bothKnown && match?.check_in?.deadline && (
    <section className={styles.block} key="checkin">
      <p className={styles.blockTitle}>{tt('match.checkInTitle', 'Check in')}</p>
      <p className={styles.muted}>
        {tt('match.checkInForfeit', 'Both sides check in by {time}. A side that has not, when the other has, loses by forfeit.')
          .replace('{time}', formatWithZone(match.check_in.deadline))}
      </p>
      <ul className={styles.checks}>
        {[[one, match.check_in.p1_at, 1], [two, match.check_in.p2_at, 2]].map(([who, at, n]) => (
          <li key={n} className={at ? styles.in : styles.notIn}>
            {who}: {at ? tt('match.isIn', 'checked in') : tt('match.notIn', 'not yet')}
          </li>
        ))}
      </ul>
      {slot && !match.check_in[`p${slot}_at`] && (
        <button type="button" className={styles.primary} disabled={busy} onClick={checkIn}>
          {tt('match.checkInNow', 'I am here, check me in')}
        </button>
      )}
      {said('checkin')}
    </section>
  );

  const hostsByStaff = match?.room_host === 'organiser';
  const maySetRoom = iHost || staff;
  const roomBody = open && bothKnown && !venue && (slot || staff || memberOnly) && (
    <>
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
          {maySetRoom
            ? tt('match.roomYouHost', 'You make the room. Create it in the game, then post its code here.')
            : hostsByStaff
              ? tt('match.roomOrganiser', 'The organiser makes the room and posts its code here.')
              : memberOnly
                ? tt('match.roomMember', 'The room code appears here as soon as it is posted.')
                : tt('match.roomWaiting', 'The other side makes the room and posts its code here.')}
        </p>
      )}
      {maySetRoom && (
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
      {said('room')}
    </>
  );

  const fold = (key, title, hint, body) => body && (
    <details className={styles.fold} key={key}>
      <summary>
        <span>{title}</span>
        {hint && <span className={styles.foldHint}>{hint}</span>}
      </summary>
      <div className={styles.foldBody}>{body}</div>
    </details>
  );

  const timeBody = open && staff && (
    <>
      <p className={styles.muted}>
        {match.check_in_minutes > 0
          ? tt('match.timeHelp', 'Set when this match starts. Its check-in moves with it, and both sides are told.')
          : tt('match.timeHelpPlain', 'Set when this match starts. Both sides are told.')}
      </p>
      <div className={styles.row}>
        <label className={styles.field}>
          <span className={styles.label}>{tt('match.startsLabel', 'Starts')}</span>
          <DateField value={when} onChange={e => setWhen(e.target.value)} withTime
                     className={styles.input} ariaLabel={tt('match.startsLabel', 'Starts')} />
        </label>
        <button type="button" className={styles.quiet}
                disabled={busy || !when
                  || when === (match.scheduled_at ? isoToLocalInput(match.scheduled_at) : '')}
                onClick={() => moveMatch()}>
          {tt('match.move', 'Move the match')}
        </button>
      </div>
      {said('time')}
      <p className={styles.muted}>
        {tt('match.placeHelp', 'Which station and which wave this match is played on. Both sides see it.')}
      </p>
      <div className={styles.row}>
        <label className={styles.field}>
          <span className={styles.label}>{tt('match.stationLabel', 'Station')}</span>
          {stationList.length > 0
            ? <select className={styles.input} value={station}
                      onChange={e => setStation(e.target.value)} disabled={busy}>
                <option value="">{tt('match.noStation', 'No station yet')}</option>
                {station && !stationList.some(s => s.name === station) &&
                  <option value={station}>{station}</option>}
                {stationList.map(s => <option key={s.name} value={s.name}
                  disabled={s.working === false && s.name !== match?.station}>
                  {s.working === false ? `${s.name} (${tt('stations.outOfOrder', 'Out of order')})` : s.name}
                </option>)}
              </select>
            : <input className={styles.input} value={station} maxLength={40}
                     onChange={e => setStation(e.target.value)} disabled={busy} />}
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{tt('match.waveLabel', 'Wave')}</span>
          <input className={styles.input} value={wave} maxLength={40}
                 onChange={e => setWave(e.target.value)} disabled={busy} />
        </label>
        <button type="button" className={styles.quiet} disabled={busy} onClick={() => placeMatch()}>
          {tt('match.placeSave', 'Save station and wave')}
        </button>
      </div>
      {said('place')}
    </>
  );

  const rulesBody = mayShape && match?.status === 'scheduled' && (
    <>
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
          {/* A table plays home and away as two matches, so two legs is a
              knockout's choice; a draw standing is a table's. */}
          {!tableFormat && (
            <div className={styles.choiceRow} role="group" aria-label={tt('match.rulesLegs', 'A tie is')}>
              {[[1, tt('match.rulesOneMatch', 'One match')], [2, tt('match.rulesTwoLegs', 'Two legs, total goals')]].map(([v, text]) => (
                <button key={v} type="button" disabled={busy} aria-pressed={rules.legs === v}
                        className={`${styles.choice} ${rules.legs === v ? styles.choiceOn : ''}`}
                        onClick={() => setRules(prev => ({ ...prev, legs: v }))}>{text}</button>
              ))}
            </div>
          )}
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
          {tableFormat && (
            <div className={styles.choiceRow} role="group" aria-label={tt('match.rulesDraw', 'When it ends level')}>
              {[[true, tt('match.rulesDrawStands', 'A draw stands')], [false, tt('match.rulesNeedsWinner', 'It needs a winner')]].map(([v, text]) => (
                <button key={String(v)} type="button" disabled={busy} aria-pressed={rules.draw_allowed === v}
                        className={`${styles.choice} ${rules.draw_allowed === v ? styles.choiceOn : ''}`}
                        onClick={() => setRules(prev => ({ ...prev, draw_allowed: v }))}>{text}</button>
              ))}
            </div>
          )}
          <div className={styles.choiceRow} role="group" aria-label={tt('match.rulesScope', 'Change it for')}>
            {[[false, tt('match.rulesThis', 'This match')], [true, tt('match.rulesWholeRound', 'Every match in this round')]].map(([v, text]) => (
              <button key={String(v)} type="button" disabled={busy} aria-pressed={rules.whole_round === v}
                      className={`${styles.choice} ${rules.whole_round === v ? styles.choiceOn : ''}`}
                      onClick={() => setRules(prev => ({ ...prev, whole_round: v }))}>{text}</button>
            ))}
          </div>
          {said('rules')}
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
    </>
  );

  const settingsBody = mayShape && (match?.game_settings || []).length > 0 && recordable && (
    !gsEdit ? (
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
        {said('settings')}
        <div className={styles.row}>
          <button type="button" className={styles.primary} disabled={busy} onClick={saveGameSettings}>
            {tt('match.gsSave', 'Save game settings')}
          </button>
          <button type="button" className={styles.quiet} disabled={busy} onClick={() => setGsEdit(null)}>
            {tt('ui.cancel.0f8e', 'Cancel')}
          </button>
        </div>
      </>
    )
  );

  // Somebody did not come. One side: record it for the side that did. Neither:
  // nobody goes on, said before the press.
  const absentBody = staff && open && bothKnown && (
    <>
      <p className={styles.muted}>
        {tt('match.oneAbsent', 'If one side did not turn up, record the score for the side that did.')}
      </p>
      {match.can_record_neither ? (
        <>
          <p className={styles.muted}>
            {tableFormat
              ? tt('match.neitherMeansTable', 'If neither side turned up, the match is closed and neither side gets anything from it.')
              : tt('match.neitherMeans', 'If neither side turned up, nobody goes on from this match. The place it feeds stays empty, and whoever meets it goes through without playing.')}
          </p>
          {!confirmNeither ? (
            <button type="button" className={styles.quiet} disabled={busy} onClick={() => setConfirmNeither(true)}>
              {tt('match.neitherStart', 'Neither side turned up')}
            </button>
          ) : (
            <div className={styles.row}>
              <button type="button" className={styles.danger} disabled={busy} onClick={neither}>
                {tableFormat ? tt('match.neitherSureTable', 'Yes, close it with no result')
                  : tt('match.neitherSure', 'Yes, close it with nobody going on')}
              </button>
              <button type="button" className={styles.quiet} disabled={busy} onClick={() => setConfirmNeither(false)}>
                {tt('ui.cancel.0f8e', 'Cancel')}
              </button>
            </div>
          )}
          {said('absent')}
        </>
      ) : match.neither_refusal && (
        <p className={styles.muted}>
          {apiMessage(tt, match.neither_refusal, 'match.actionFailed', match.neither_refusal.message)}
        </p>
      )}
    </>
  );

  const reopenBlock = mayReopen && (['completed', 'walkover_p1', 'walkover_p2'].includes(match?.status)
    || match?.forfeit_reason === 'both_no_show') && (
    <section className={styles.block} key="reopen">
      <p className={styles.blockTitle}>{tt('match.reopenTitle', 'Take this result off')}</p>
      {/* Only when it can be done, and about the next match only where there is one. */}
      {!match.reopen_refusal && (
        <p className={styles.muted}>
          {tableFormat || match.is_final || match.winner_place
            ? tt('match.reopenHelpPlain', 'The score is cleared and the match is open again. You see what it takes before anything changes.')
            : tt('match.reopenHelpAll', 'The score is cleared and the match is open again. The winner comes back out of the next match; if that one has been played, its result comes back off too, and you see every result it takes before anything changes.')}
        </p>
      )}
      {match.reopen_refusal ? (
        <p className={styles.muted}>
          {apiMessage(tt, match.reopen_refusal, 'match.actionFailed', match.reopen_refusal.message)}
        </p>
      ) : !confirmReopen ? (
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
                  <li key={i} className={styles.previewRow}>{matchLine(tt, m, match?.format)}</li>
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
      {said('reopen')}
    </section>
  );

  const pendingBlock = pending && (
    <section className={styles.block} key="pending">
      <p className={styles.blockTitle}>{tt('match.pendingTitle', 'Waiting for confirmation')}</p>
      {waiting && (
        <p className={styles.muted}>
          {tt('match.reportedAs', 'Reported: {line}').replace('{line}', () => scoreLine(waiting))}
        </p>
      )}
      {picture(waiting?.evidence_url)}
      {/* Somebody on a side who does not act for it: who sent it, and who answers. */}
      {memberOnly && !staff && (
        <p className={styles.muted}>
          {from === 'your_side' ? tt('match.sideSentThis', 'Your side sent this. The other side confirms it.')
            : from === 'them'
              ? tt('match.themSent', '{name} sent it. Whoever runs your side confirms it.')
                .replace('{name}', () => (match.your_side === 1 ? two : one))
              : tt('match.otherConfirms', 'The side that did not send it confirms it.')}
        </p>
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
      {said('confirm')}
      {slot && mineWaiting && (
        <>
          <p className={styles.muted}>
            {from === 'you' ? tt('match.waitingOther', 'You sent this. The other side confirms it.')
              : tt('match.sideSentThis', 'Your side sent this. The other side confirms it.')}
          </p>
          {from === 'you' && !editing && playersReport && (
            <button type="button" className={styles.quiet} disabled={busy} onClick={() => setEditing(true)}>
              {tt('match.changeSent', 'I sent the wrong score')}
            </button>
          )}
        </>
      )}
    </section>
  );

  const canDisputeDone = slot && match?.status === 'completed' && !myDisputeOpen && !disputing;

  const disputeForm = disputing && (
    <section className={styles.block} key="disputing">
      <p className={styles.blockTitle}>{tt('match.disputeTitle', 'What is wrong with it')}</p>
      <textarea className={styles.textarea} rows={3} maxLength={500} value={reason}
                onChange={e => setReason(e.target.value)} disabled={busy}
                aria-label={tt('match.disputeTitle', 'What is wrong with it')}
                placeholder={tt('match.disputePlaceholder', 'Say what happened. The organiser reads this.')} />
      {said('dispute')}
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
  );

  // Said to whoever was not asked: the side whose result went away reads why.
  const upheld = !staff && open && !match?.my_dispute && disputes.find(d => d.status === 'resolved');

  const playerNotes = match && (
    <div key="notes" className={styles.notes}>
      {memberOnly && (
        <p className={styles.muted}>
          {tt('match.memberOnly', 'You play for {side}. Whoever runs {side} reports and confirms the result.')
            .replace(/\{side\}/g, () => (match.your_side === 1 ? one : two))}
        </p>
      )}
      {upheld && (
        <p className={styles.muted} role="status">
          {tt('match.scoreCleared', 'The organiser upheld a dispute on this match and cleared the score.')}
          {upheld.resolution_note ? ` ${upheld.resolution_note}` : ''}
        </p>
      )}
      {slot && !staff && open && !playersReport && (
        <p className={styles.muted}>{tt('match.staffRecords', 'The organiser records the results here. There is nothing for you to send.')}</p>
      )}
      {myDisputeOpen && (
        <p className={styles.muted} role="status">
          {tt('match.myDisputeOpen', 'You disputed this result. It is with the organiser, who decides.')}
        </p>
      )}
      {myDisputeOpen && <p className={styles.quote}>{disputes.filter(d => d.side === slot).map(d => d.description).join(' ')}</p>}
      {match.my_dispute && ['resolved', 'dismissed'].includes(match.my_dispute.status) && (
        <p className={styles.muted}>
          {(match.my_dispute.status === 'resolved'
            ? tt('match.myDisputeResolved', 'Your dispute was settled.')
            : tt('match.myDisputeDismissed', 'Your dispute was dismissed.'))}
          {match.my_dispute.note ? ` ${match.my_dispute.note}` : ''}
        </p>
      )}
      {!staff && match.status === 'disputed' && !myDisputeOpen && (
        <p className={styles.muted} role="status">
          {tt('match.theyDisputed', 'This result is disputed. The organiser decides what stands.')}
        </p>
      )}
      {canDisputeDone && !windowOver && info?.status !== 'completed' && (
        <button type="button" className={styles.quiet} disabled={busy} onClick={() => setDisputing(true)}>
          {tt('match.disputeResult', 'Dispute this result')}
        </button>
      )}
      {canDisputeDone && (windowOver || info?.status === 'completed') && (
        <p className={styles.muted}>{tt('match.disputeClosed', 'The time to dispute this result has passed.')}</p>
      )}
    </div>
  );

  const folds = [
    fold('time', tt('match.foldTime', 'Time and station'),
      match?.scheduled_at ? formatWithZone(match.scheduled_at) : null, timeBody),
    staff && fold('room', tt('match.roomTitle', 'The room in the game'), match?.room_code || null, roomBody),
    fold('rules', tt('match.rulesTitle', 'How this match is played'), null, rulesBody),
    fold('settings', tt('match.gsTitle', 'Game settings for this match'), null, settingsBody),
    fold('absent', tt('match.foldAbsent', 'Did not turn up'), null, absentBody),
  ];

  const drawn = {
    form: showForm, ruling: disputeBlock, checkin: checkInBlock, room: roomBody, time: timeBody,
    place: timeBody, rules: rulesBody, settings: settingsBody, absent: absentBody,
    reopen: reopenBlock, confirm: pendingBlock, dispute: disputing,
  };

  const halfBlock = match && (
    <HalfTime key="half" tt={tt} match={match} one={one} two={two} slot={slot} staff={staff}
              playersReport={playersReport} open={open} pending={pending} twoLegs={twoLegs}
              boxes={halfBoxes} busy={busy} onSave={saveHalf} onSend={sendHalf} onConfirm={confirmHalf}
              onReject={rejectHalf} onRule={ruleHalf} said={said('half')} />
  );

  // Who records sees the result first; who plays sees what to do in the order
  // they do it: check in, the room, then the score.
  const body = staff
    ? [halfBlock, resultForm, disputeBlock, pendingBlock, checkInBlock, ...folds, reopenBlock, playerNotes, disputeForm]
    : [pendingBlock, disputeForm, checkInBlock,
      roomBody && (
        <section className={styles.block} key="room">
          <p className={styles.blockTitle}>{tt('match.roomTitle', 'The room in the game')}</p>
          {roomBody}
        </section>
      ),
      halfBlock, resultForm, playerNotes];

  if (outsider) return <PublicFixture matchId={matchId} tournamentRef={tournamentRef} onClose={onClose} />;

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
        {!loading && !match && (
          <div className={styles.block}>
            <p className={styles.problem} role="alert">
              {problem || tt('match.loadFailed', 'This match could not be opened.')}
            </p>
            <button type="button" className={styles.quiet} onClick={() => { setLoading(true); load(); }}>
              {tt('common.tryAgain', 'Try again')}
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
              {['completed', 'pending_opponent_confirm', 'disputed', 'walkover_p1', 'walkover_p2'].includes(match.status)
                || (match.status === 'in_progress' && match.score_p1 != null)
                ? `${match.score_p1 ?? 0} - ${match.score_p2 ?? 0}` : tt('match.vs', 'v')}
              {match.status === 'in_progress' && <span className={styles.pens}>{tt('diagram.live', 'Live')}</span>}
              {Number(match.legs) > 1 && (match.games || []).length === 2 && (
                <span className={styles.pens}>
                  {match.games.map((g, i) => tt('match.legScore', 'Leg {n}: {a} - {b}')
                    .replace('{n}', i + 1).replace('{a}', g.p1).replace('{b}', g.p2)).join(', ')}
                </span>
              )}
              {halfTimeLine(tt, match) && <span className={styles.pens}>{halfTimeLine(tt, match)}</span>}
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
            <div><dt>{tt('match.statusLabel', 'Status')}</dt>
              <dd>{match.forfeit_reason === 'both_no_show'
                ? tt('bracket.neitherTurnedUp', 'Neither side turned up') : statusText(match.status)}</dd></div>
            <div><dt>{tt('match.formatLabel', 'Played as')}</dt><dd>{bestOfText}{playedFrom ? ` (${playedFrom})` : ''}</dd></div>
            {open && match.scheduled_at && (
              <div><dt>{tt('match.startsLabel', 'Starts')}</dt>
                <dd>{formatWithZone(match.scheduled_at)}</dd></div>
            )}
            {match.station && (
              <div><dt>{tt('match.stationLabel', 'Station')}</dt><dd>{match.station}
                {stationList.some(s => s.name === match.station && s.working === false) &&
                  ` (${tt('stations.outOfOrder', 'Out of order')})`}</dd></div>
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
                  ? tt('match.noShowNamed', '{name} did not check in in time.').replace('{name}', () => noShowSide)
                  : tt('match.noShow', 'The other side did not check in in time.')}</dd></div>
            )}
            {match.status === 'bye' && match.forfeit_reason !== 'both_no_show' && (
              <div><dt>{tt('match.resultLabel', 'Result')}</dt>
                <dd>{tt('bracket.bye', 'Through without playing')}
                  <InfoTip text={tt('bracket.tip.bye', 'A bye: nobody was drawn against this side, so it moves on without playing.')} /></dd></div>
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
          {/* What happened, and where to go from here. */}
          {after && (
            <section className={styles.after} role="status">
              {after.lines.map(line => <p key={line}>{line}</p>)}
              {after.next && (
                <button type="button" className={styles.nextButton} onClick={() => onGo(after.next.match_id)}>
                  {tt('match.nextGo', 'Next: {a} v {b}')
                    .replace('{a}', () => after.next.participant_1.name)
                    .replace('{b}', () => after.next.participant_2.name)}
                </button>
              )}
              <button type="button" className={styles.quiet} onClick={onClose}>
                {tt('match.done', 'Done')}
              </button>
            </section>
          )}
          {/* A refusal whose block is gone, or that had none. */}
          {problem && !drawn[problemAt] && <p className={styles.problem} role="alert">{problem}</p>}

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

          {staff && (
            <MatchStart path={`/tournament/match/${matchId}/start/`} token={token} strong
                        start={match.start} startedAt={match.started_at}
                        onDone={async () => { await load(); if (onChanged) onChanged(); }}
                        onRefused={() => load({ quiet: true })} />
          )}
          {body}
        </>}
      </div>
    </div>
  );
}
