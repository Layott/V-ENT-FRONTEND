'use client';

// Pieces of a game's form that more than one game uses.
import { useT } from '@/i18n/LanguageProvider';
import styles from './host.module.css';

/** A number inside the catalogue's limits; left empty, the server uses its own. */
export function NumberBox({ name, words, limits, config, setConfig }) {
  const tt = useT();
  const { min, max, default: usual } = limits[name] || {};
  return (
    <label className={styles.field}>
      <span className={styles.strong}>{words}</span>
      <span className={styles.muted}>{tt('crowd.form.range', '{low} to {high}').replace('{low}', min).replace('{high}', max)}</span>
      <input className={styles.input} type="number" min={min} max={max} placeholder={String(usual ?? '')}
        value={config[name] ?? ''} onChange={(e) => setConfig({ ...config, [name]: e.target.value })} />
    </label>
  );
}

/** The answers of one question. With `onRight`, each has a button that marks it
 *  as the right one. */
export function Answers({ options, right, onChange, onRight, limit, most, least = 2 }) {
  const tt = useT();
  return (
    <>
      {options.map((o, i) => {
        const name = tt('crowd.form.answer', 'Answer {n}').replace('{n}', i + 1);
        return (
          <div key={i} className={styles.answerRow}>
            <input className={styles.input} value={o} maxLength={limit} aria-label={name} placeholder={name}
              onChange={(e) => onChange(options.map((x, j) => (j === i ? e.target.value : x)))} />
            {onRight && (
              <button type="button" className={styles.chip} aria-pressed={right === i} onClick={() => onRight(i)}>
                {tt('crowd.form.right', 'Right')}
              </button>
            )}
          </div>
        );
      })}
      <div className={styles.row}>
        {options.length < most && (
          <button type="button" className={styles.quiet} onClick={() => onChange([...options, ''])}>
            {tt('crowd.form.addAnswer', 'Add an answer')}
          </button>
        )}
        {!onRight && options.length > least && (
          <button type="button" className={styles.quiet} onClick={() => onChange(options.slice(0, -1))}>
            {tt('crowd.form.lessAnswers', 'Remove the last answer')}
          </button>
        )}
      </div>
    </>
  );
}

/** Empty answer boxes are left out, and the right one keeps pointing at itself. */
export const tidy = (q) => {
  const kept = q.options.map((o, i) => [o.trim(), i]).filter(([o]) => o);
  return { ...q, options: kept.map(([o]) => o), answer: kept.findIndex(([, i]) => i === q.answer) };
};

/** A list of questions, each in its own box, with the buttons to add and remove. */
export function Rows({ rows, onChange, blank, most, ready, title, children }) {
  const tt = useT();
  const set = (at, change) => onChange(rows.map((row, i) => (i === at ? { ...row, ...change } : row)));
  // Only while nothing is typed: a ready set never replaces somebody's own.
  const empty = JSON.stringify(rows) === JSON.stringify([blank()]);
  const name = title || ((n) => tt('crowd.form.question', 'Question {n}').replace('{n}', n));
  return (
    <>
      {ready && empty && (
        <button type="button" className={styles.btn} onClick={() => onChange(ready())}>
          {tt('crowd.form.ready', 'Load a ready set, then change what you like')}
        </button>
      )}
      {rows.map((row, at) => (
        <fieldset key={at} className={styles.question}>
          <legend className={styles.strong}>{name(at + 1)}</legend>
          {children(row, (change) => set(at, change), at)}
          {rows.length > 1 && (
            <div className={styles.row}>
              <button type="button" className={styles.quiet} onClick={() => onChange(rows.filter((_, i) => i !== at))}>
                {title ? tt('crowd.form.removeRound', 'Remove this round') : tt('crowd.form.removeQuestion', 'Remove this question')}
              </button>
            </div>
          )}
        </fieldset>
      ))}
      {rows.length < most && (
        <button type="button" className={styles.btn} onClick={() => onChange([...rows, blank()])}>
          {title ? tt('crowd.form.addRound', 'Add a round') : tt('crowd.form.addQuestion', 'Add a question')}
        </button>
      )}
    </>
  );
}
