'use client';

import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { KINDS, kindLabel, consolesLabel } from './labels';
import styles from '../manage-organization.module.css';
import own from './house.module.css';

export default function StationForm({ station, busy, onSave, onCancel }) {
  const tt = useT();
  const [form, setForm] = useState({
    name: station?.name || '',
    kind: station?.kind || 'console',
    consoles: station?.consoles || 1,
    players: String(station?.players || 2),
    working: station ? !!station.working : true,
  });
  const [problem, setProblem] = useState('');
  const set = (change) => setForm(f => ({ ...f, ...change }));
  const players = Number(form.players);
  const playersOk = /^\d+$/.test(form.players.trim()) && players >= 1 && players <= 64;

  const submit = async (e) => {
    e.preventDefault();
    setProblem('');
    if (!playersOk) {
      setProblem(tt('orgHouse.playersRange', 'Players is a whole number from 1 to 64.'));
      return;
    }
    setProblem(await onSave({ ...form, name: form.name.trim(), players }));
  };

  const chip = (on, label, change) => <button key={label} type="button" aria-pressed={on}
      className={on ? `${own.choice} ${own.choiceOn}` : own.choice} onClick={() => set(change)}>{label}</button>;

  return <form className={own.form} onSubmit={submit} noValidate>
      <div className={styles.formGrid}>
        <label className={styles.formField}>
          <span className={styles.formLabel}>{tt('stations.name', 'Name')}</span>
          <input className={`${styles.formInput} ${own.tap}`} value={form.name} maxLength={40}
                 placeholder={tt('stations.namePlaceholder', 'Station 1')} onChange={(e) => set({ name: e.target.value })} />
        </label>
        <label className={styles.formField}>
          <span className={styles.formLabel}>{tt('orgHouse.players', 'Players')}</span>
          <input className={`${styles.formInput} ${own.tap}`} value={form.players} inputMode="numeric" maxLength={2}
                 onChange={(e) => set({ players: e.target.value })} />
        </label>
      </div>
      <div className={styles.formField}>
        <span className={styles.formLabel}>{tt('orgHouse.kind', 'Kind')}</span>
        <div className={own.actions}>{KINDS.map(k => chip(form.kind === k, kindLabel(tt, k), { kind: k }))}</div>
      </div>
      <div className={styles.formField}>
        <span className={styles.formLabel}>{tt('stations.consoles', 'Consoles')}</span>
        <div className={own.actions}>{[1, 2].map(n => chip(form.consoles === n, consolesLabel(tt, n), { consoles: n }))}</div>
      </div>
      <div className={styles.formField}>
        <span className={styles.formLabel}>{tt('orgHouse.state', 'State')}</span>
        <div className={own.actions}>
          {chip(form.working, tt('orgHouse.working', 'Working'), { working: true })}
          {chip(!form.working, tt('stations.outOfOrder', 'Out of order'), { working: false })}
        </div>
      </div>
      {problem && <p className={own.error} role="alert">{problem}</p>}
      <div className={own.actions}>
        <button type="submit" className={`${styles.primaryBtn} ${own.tap}`} disabled={busy || !form.name.trim()}>
          {busy ? tt('venueShows.saving', 'Saving...') : tt('stations.save', 'Save station')}
        </button>
        <button type="button" className={own.choice} disabled={busy} onClick={onCancel}>{tt('ui.cancel', 'Cancel')}</button>
      </div>
    </form>;
}
