'use client';

// The box a closed tournament asks for its code in, before anything else (742).

import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import styles from './tournament-register.module.css';

export default function InviteAsk({ invite, onCancel }) {
  const tt = useT();
  const [typed, setTyped] = useState('');
  const off = !typed.trim() || invite.checking;
  return (
    <form onSubmit={(e) => { e.preventDefault(); invite.check(typed); }}>
      <div className={styles.modalBody}>
        <label className={styles.inviteField}>
          <span className={styles.subtitle}>
            {tt('invite.ask', 'This tournament is invitation only. Enter the code the organiser sent you.')}
          </span>
          <input className={styles.inviteInput} value={typed} autoComplete="off" autoCapitalize="characters"
                 maxLength={64} onChange={(e) => setTyped(e.target.value)} />
        </label>
        {invite.problem && <p className={styles.inviteProblem} role="alert">{invite.problem}</p>}
      </div>
      <div className={styles.modalFooter}>
        <button type="button" className={styles.cancelButton} onClick={onCancel}>
          {tt('ui.cancel.77df', 'Cancel')}
        </button>
        <button type="submit" className={`${styles.nextButton} ${off ? styles.disabled : ''}`} disabled={off}>
          {invite.checking ? tt('invite.checking', 'Checking...') : tt('invite.use', 'Use this code')}
        </button>
      </div>
    </form>
  );
}
