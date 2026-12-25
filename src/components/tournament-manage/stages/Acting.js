'use client';

// A stage tool waiting for its second press: change the format, undo the draw,
// open it again. The server says what would be undone before anything is.

import { useEffect, useState } from 'react';
import { formatLabel } from '@/lib/formatLabel';
import { matchTitles } from '@/lib/matchTitles';
import { titleOf } from '@/lib/formatDecision';
import { plural } from '@/lib/plural';
import { PREVIEW_SHOWN, matchLine, undoSentence } from '@/lib/undoPreview';
import { useT } from '@/i18n/LanguageProvider';
import { ChipField } from './parts';
import { GROUPABLE, UNDECIDED } from './model';
import { formatChoices, groupChoices, isPlainLine } from './options';
import { droppedWords, groupsWords } from './words';
import { authHeader } from '@/lib/authHeader';
import styles from '../stages-panel.module.css';

const SEEDING = [['ranked', 'seed.ranked', 'By results'], ['registration', 'seed.registration', 'Who signed up first'],
  ['random', 'seed.random', 'Draw at random']];

export default function Acting({ tournamentRef, token, acting, rows, lines, catalogue, field, played, preview, busy, problem,
  nameOfEntrant, onChange, onGo, onCancel }) {
  const tt = useT();
  const { row, kind, index } = acting;
  // The bracket, for the preview to name its matches as the list does.
  const [rounds, setRounds] = useState([]);
  useEffect(() => {
    let alive = true;
    if (!preview || !tournamentRef) return undefined;
    fetch(`${process.env.NEXT_PUBLIC_API_URL}/tournament/get-tournament-brackets/${tournamentRef}/?stage=${row.id}`, { headers: authHeader(token) })
      .then(res => res.json())
      .then(body => { if (alive) setRounds(body?.data?.rounds || []); })
      .catch(() => {});
    return () => { alive = false; };
  }, [preview, tournamentRef, token, row.id]);
  const name = titleOf(tt, row);
  const count = Number(played || 0);
  const out = lines.filter(l => l.source === row.id);
  // The server moves one plain link with the number; anything else is the
  // links' own to say (K62).
  const plainOut = out.length === 1 && isPlainLine(out[0], index, rows.findIndex(r => r.id === out[0].target));
  const sources = lines.filter(l => l.target === row.id).map(l => rows.find(r => r.id === l.source)).filter(Boolean);
  // A custom bracket needs writing first, which only the plan can do (K27).
  const formats = formatChoices(catalogue, row, sources)
    .filter(f => f.key !== UNDECIDED && (f.key !== 'custom_bracket' || f.key === row.format));

  return (
    <div className={styles.confirm}>
      <p className={styles.confirmTitle}>
        {(kind === 'format' ? tt('stages.formatTitle', 'Change the format of {stage}')
          : kind === 'undo' ? tt('stages.undoTitle', 'Undo the draw of {stage}')
            : tt('stages.reopenTitle', 'Open {stage} again')).replace('{stage}', () => name)}
      </p>

      {kind === 'format' && (
        <div className={styles.fields}>
          <label className={styles.field}>
            <span className={styles.fieldLabel}>{tt('stages.format', 'Played as')}</span>
            <select className={styles.select} value={acting.format} disabled={busy}
                    onChange={e => onChange({ format: e.target.value,
                      groups: GROUPABLE.has(e.target.value) ? acting.groups : 0 })}>
              {formats.map(f => <option key={f.key} value={f.key}>{formatLabel(tt, f.key, f.label)}</option>)}
            </select>
          </label>
          {GROUPABLE.has(acting.format) && (
            <label className={styles.field}>
              <span className={styles.fieldLabel}>{tt('stages.groups', 'Groups')}</span>
              <select className={styles.select} value={Number(acting.groups) || 0} disabled={busy}
                      onChange={e => onChange({ groups: Number(e.target.value) })}>
                {groupChoices({ format: acting.format, groups: acting.groups }, field).map(g => (
                  <option key={g} value={g}>{g ? groupsWords(tt, g, field) : tt('stages.oneGroup', 'One group')}</option>
                ))}
              </select>
            </label>
          )}
          {plainOut && (
            <label className={styles.field}>
              <span className={styles.fieldLabel}>
                {acting.format === 'gsl' ? tt('stages.advancesGsl', 'Through, per group (fixed at two)')
                  : Number(acting.groups) > 1 ? tt('stages.advancesEach', 'Through, per group')
                    : tt('stages.advances', 'How many go through')}
              </span>
              <input className={styles.number} type="number" min="0" inputMode="numeric"
                     value={acting.format === 'gsl' ? 2 : acting.advances}
                     disabled={busy || acting.format === 'gsl'}
                     onChange={e => onChange({ advances: e.target.value })} />
            </label>
          )}
          {row.seeding_applies !== false && (
            <ChipField title={tt('seed.title', 'How to seed the field')} disabled={busy} value={acting.seeding}
                       options={SEEDING.map(([v, key, text]) => [v, tt(key, text)])}
                       onChange={v => onChange({ seeding: v })} />
          )}
        </div>
      )}

      {kind !== 'reopen' && preview && (
        <>
          <p className={styles.note}>{undoSentence(tt, preview)}</p>
          {(preview.matches_undone || []).length > 0 && (
            <ul className={styles.previewList}>
              {preview.matches_undone.slice(0, PREVIEW_SHOWN).map((m, i) => (
                <li key={i} className={styles.previewRow}>{matchLine(tt, m, row.format, nameOfEntrant, matchTitles(tt, rounds, row.format))}</li>
              ))}
            </ul>
          )}
          {(preview.matches_undone || []).length > PREVIEW_SHOWN && (
            <p className={styles.note}>
              {tt('undo.more', 'and {n} more').replace('{n}', preview.matches_undone.length - PREVIEW_SHOWN)}
            </p>
          )}
        </>
      )}
      {kind === 'format' && preview && droppedWords(tt, preview.dropped) && (
        <p className={styles.note}>{droppedWords(tt, preview.dropped)}</p>
      )}
      {(kind === 'reopen' || !preview) && (
        <p className={styles.note}>
          {kind === 'reopen'
            ? tt('stages.reopenHint', 'Its results stay. It goes back to being played, and who went through is decided again when you close it.')
            : count > 0
              ? plural(tt, count,
                'stages.discardOne', 'Its matches are removed, and the {n} result already in them is thrown away. That cannot be undone.',
                'stages.discardMany', 'Its matches are removed, and the {n} results already in them are thrown away. That cannot be undone.')
                .replace('{n}', count)
              : tt('stages.noResultsYet', 'Its matches are removed. Nothing has been played in them yet, so no result is lost.')}
        </p>
      )}

      {problem && <p className={styles.problem} role="alert">{problem}</p>}
      <div className={styles.barActions}>
        <button type="button" className={count > 0 && kind !== 'reopen' ? styles.danger : styles.save}
                disabled={busy} onClick={onGo}>
          {kind === 'format' ? tt('stages.formatGo', 'Change it and draw again')
            : kind === 'undo'
              ? (count > 0 ? tt('stages.undoGoDiscard', 'Undo the draw and discard the results') : tt('stages.undoGo', 'Undo the draw'))
              : tt('stages.reopenGo', 'Open it again')}
        </button>
        <button type="button" className={styles.quiet} disabled={busy} onClick={onCancel}>
          {tt('ui.cancel.0f8e', 'Cancel')}
        </button>
      </div>
    </div>
  );
}
