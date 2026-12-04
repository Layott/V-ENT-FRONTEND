'use client';

// Who helps run it, named in the creation wizard (build list B5, inbox 608-4:
// "the staff and moderators should be added in the creation"). A username or
// an email address each; somebody not on V-ENT yet gets an emailed invitation.
// A tournament helper holds parts of the tournament (the console's own five);
// an event helper is a manager or door staff. The server checks every name
// before it writes anything (staff_add.py, manager_add.py) and names the one
// it refused, which is shown on that row.

import { useT } from '@/i18n/LanguageProvider';
import { PERMISSION_KEYS } from '@/lib/tournamentAccess';
import { permissionWords } from '@/components/tournament-manage/StaffPanel';
import styles from './game-settings.module.css';

export const EVENT_ROLES = ['manager', 'door'];

export default function HelperList({ kind = 'tournament', value, onChange, refused = null, disabled = false,
  existing = [] }) {
  const tt = useT();
  const rows = Array.isArray(value) ? value : [];
  const words = permissionWords(tt);
  const blank = kind === 'event' ? { who: '', role: 'manager' } : { who: '', permissions: ['report'] };
  const put = (i, patch) => onChange(rows.map((r, n) => (n === i ? { ...r, ...patch } : r)));
  const drop = (i) => onChange(rows.filter((_, n) => n !== i));
  const toggle = (i, key) => {
    const held = rows[i].permissions || [];
    const next = held.includes(key) ? held.filter(k => k !== key) : [...held, key];
    if (next.length) put(i, { permissions: next });
  };
  const roleWord = (role) => (role === 'door'
    ? tt('manage.roleDoor', 'Door staff')
    : tt('manage.roleManager', 'Manager'));
  const isRefused = (row) => refused && refused.who
    && row.who.trim().replace(/^@/, '').toLowerCase() === String(refused.who).replace(/^@/, '').toLowerCase();

  return (
    <div className={styles.list}>
      {/* Already helping (a draft saved before): read only here. */}
      {existing.length > 0 && (
        <div className={styles.row}>
          <div className={styles.field}>
            <span className={styles.fieldLabel}>{tt('helpers.already', 'Already helping')}</span>
            {existing.map(h => (
              <span key={h.who} className={styles.existing}>
                {h.invited ? h.who : `@${h.who}`}
                {kind === 'event'
                  ? ` · ${roleWord(h.role)}`
                  : ` · ${(h.permissions || []).map(k => words[k]?.label || k).join(', ')}`}
                {h.invited ? ` · ${tt('helpers.invited', 'invitation sent')}` : ''}
              </span>
            ))}
            <span className={styles.empty}>
              {kind === 'event'
                ? tt('helpers.changeInEventConsole', 'Change or remove them from the event console.')
                : tt('helpers.changeInConsole', 'Change or remove them from the console, on the Actions tab.')}
            </span>
          </div>
        </div>
      )}
      {rows.length === 0 && existing.length === 0 && (
        <p className={styles.empty}>
          {kind === 'event'
            ? tt('helpers.noneEvent', 'Nobody else yet. You can add managers and door staff now or later from the event console.')
            : tt('helpers.none', 'Nobody else yet. You can add moderators and helpers now or later from the console.')}
        </p>
      )}
      {rows.map((row, i) => (
        <div key={i} className={styles.row}>
          <label className={styles.field} htmlFor={`helper-${kind}-${i}`}>
            <span className={styles.fieldLabel}>{tt('helpers.who', 'Username or email')}</span>
            <input id={`helper-${kind}-${i}`} className={styles.input} value={row.who} maxLength={254}
                   disabled={disabled} autoComplete="off"
                   placeholder={tt('helpers.whoPlaceholder', 'ada_plays or ada@example.com')}
                   aria-invalid={isRefused(row) || undefined}
                   onChange={e => put(i, { who: e.target.value })} />
          </label>
          <div className={styles.rowEnd}>
            <button type="button" className={styles.remove} disabled={disabled} onClick={() => drop(i)}
                    aria-label={tt('helpers.removeNamed', 'Remove {name}').replace('{name}', row.who || tt('helpers.thisOne', 'this helper'))}>
              {tt('gameSettings.remove', 'Remove')}
            </button>
          </div>
          <div className={styles.chips} role="group"
               aria-label={kind === 'event' ? tt('helpers.roleLabel', 'Their role') : tt('helpers.partsLabel', 'What they run')}>
            {kind === 'event'
              ? EVENT_ROLES.map(role => (
                <button key={role} type="button" disabled={disabled} aria-pressed={row.role === role}
                        className={`${styles.chip} ${row.role === role ? styles.chipOn : ''}`}
                        onClick={() => put(i, { role })}>
                  {roleWord(role)}
                </button>
              ))
              : PERMISSION_KEYS.map(key => {
                const on = (row.permissions || []).includes(key);
                return (
                  <button key={key} type="button" disabled={disabled} aria-pressed={on} title={words[key].hint}
                          className={`${styles.chip} ${on ? styles.chipOn : ''}`}
                          onClick={() => toggle(i, key)}>
                    {words[key].label}
                  </button>
                );
              })}
          </div>
          {isRefused(row) && <p className={styles.problem} role="alert">{refused.message}</p>}
        </div>
      ))}
      {rows.length < 30 && (
        <button type="button" className={styles.add} disabled={disabled} onClick={() => onChange([...rows, blank])}>
          {kind === 'event' ? tt('helpers.addEvent', 'Add a manager or door staff') : tt('helpers.add', 'Add a helper')}
        </button>
      )}
    </div>
  );
}
