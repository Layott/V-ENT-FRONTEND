'use client';

// The venue fallback (build list B15, inbox 608-2). Layo, 3 December 2026: a
// LAN fallback "can", in the event's own design. So: before play, the organiser
// copies the tournament down to a file the venue PC loads (the same site,
// running there, with the event's uploaded designs); after play, the venue PC
// writes a results file and it comes back here. The send back is checked first
// and nothing is overwritten: a result this site already has differently is
// refused and named.

import { useMemo, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { downloadWithToken } from '@/lib/download';
import { useUnsaved } from '@/components/overlays/leaveGuard';
import styles from './venue-panel.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

// What each row's outcome is called, by the code the server sends.
const OUTCOME = {
  APPLIED: ['venue.out.applied', 'Applied'],
  // The same row in the check, before anything has moved.
  WILL_APPLY: ['venue.out.willApply', 'Will be applied'],
  ALREADY_THERE: ['venue.out.already', 'Already here'],
  LIVE_DIFFERS: ['venue.out.differs', 'Refused: this site has a different result'],
  SIDES_DIFFER: ['venue.out.sides', 'Refused: the players are different here'],
  NOT_THIS_TOURNAMENT: ['venue.out.notHere', 'Refused: not a match of this tournament'],
  RESULT_REFUSED: ['venue.out.refused', 'Refused: the result breaks a rule of this match'],
};

export default function VenuePanel({ tournamentRef, token, onChanged }) {
  const tt = useT();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [file, setFile] = useState(null);
  const [check, setCheck] = useState(null);
  const [done, setDone] = useState(null);
  useUnsaved(Boolean(file && !done), { discard: () => setFile(null) });
  const auth = useMemo(() => ({ Authorization: `Bearer ${token}` }), [token]);

  const copyDown = async () => {
    setBusy(true);
    setError('');
    const problem = await downloadWithToken(`${API}/tournament/${tournamentRef}/venue/snapshot/`, token,
      'venue-copy.json');
    setBusy(false);
    if (problem) setError(apiMessage(tt, { code: problem }, 'venue.copyFailed', 'The venue copy could not be made.'));
  };

  const send = async (preview) => {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const form = new FormData();
      form.append('file', file);
      form.append('preview', preview ? 'true' : 'false');
      const res = await fetch(`${API}/tournament/${tournamentRef}/venue/results/`, { method: 'POST', headers: auth, body: form });
      const body = await res.json().catch(() => ({}));
      if (body?.status !== 'success') {
        setError(apiMessage(tt, body, 'venue.sendFailed', 'That results file could not be used.'));
        return;
      }
      if (preview) { setCheck(body.data); setDone(null); } else { setDone(body.data); setCheck(null); onChanged?.(); }
    } catch (err) {
      setError(apiMessage(tt, err, 'venue.sendFailed', 'That results file could not be used.'));
    } finally {
      setBusy(false);
    }
  };

  const result = done || check;
  const willApply = check?.counts?.APPLIED || 0;

  return (
    <div className={styles.panel}>
      <h3 className={styles.title}>{tt('venue.title', 'Venue copy')}</h3>
      <p className={styles.hint}>
        {tt('venue.hint', 'For a venue with no internet you can trust. Before play, copy the tournament down and load it on the venue PC: the same bracket, broadcast and uploaded designs, run there. After play, bring its results file back here. Nothing on this site is overwritten: a result it already has differently is refused and named.')}
      </p>

      <div className={styles.actions}>
        <button type="button" className={styles.secondary} onClick={copyDown} disabled={busy}>
          {tt('venue.copyDown', 'Copy down for the venue')}
        </button>
      </div>

      <h4 className={styles.subtitle}>{tt('venue.sendBackTitle', 'Send the results back')}</h4>
      <label className={styles.fileRow}>
        <span className={styles.fileName}>{file ? file.name : tt('venue.noFile', 'No results file chosen')}</span>
        <span className={styles.fileButton}>{tt('venue.chooseFile', 'Choose the results file')}</span>
        <input type="file" accept=".json,application/json" className={styles.fileInput}
               onChange={(e) => { setFile(e.target.files?.[0] || null); setCheck(null); setDone(null); }} />
      </label>
      <div className={styles.actions}>
        <button type="button" className={check ? styles.secondary : styles.primary}
                onClick={() => send(true)} disabled={busy || !file}>
          {tt('venue.check', 'Check the results')}
        </button>
        {check && (
          <button type="button" className={styles.primary} onClick={() => send(false)} disabled={busy || willApply === 0}>
            {willApply === 1 ? tt('venue.applyOne', 'Apply 1 result')
              : tt('venue.applyN', 'Apply {n} results').replace('{n}', String(willApply))}
          </button>
        )}
      </div>

      {error && <p className={styles.error} role="alert">{error}</p>}

      {result && <>
        <p className={styles.muted}>
          {done ? tt('venue.applied', '{n} applied.').replace('{n}', String(done.counts?.APPLIED || 0))
            : tt('venue.nothingYet', 'Nothing has been changed yet.')}
        </p>
        <ol className={styles.rows}>
          {result.rows.map((row) => {
            const code = !done && row.code === 'APPLIED' ? 'WILL_APPLY' : row.code;
            const [key, fallback] = OUTCOME[code] || ['venue.out.other', row.code];
            return (
              <li key={row.match} className={row.code === 'APPLIED' || row.code === 'ALREADY_THERE' ? styles.rowGood : styles.row}>
                <span className={styles.rowNum}>
                  {tt('venue.roundMatch', 'Round {r}, match {m}').replace('{r}', String(row.round ?? '')).replace('{m}', String(row.match_number ?? ''))}
                </span>
                <span className={styles.rowWhat}>{tt(key, fallback)}</span>
              </li>
            );
          })}
        </ol>
      </>}
    </div>
  );
}
