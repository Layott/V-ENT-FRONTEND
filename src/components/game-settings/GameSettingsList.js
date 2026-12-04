'use client';

// The organiser's game settings (build list B5, inbox 608-4): half length,
// team rating, difficulty, whatever the game has. Each one has a name, a
// value, and whether players see it. Used by the creation wizard and by the
// console; the list itself is the server's (game_settings.py), this only edits
// a copy and hands it back through onChange.
//
// Filled surfaces, filled toggles, no strokes, nothing moves.

import { useT } from '@/i18n/LanguageProvider';
import styles from './game-settings.module.css';

const BLANK = { label: '', value: '', shown: true };

export default function GameSettingsList({ value, onChange, disabled = false, idPrefix = 'gs' }) {
  const tt = useT();
  const rows = Array.isArray(value) ? value : [];
  const put = (i, patch) => onChange(rows.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  const drop = (i) => onChange(rows.filter((_, n) => n !== i));

  return (
    <div className={styles.list}>
      {rows.length === 0 && (
        <p className={styles.empty}>
          {tt('gameSettings.none', 'No game settings yet. Add the ones players need to set up the match: half length, team rating, difficulty.')}
        </p>
      )}
      {rows.map((row, i) => (
        <div key={i} className={styles.row}>
          <label className={styles.field} htmlFor={`${idPrefix}-label-${i}`}>
            <span className={styles.fieldLabel}>{tt('gameSettings.name', 'Setting')}</span>
            <input id={`${idPrefix}-label-${i}`} className={styles.input} value={row.label} maxLength={40}
                   disabled={disabled} placeholder={tt('gameSettings.namePlaceholder', 'Half length')}
                   onChange={e => put(i, { label: e.target.value })} />
          </label>
          <label className={styles.field} htmlFor={`${idPrefix}-value-${i}`}>
            <span className={styles.fieldLabel}>{tt('gameSettings.value', 'Value')}</span>
            <input id={`${idPrefix}-value-${i}`} className={styles.input} value={row.value} maxLength={80}
                   disabled={disabled} placeholder={tt('gameSettings.valuePlaceholder', '6 minutes')}
                   onChange={e => put(i, { value: e.target.value })} />
          </label>
          <div className={styles.rowEnd}>
            <button type="button" className={`${styles.chip} ${row.shown ? styles.chipOn : ''}`}
                    aria-pressed={row.shown} disabled={disabled}
                    onClick={() => put(i, { shown: !row.shown })}>
              {row.shown ? tt('gameSettings.shown', 'Players see it') : tt('gameSettings.hidden', 'Staff only')}
            </button>
            <button type="button" className={styles.remove} disabled={disabled} onClick={() => drop(i)}
                    aria-label={tt('gameSettings.removeNamed', 'Remove {name}').replace('{name}', row.label || tt('gameSettings.thisOne', 'this setting'))}>
              {tt('gameSettings.remove', 'Remove')}
            </button>
          </div>
        </div>
      ))}
      {rows.length < 30 && (
        <button type="button" className={styles.add} disabled={disabled} onClick={() => onChange([...rows, BLANK])}>
          {tt('gameSettings.add', 'Add a setting')}
        </button>
      )}
    </div>
  );
}
