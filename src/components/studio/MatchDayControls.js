'use client';

// The clock and the MVP, run from the studio console (build list B8).
//
// The clock is kept on the server as when it started and what had run before,
// so every browser source shows the same time, and a page restarted mid-show
// picks it up again. The MVP is the tournament's own fact, carried in the feed
// with the player's picture, so any graphic can show it.

import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import styles from './on-air-picker.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

function mmss(total) {
  const s = Math.max(0, Math.floor(total || 0));
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export default function MatchDayControls({ tournamentRef, sessionId, token }) {
  const tt = useT();
  const [clock, setClock] = useState(null);
  const [label, setLabel] = useState('');
  const [mode, setMode] = useState('up');
  const [minutes, setMinutes] = useState('10');
  const [people, setPeople] = useState([]);
  const [mvpId, setMvpId] = useState('');
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [said, setSaid] = useState('');

  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' };

  const loadPeople = useCallback(async () => {
    try {
      const res = await fetch(`${API}/tournament/get-tournament-participants/${tournamentRef}/`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const body = await res.json();
      setPeople((body?.data?.participants || []).map(p => ({
        id: p.registration_id, name: p.participant?.name || p.participant?.handle || '',
      })).filter(p => p.name));
    } catch {
      // Without the list the MVP box stays empty; the clock still works.
    }
  }, [tournamentRef, token]);

  useEffect(() => { loadPeople(); }, [loadPeople]);

  const post = async (path, body, done) => {
    setBusy(true);
    setProblem('');
    setSaid('');
    try {
      const res = await fetch(`${API}${path}`, { method: 'POST', headers, body: JSON.stringify(body) });
      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        setProblem(apiMessage(tt, data, 'matchDay.couldNotSave', 'That did not save.'));
        return;
      }
      done?.(data.data);
    } catch {
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const clockPath = `/tournament/${tournamentRef}/studio/sessions/${sessionId}/clock/`;
  const runClock = (action) => post(clockPath, {
    action, label: label.trim(), mode,
    duration_s: Math.max(0, Math.round(Number(minutes || 0) * 60)),
  }, (data) => setClock(data.clock));

  const saveMvp = () => post(`/tournament/${tournamentRef}/studio/mvp/`,
    mvpId ? { registration_id: Number(mvpId), note: note.trim() } : { clear: true },
    () => setSaid(mvpId ? tt('matchDay.mvpSaved', 'MVP saved. Every graphic bound to the MVP shows them now.')
      : tt('matchDay.mvpCleared', 'No MVP named.')));

  return (
    <section className={styles.picker} aria-labelledby="match-day-title">
      <h3 id="match-day-title" className={styles.title}>{tt('matchDay.title', 'Clock and MVP')}</h3>

      <p className={styles.sub}>
        {tt('matchDay.clockSub', 'A clock every graphic can show, counting up from zero or down from a length you set.')}
        {clock && <> {tt('matchDay.clockNow', 'Now: {time}, {state}.')
          .replace('{time}', mmss(clock.seconds))
          .replace('{state}', clock.running ? tt('matchDay.running', 'running') : tt('matchDay.stopped', 'stopped'))}</>}
      </p>
      <div className={styles.chips} role="group" aria-label={tt('matchDay.direction', 'Which way the clock counts')}>
        {[['up', tt('matchDay.up', 'Count up')], ['down', tt('matchDay.down', 'Count down')]].map(([key, word]) => (
          <button key={key} type="button" aria-pressed={mode === key} disabled={busy}
                  className={mode === key ? styles.chipOn : styles.chip} onClick={() => setMode(key)}>
            {word}
          </button>
        ))}
      </div>
      <div className={styles.row}>
        <label className={styles.field}>
          <span className={styles.label}>{tt('matchDay.label', 'Label (optional)')}</span>
          <input className={styles.select} value={label} maxLength={60}
                 placeholder={tt('matchDay.labelPlaceholder', 'Second half')}
                 onChange={e => setLabel(e.target.value)} />
        </label>
        {mode === 'down' && <label className={styles.field}>
          <span className={styles.label}>{tt('matchDay.minutes', 'Minutes')}</span>
          <input className={styles.select} inputMode="numeric" value={minutes}
                 onChange={e => setMinutes(e.target.value.replace(/[^0-9.]/g, ''))} />
        </label>}
      </div>
      <div className={styles.chips}>
        <button type="button" className={styles.chip} disabled={busy} onClick={() => runClock('start')}>
          {tt('matchDay.start', 'Start')}
        </button>
        <button type="button" className={styles.chip} disabled={busy} onClick={() => runClock('stop')}>
          {tt('matchDay.stop', 'Stop')}
        </button>
        <button type="button" className={styles.chip} disabled={busy} onClick={() => runClock('reset')}>
          {tt('matchDay.reset', 'Reset')}
        </button>
      </div>

      <div className={styles.row}>
        <label className={styles.field}>
          <span className={styles.label}>{tt('matchDay.mvp', 'MVP')}</span>
          <select className={styles.select} value={mvpId} disabled={busy} onChange={e => setMvpId(e.target.value)}>
            <option value="">{tt('matchDay.noMvp', 'Nobody yet')}</option>
            {people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </label>
        <label className={styles.field}>
          <span className={styles.label}>{tt('matchDay.mvpNote', 'Why (optional)')}</span>
          <input className={styles.select} value={note} maxLength={140}
                 placeholder={tt('matchDay.mvpNotePlaceholder', 'Six goals in three matches')}
                 onChange={e => setNote(e.target.value)} />
        </label>
      </div>
      <div className={styles.chips}>
        <button type="button" className={styles.chip} disabled={busy} onClick={saveMvp}>
          {tt('matchDay.saveMvp', 'Save MVP')}
        </button>
      </div>
      {said && <p className={styles.sub} role="status">{said}</p>}
      {problem && <p className={styles.problem} role="alert">{problem}</p>}
    </section>
  );
}
