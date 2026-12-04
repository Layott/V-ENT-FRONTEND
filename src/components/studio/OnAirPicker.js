'use client';

// What the broadcast has on air (build list B7). The scorebar and the versus
// card read this match's own names, pictures, score and penalties, so the score
// on air is the one the moderator keeps at the station, never a second one typed
// here. A station on air follows whatever is being played there; a single match
// stays put; "Nothing" puts the graphics back on what the operator typed.
//
// Filled chips with aria-pressed, like every other tab strip on the platform.

import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import styles from './on-air-picker.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function OnAirPicker({ tournamentRef, sessionId, token, setting, onChanged }) {
  const tt = useT();
  const [stations, setStations] = useState([]);
  const [matches, setMatches] = useState([]);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const loadChoices = useCallback(async () => {
    try {
      const [s, b] = await Promise.all([
        fetch(`${API}/tournament/${tournamentRef}/stations/`).then(r => r.json()),
        fetch(`${API}/tournament/get-tournament-brackets/${tournamentRef}/`,
              { headers: token ? { Authorization: `Bearer ${token}` } : {} }).then(r => r.json()),
      ]);
      setStations(s?.data?.stations || []);
      const rounds = b?.data?.rounds || b?.data?.bracket?.rounds || [];
      const all = rounds.flatMap(r => r.matches || []);
      setMatches(all.filter(m => ['in_progress', 'scheduled'].includes(m.status)
        && m.participant_1 && m.participant_2));
    } catch {
      // The choices are a convenience; the picker still offers Nothing.
    }
  }, [tournamentRef, token]);

  useEffect(() => { loadChoices(); }, [loadChoices]);

  const put = async (body) => {
    setBusy(true);
    setProblem('');
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef}/studio/sessions/${sessionId}/on-air/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        setProblem(apiMessage(tt, data, 'onAir.couldNotSave', 'That did not change what is on air.'));
        return;
      }
      onChanged?.();
    } catch {
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const station = setting?.station || null;
  const matchId = setting?.match_id || null;
  const sideName = (p) => p?.name || p?.username || tt('station.tbd', 'To be decided');

  return (
    <section className={styles.picker} aria-labelledby="on-air-title">
      <h3 id="on-air-title" className={styles.title}>{tt('onAir.title', 'On air')}</h3>
      <p className={styles.sub}>
        {tt('onAir.sub', 'The scorebar and the versus card show this match: its players, their pictures, and the score the moderator keeps at the station.')}
      </p>
      <div className={styles.chips} role="group" aria-label={tt('onAir.title', 'On air')}>
        <button type="button" disabled={busy} aria-pressed={!station && !matchId}
                className={!station && !matchId ? styles.chipOn : styles.chip}
                onClick={() => put({ clear: true })}>
          {tt('onAir.nothing', 'Nothing (what I type)')}
        </button>
        {stations.map(s => (
          <button key={s.slug} type="button" disabled={busy} aria-pressed={station === s.slug}
                  className={station === s.slug ? styles.chipOn : styles.chip}
                  onClick={() => put({ station: s.slug })}>
            {s.name}{s.streamed ? ` · ${tt('stations.streamed', 'On stream')}` : ''}
          </button>
        ))}
      </div>
      {matches.length > 0 && (
        <label className={styles.field}>
          <span className={styles.label}>{tt('onAir.oneMatch', 'Or hold one match')}</span>
          <select className={styles.select} disabled={busy} value={matchId || ''}
                  onChange={e => e.target.value && put({ match_id: Number(e.target.value) })}>
            <option value="">{tt('onAir.pickMatch', 'Choose a match')}</option>
            {matches.map(m => (
              <option key={m.id || m.match_id} value={m.id || m.match_id}>
                {tt('station.round', 'Round {n}').replace('{n}', String(m.round_number))}
                {': '}{sideName(m.participant_1)} {tt('station.vs', 'vs')} {sideName(m.participant_2)}
              </option>
            ))}
          </select>
        </label>
      )}
      {problem && <p className={styles.problem} role="alert">{problem}</p>}
    </section>
  );
}
