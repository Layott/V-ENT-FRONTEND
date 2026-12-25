'use client';

// The half-time score in the match room (inbox 653). The two sides send it and
// confirm it like the full-time score; whoever records results enters or
// corrects it beside the result. It never ends the match.

import { useState } from 'react';
import { halfTimeGames } from '@/lib/halfTime';
import styles from './match-room.module.css';

const whole = value => /^\d+$/.test(String(value).trim());

/** The staff boxes, one pair for each game or leg, kept with the room so that
 *  "Record this result" can send them too. Untouched, they follow the match. */
export function useHalfBoxes(match) {
  const [typed, setTyped] = useState(null);
  const stored = Array.from({ length: halfTimeGames(match) }, (_, i) => {
    const row = (match?.half_time || []).find(r => r.game === i + 1);
    return row ? [String(row.p1), String(row.p2)] : ['', ''];
  });
  const rows = typed || stored;
  const ready = rows.every(([a, b]) => (a === '' && b === '') || (whole(a) && whole(b)));
  return {
    rows,
    ready,
    changed: Boolean(typed) && JSON.stringify(typed) !== JSON.stringify(stored),
    set: (game, side, value) => {
      const next = rows.map(pair => [...pair]);
      next[game][side] = value;
      setTyped(next);
    },
    reset: () => setTyped(null),
    list: () => rows.flatMap(([a, b], i) => (whole(a) && whole(b)
      ? [{ game: i + 1, p1: Number(a), p2: Number(b) }] : [])),
  };
}

export default function HalfTime({
  tt, match, one, two, slot, staff, playersReport, open, pending, twoLegs,
  boxes, busy, onSave, onSend, onConfirm, onReject, onRule, said,
}) {
  const [mine, setMine] = useState(['', '']);
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const count = halfTimeGames(match);
  const agreed = match.half_time || [];
  const reports = (match.score_submissions || []).filter(s => s.period === 'half' && !s.confirmed);
  const report = reports[0] || null;
  const disputes = (match.disputes || []).filter(
    d => d.period === 'half' && ['open', 'under_review'].includes(d.status));
  const bothKnown = Boolean(match.participant_1 && match.participant_2);
  const nextGame = Array.from({ length: count }, (_, i) => i + 1)
    .find(n => !agreed.some(r => r.game === n)) || null;

  // One already on the match, or in dispute, stays workable with the option
  // switched off since.
  const kept = agreed.length > 0 || disputes.length > 0;
  if (!bothKnown || (!match.half_time_on && !kept)) return null;

  const gameName = n => (count === 1 ? ''
    : (twoLegs ? tt('match.legN', 'Leg {n}') : tt('match.htGameN', 'Game {n}')).replace('{n}', n));
  const line = (game, a, b) => [gameName(game), `${one} ${a} - ${b} ${two}`].filter(Boolean).join(': ');

  const box = (label, value, onChange) => (
    <label className={styles.field}>
      <span className={styles.label}>{label}</span>
      <input className={`${styles.input} ${styles.number}`} type="text" inputMode="numeric" maxLength={3}
             value={value} onChange={onChange} disabled={busy}
             aria-invalid={value !== '' && !whole(value)} />
    </label>
  );

  const canSend = Boolean(match.half_time_on && slot && !staff && playersReport && open
    && !report && disputes.length === 0 && nextGame);
  const mineWaiting = Boolean(report && report.side === slot);
  const theyWait = Boolean(report && slot && !mineWaiting && (open || pending)
    && disputes.length === 0 && match.half_time_on);

  return (
    <section className={styles.block}>
      <p className={styles.blockTitle}>{tt('match.htTitle', 'Half time')}</p>
      {agreed.map(row => (
        <p key={row.game} className={styles.muted}>{line(row.game, row.p1, row.p2)}</p>
      ))}
      {report && (
        <p className={styles.muted} role="status">
          {tt('match.htReported', 'Sent: {line}').replace('{line}',
            () => line(report.game, report.score_p1, report.score_p2))}
        </p>
      )}
      {mineWaiting && disputes.length === 0 && (
        <p className={styles.muted}>{tt('match.htWaiting', 'Waiting for the other side to confirm it.')}</p>
      )}
      {disputes.map(d => (
        <div key={d.dispute_id} className={styles.quote}>
          <p>{tt('match.htDisputed', 'The half-time score is disputed. The organiser decides it, and the match goes on.')}</p>
          {d.description && <p className={styles.muted}>{d.description}</p>}
          {staff && match.can_rule_disputes && (
            <div className={styles.row}>
              <button type="button" className={styles.primary} disabled={busy} onClick={() => onRule(d, 'dismissed')}>
                {tt('match.htKeep', 'Keep the reported half time')}
              </button>
              <button type="button" className={styles.quiet} disabled={busy} onClick={() => onRule(d, 'upheld')}>
                {tt('match.htClear', 'Throw it out')}
              </button>
            </div>
          )}
        </div>
      ))}

      {theyWait && !rejecting && (
        <div className={styles.row}>
          <button type="button" className={styles.primary} disabled={busy} onClick={() => onConfirm(report.game)}>
            {tt('match.htConfirm', 'Confirm half time')}
          </button>
          <button type="button" className={styles.quiet} disabled={busy} onClick={() => setRejecting(true)}>
            {tt('match.htWrong', 'That is wrong')}
          </button>
        </div>
      )}
      {theyWait && rejecting && (
        <>
          <label className={styles.field}>
            <span className={styles.label}>{tt('match.htReason', 'What the score was at half time')}</span>
            <textarea className={styles.textarea} rows={2} maxLength={500} value={reason}
                      onChange={e => setReason(e.target.value)} disabled={busy} />
          </label>
          <div className={styles.row}>
            <button type="button" className={styles.primary} disabled={busy || !reason.trim()}
                    onClick={async () => {
                      if (await onReject(report.game, reason.trim())) { setRejecting(false); setReason(''); }
                    }}>
              {tt('match.htSendReason', 'Send to the organiser')}
            </button>
            <button type="button" className={styles.quiet} disabled={busy} onClick={() => setRejecting(false)}>
              {tt('ui.cancel.0f8e', 'Cancel')}
            </button>
          </div>
        </>
      )}

      {canSend && (
        <>
          {count > 1 && <p className={styles.muted}>{gameName(nextGame)}</p>}
          <div className={styles.scoreInputs}>
            {box(one, mine[0], e => setMine([e.target.value, mine[1]]))}
            {box(two, mine[1], e => setMine([mine[0], e.target.value]))}
          </div>
          <div className={styles.row}>
            <button type="button" className={styles.quiet} disabled={busy || !mine.every(whole)}
                    onClick={async () => {
                      if (await onSend(nextGame, Number(mine[0]), Number(mine[1]))) setMine(['', '']);
                    }}>
              {tt('match.htSend', 'Send half-time score')}
            </button>
          </div>
        </>
      )}

      {staff && (match.half_time_on || agreed.length > 0) && !['bye', 'cancelled'].includes(match.status) && !match.forfeit_reason && (
        <>
          {boxes.rows.map(([a, b], i) => (
            <div key={i}>
              {count > 1 && <p className={styles.muted}>{gameName(i + 1)}</p>}
              <div className={styles.scoreInputs}>
                {box(one, a, e => boxes.set(i, 0, e.target.value))}
                {box(two, b, e => boxes.set(i, 1, e.target.value))}
              </div>
            </div>
          ))}
          <div className={styles.row}>
            <button type="button" className={styles.quiet} disabled={busy || !boxes.ready || !boxes.changed}
                    onClick={onSave}>
              {tt('match.htSave', 'Save half time')}
            </button>
          </div>
        </>
      )}
      {said}
    </section>
  );
}
