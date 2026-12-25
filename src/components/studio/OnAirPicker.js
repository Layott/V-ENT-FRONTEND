'use client';

// What the broadcast has on air (build list B7). The scorebar and the versus
// card read this match's own names, pictures, score and penalties, so the score
// on air is the one the moderator keeps at the station, never a second one typed
// here. A station on air follows whatever is being played there; a single match
// stays put; "Nothing chosen" leaves the graphics showing the match being played.
//
// The first line says in words what is on air. A choice shows at once and
// settles with the server; a refused one goes back and says why.

import { useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import MatchChooser, { allMatches, matchTitle, matchWhere, useStudioMatches } from './MatchChooser';
import styles from './on-air-picker.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function OnAirPicker({ tournamentRef, sessionId, token, setting, onChanged }) {
  const tt = useT();
  const { data, problem: loadProblem, reload } = useStudioMatches(tournamentRef, token);
  const [pending, setPending] = useState(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [choosing, setChoosing] = useState(false);
  const holdButton = useRef(null);

  const savedStation = setting?.station || null;
  const savedMatch = setting?.match_id || null;
  // The server's answer has arrived in `setting`: it speaks again.
  useEffect(() => { setPending(null); }, [savedStation, savedMatch]);
  // A held match may be one the list loaded earlier did not know yet.
  useEffect(() => { if (savedMatch) reload(); }, [savedMatch, reload]);

  const station = pending ? pending.station : savedStation;
  const matchId = pending ? pending.matchId : savedMatch;
  const stations = data?.stations || [];

  const put = async (body, next) => {
    setPending(next);
    setBusy(true);
    setProblem('');
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef}/studio/sessions/${sessionId}/on-air/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const answer = await res.json();
      if (!res.ok || answer.status !== 'success') {
        setPending(null);
        setProblem(apiMessage(tt, answer, 'onAir.couldNotSave', 'That did not change what is on air.'));
        return;
      }
      onChanged?.();
    } catch {
      setPending(null);
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const sentence = () => {
    if (matchId) {
      const match = pending?.match || allMatches(data).find((m) => m.match_id === matchId);
      if (!match) return tt('onAir.nowHeld', 'On air: one match, held.');
      return tt('onAir.now', 'On air: {what}').replace('{what}',
        [matchWhere(match), matchTitle(tt, match), match.station].filter(Boolean).join(', '));
    }
    if (station) {
      const name = stations.find((s) => s.slug === station)?.name || station;
      return tt('onAir.nowStation', 'On air: whatever is being played at {station}').replace('{station}', name);
    }
    return tt('onAir.nowNothing', 'Nothing chosen. Graphics show the match being played.');
  };

  return (
    <section className={styles.picker} aria-labelledby="on-air-title"
             onKeyDown={(e) => {
               // The search box keeps Escape for itself while it has words in it.
               if (choosing && e.key === 'Escape') {
                 e.stopPropagation();
                 setChoosing(false);
                 holdButton.current?.focus();
               }
             }}>
      <h3 id="on-air-title" className={styles.title}>{tt('onAir.which', 'Which match the graphics show')}</h3>
      <p className={styles.now} role="status">{sentence()}</p>
      <p className={styles.sub}>
        {tt('onAir.sub', 'The scorebar and the versus card show this match: its players, their pictures, and the score the moderator keeps at the station.')}
      </p>

      {stations.length > 0 && (
        <div className={styles.field}>
          <span className={styles.label} id="on-air-follow">{tt('onAir.follow', 'Follow a station')}</span>
          <div className={styles.chips} role="group" aria-labelledby="on-air-follow">
            {stations.map((s) => (
              <button key={s.slug} type="button" disabled={busy} aria-pressed={station === s.slug}
                      className={station === s.slug ? styles.chipOn : styles.chip}
                      onClick={() => put({ station: s.slug }, { station: s.slug, matchId: null })}>
                {s.name}{s.streamed ? ` · ${tt('stations.streamed', 'On stream')}` : ''}
                {s.working === false ? ` · ${tt('stations.outOfOrder', 'Out of order')}` : ''}
              </button>
            ))}
          </div>
        </div>
      )}
      {data && stations.length === 0 && (
        <p className={styles.sub}>
          {tt('onAir.noStations', 'No stations yet. Stations are made in Match Control.')}{' '}
          {/* A full load on purpose: the console reads its tab from the address once. */}
          <a className={styles.link} href={`/tournaments/${tournamentRef}/manage?tab=match-control`}>
            {tt('onAir.openMatchControl', 'Open Match Control')}
          </a>
        </p>
      )}

      <div className={styles.chips}>
        <button type="button" ref={holdButton} aria-expanded={choosing} aria-pressed={!!matchId}
                className={matchId ? styles.chipOn : styles.chip}
                onClick={() => setChoosing((open) => !open)}>
          {tt('onAir.holdOne', 'Hold one match')}
        </button>
        <button type="button" disabled={busy} aria-pressed={!station && !matchId}
                className={!station && !matchId ? styles.chipOn : styles.chip}
                onClick={() => { setChoosing(false); put({ clear: true }, { station: null, matchId: null }); }}>
          {tt('onAir.nothingChosen', 'Nothing chosen')}
        </button>
      </div>
      {choosing && (
        <MatchChooser ownerRef={tournamentRef} token={token} value={matchId}
                      onChoose={(match) => {
                        if (busy) return;
                        setChoosing(false);
                        // The list is gone: focus goes back to what opened it.
                        holdButton.current?.focus();
                        put({ match_id: match.match_id }, { station: null, matchId: match.match_id, match });
                      }} />
      )}
      {/* The chooser says it itself while it is open. */}
      {loadProblem && !choosing && (
        <>
          <p className={styles.problem} role="alert">{loadProblem}</p>
          <div className={styles.chips}>
            <button type="button" className={styles.chip} onClick={reload}>
              {tt('matchChooser.retry', 'Try again')}
            </button>
          </div>
        </>
      )}
      {problem && <p className={styles.problem} role="alert">{problem}</p>}
    </section>
  );
}
