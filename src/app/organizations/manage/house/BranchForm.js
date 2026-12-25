'use client';

import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import styles from '../manage-organization.module.css';
import own from './house.module.css';

export default function BranchForm({ branch, busy, onSave, onCancel }) {
  const tt = useT();
  const [name, setName] = useState(branch?.name || '');
  const [location, setLocation] = useState(branch?.location || '');
  const [problem, setProblem] = useState('');

  const submit = async (e) => {
    e.preventDefault();
    setProblem('');
    setProblem(await onSave({ name: name.trim(), location: location.trim() }));
  };

  return <form className={own.form} onSubmit={submit}>
      <div className={styles.formGrid}>
        <label className={styles.formField}>
          <span className={styles.formLabel}>{tt('orgHouse.branchName', 'Branch name')}</span>
          <input className={`${styles.formInput} ${own.tap}`} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
        </label>
        <label className={styles.formField}>
          <span className={styles.formLabel}>{tt('orgHouse.location', 'Where it is (optional)')}</span>
          <input className={`${styles.formInput} ${own.tap}`} value={location} maxLength={120} onChange={(e) => setLocation(e.target.value)} />
        </label>
      </div>
      {problem && <p className={own.error} role="alert">{problem}</p>}
      <div className={own.actions}>
        <button type="submit" className={`${styles.primaryBtn} ${own.tap}`} disabled={busy || !name.trim()}>
          {busy ? tt('venueShows.saving', 'Saving...') : tt('orgHouse.saveBranch', 'Save branch')}
        </button>
        <button type="button" className={own.choice} disabled={busy} onClick={onCancel}>{tt('ui.cancel', 'Cancel')}</button>
      </div>
    </form>;
}
