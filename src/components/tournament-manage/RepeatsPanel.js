'use client';

// Repeats: whether this tournament runs again, and how often (inbox 665).
//
// The create wizard's Recurring choice and this panel are two doors onto the
// one blueprint model (vent_tournament/blueprints.py): nothing about the
// repeat is kept anywhere else. Pick a frequency to start repeating or change
// it, pause or resume it, choose whether editions are published as they are
// made, or turn it off (the editions already made stay). The organiser's
// alone: the blueprint doors answer anybody else with a 404, so this panel is
// only mounted for the owner.

import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { useAutoRefresh } from '@/lib/useLiveData';
import { formatWithZone, viewerZone } from '@/lib/datetime';
import { EVERY_CHOICES, everyWord, nextEditionLine, pausedWords } from '@/lib/blueprintSchedule';
import styles from '@/components/blueprints/blueprints.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;
// "none" (only when I press) is a blueprint kind of its own on the Blueprints
// tab; here Off is the absence of a blueprint, so it is not offered as a chip.
const FREQUENCIES = EVERY_CHOICES.filter((key) => key !== 'none' && key !== 'day');

export default function RepeatsPanel({ slug, token }) {
  const tt = useT();
  const [row, setRow] = useState(undefined); // undefined loading, null none, object
  const [failedToLoad, setFailedToLoad] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [note, setNote] = useState('');
  const [confirmOff, setConfirmOff] = useState(false);
  const [wizardFailed, setWizardFailed] = useState(false);
  const loaded = useRef(false); // true once a row (or none) has been read

  useEffect(() => {
    if (typeof window !== 'undefined') {
      setWizardFailed(new URLSearchParams(window.location.search).get('repeat') === 'failed');
    }
  }, []);

  const load = useCallback(async () => {
    if (!slug || !token) return;
    try {
      const res = await fetch(`${API}/tournament/blueprints/`, { headers: { Authorization: `Bearer ${token}` } });
      const body = await res.json().catch(() => ({}));
      if (!res.ok || body.status !== 'success') { if (!loaded.current) setFailedToLoad(true); return; }
      const mine = (body.data.blueprints || []).filter((b) => b.tournament?.slug === slug);
      // One that is running first, so a paused leftover never hides it.
      mine.sort((a, b) => Number(b.active) - Number(a.active));
      setRow(mine[0] || null);
      loaded.current = true;
      setFailedToLoad(false);
    } catch {
      if (loaded.current) return; // a failed quiet refresh keeps what is shown
      setFailedToLoad(true);
    }
  }, [slug, token]);

  useEffect(() => { load(); }, [load]);

  // Kept current, paused while a change is being sent or a turn-off is being confirmed.
  useAutoRefresh(() => load(), [load], { interval: 30000, enabled: !busy && !confirmOff });

  const send = async (url, method, payload, done) => {
    setBusy(true);
    setProblem('');
    setNote('');
    setWizardFailed(false);
    try {
      const res = await fetch(url, {
        method,
        headers: { Authorization: `Bearer ${token}`, ...(payload ? { 'Content-Type': 'application/json' } : {}) },
        ...(payload ? { body: JSON.stringify(payload) } : {}),
      });
      const answer = await res.json().catch(() => ({}));
      if (!res.ok || answer.status !== 'success') {
        setProblem(apiMessage(tt, answer, 'repeats.failed', 'That change was not saved.'));
        return;
      }
      done(answer.data);
    } catch {
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setBusy(false);
    }
  };

  const pick = (every) => {
    setConfirmOff(false);
    if (row && row.every === every) return;
    if (row) {
      send(`${API}/tournament/blueprints/${encodeURIComponent(row.token)}/`, 'PATCH', { every, ...(row.every === 'none' ? { after_tournament: true } : {}) }, (data) => {
        setRow(data.blueprint);
        setNote(tt('repeats.changed', 'Saved. This tournament now repeats on the new schedule.'));
      });
    } else {
      send(`${API}/tournament/blueprints/`, 'POST',
        { tournament: slug, every, after_tournament: true, timezone: viewerZone() || 'Africa/Lagos' },
        (data) => {
          setRow(data.blueprint);
          setNote(tt('repeats.started', 'Saved. This tournament repeats from now on.'));
        });
    }
  };

  const patch = (payload, said) => send(
    `${API}/tournament/blueprints/${encodeURIComponent(row.token)}/`, 'PATCH', payload,
    (data) => { setRow(data.blueprint); setNote(said); });

  const turnOff = () => send(
    `${API}/tournament/blueprints/${encodeURIComponent(row.token)}/`, 'DELETE', null,
    () => {
      setRow(null);
      setConfirmOff(false);
      setNote(tt('repeats.off', 'Turned off. The editions already made stay as they are.'));
    });

  const paused = row ? pausedWords(tt, row) : '';
  const finished = Boolean(row && row.ends_after && row.made >= row.ends_after);

  return (
    <section className={styles.card} aria-labelledby="repeats-title">
      <h2 id="repeats-title" className={styles.cardTitle}>{tt('repeats.title', 'Repeats')}</h2>
      <p className={styles.help}>
        {tt('repeats.help', 'Run this tournament again on a schedule. Each new edition copies how this one is set up when it is made. Turn it off any time; editions already made stay.')}
      </p>

      {wizardFailed && <p className={styles.problem} role="alert">
        {tt('repeats.wizardFailed', 'Your tournament is published, but its repeat was not saved. Choose how often it repeats below.')}
      </p>}

      {row === undefined && !failedToLoad && <p className={styles.muted}>{tt('repeats.loading', 'Loading...')}</p>}
      {failedToLoad && <p className={styles.problem} role="alert">
        {tt('repeats.loadFailed', 'Could not load the repeat for this tournament.')}{' '}
        <button type="button" className={styles.ghost} onClick={load}>{tt('repeats.retry', 'Try again')}</button>
      </p>}

      {row !== undefined && (
        <>
          <div className={styles.chips} role="group" aria-label={tt('repeats.title', 'Repeats')}>
            <button type="button" disabled={busy || row === null} aria-pressed={row === null}
                    className={`${styles.chip} ${row === null ? styles.chipOn : ''}`}
                    onClick={() => setConfirmOff(true)}>
              {tt('repeats.offChip', 'Off')}
            </button>
            {['day', ...FREQUENCIES].map((key) => (
              <button key={key} type="button" disabled={busy} aria-pressed={row?.every === key}
                      className={`${styles.chip} ${row?.every === key ? styles.chipOn : ''}`}
                      onClick={() => pick(key)}>
                {everyWord(tt, key)}
              </button>
            ))}
          </div>

          {confirmOff && row && (
            <div className={styles.actions}>
              <p className={styles.line}>{tt('repeats.confirmOff', 'Turn off repeating? The editions already made stay.')}</p>
              <button type="button" className={styles.danger} disabled={busy} onClick={turnOff}>
                {tt('repeats.turnOff', 'Turn off')}
              </button>
              <button type="button" className={styles.ghost} disabled={busy} onClick={() => setConfirmOff(false)}>
                {tt('repeats.keep', 'Keep repeating')}
              </button>
            </div>
          )}

          {row === null && <p className={styles.muted}>{tt('repeats.notRepeating', 'This tournament does not repeat.')}</p>}

          {row && (
            <>
              {row.active && !finished && <p className={styles.line}>{nextEditionLine(tt, row, formatWithZone)}</p>}
              {finished && <p className={styles.line}>{tt('repeats.finished', 'It has made every edition it was set to make.')}</p>}
              {paused && <p className={styles.paused}>{paused}</p>}
              <div className={styles.chips} role="group" aria-label={tt('blueprint.form.publish', 'When an edition is made')}>
                <button type="button" disabled={busy} aria-pressed={!row.publish}
                        className={`${styles.chip} ${!row.publish ? styles.chipOn : ''}`}
                        onClick={() => row.publish && patch({ publish: false }, tt('repeats.draftsSaved', 'Saved. New editions wait as drafts for you to publish.'))}>
                  {tt('blueprint.form.asDraft', 'Keep it a draft for me to check')}
                </button>
                <button type="button" disabled={busy} aria-pressed={row.publish}
                        className={`${styles.chip} ${row.publish ? styles.chipOn : ''}`}
                        onClick={() => !row.publish && patch({ publish: true }, tt('repeats.publishSaved', 'Saved. New editions are published as they are made.'))}>
                  {tt('blueprint.form.publishIt', 'Publish it so people can enter')}
                </button>
              </div>
              {!finished && (
                <div className={styles.actions}>
                  <button type="button" className={styles.ghost} disabled={busy}
                          onClick={() => patch({ active: !row.active },
                            row.active ? tt('repeats.pausedSaved', 'Paused. No new editions until you resume.')
                              : tt('repeats.resumedSaved', 'Resumed.'))}>
                    {row.active ? tt('blueprint.pause', 'Pause') : tt('blueprint.resume', 'Resume')}
                  </button>
                </div>
              )}
            </>
          )}
        </>
      )}

      {note && <p className={styles.note} role="status">{note}</p>}
      {problem && <p className={styles.problem} role="alert">{problem}</p>}
    </section>
  );
}
