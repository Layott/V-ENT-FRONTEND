// The small controls every part of the planner uses.

import { useState } from 'react';
import styles from '../stages-panel.module.css';

/** A number box that holds what is typed, so it can be emptied and typed again.
 *  Empty stands for `usual`, which shows again on leaving the box. */
export const NumberBox = ({ value, usual = 0, min = 0, max, disabled, onChange }) => {
  const [text, setText] = useState(null);
  return (
    <input className={styles.number} type="number" min={min} max={max} inputMode="numeric" disabled={disabled}
           value={text ?? String(value ?? usual)}
           onChange={e => {
             setText(e.target.value);
             onChange(e.target.value === '' ? usual : Number(e.target.value));
           }}
           onBlur={() => {
             if (text !== null && text !== '' && Number(text) < min) onChange(min);
             setText(null);
           }} />
  );
};

/** A set of filled chips, one pressed. Never a ring. */
export const Chips = ({ value, options, onChange, disabled, label }) => (
  <div className={styles.chips} role="group" aria-label={label}>
    {options.map(([v, text]) => (
      <button key={String(v)} type="button" disabled={disabled}
              className={`${styles.chip} ${value === v ? styles.chipOn : ''}`}
              aria-pressed={value === v} onClick={() => onChange(v)}>
        {text}
      </button>
    ))}
  </div>
);

/** A labelled set of chips. */
export const ChipField = ({ title, note, children, ...chips }) => (
  <div className={styles.field}>
    <span className={styles.fieldLabel}>{title}</span>
    <Chips label={title} {...chips} />
    {note && <span className={styles.note}>{note}</span>}
    {children}
  </div>
);
