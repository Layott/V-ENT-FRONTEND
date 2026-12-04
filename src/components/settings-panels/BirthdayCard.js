'use client';

/**
 * Date of birth (inbox 351), changed whenever the person likes (inbox 634).
 *
 * Nothing on the site could set it, and going together at events (inbox 305)
 * reads it. It was set once, with support correcting a mistake; the CEO, 4
 * December 2026: "dont need to tell them what it is used for and also allow
 * them swap it whenever". So the card names the field and nothing more, shows
 * the saved date, and Change opens the same field with it filled in.
 */
import { useCallback, useEffect, useState } from 'react';
import DateField from '@/components/date-field/DateField';
import shared from './settingsShared.module.css';
import styles from './BirthdayCard.module.css';
import { useT } from '@/i18n/LanguageProvider';
import { useViewer } from '@/lib/gating';
import { apiMessage } from '@/lib/apiMessage';
import { formatDate } from '@/lib/datetime';
import { authHeader, jsonHeaders } from '@/lib/authHeader';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function BirthdayCard({ showToast }) {
  const tt = useT();
  const { token, loading } = useViewer();
  const [saved, setSaved] = useState(undefined);
  const [value, setValue] = useState('');
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const load = useCallback(async () => {
    if (!token) return;
    try {
      const res = await fetch(`${API}/setting/birthday/`, { headers: authHeader(token) });
      const body = await res.json();
      setSaved(body.status === 'success' ? body.data.date_of_birth : null);
    } catch {
      setSaved(null);
    }
  }, [token]);

  useEffect(() => { if (!loading) load(); }, [loading, load]);

  const startChange = () => {
    setValue(saved || '');
    setProblem('');
    setEditing(true);
  };

  const save = async () => {
    setBusy(true);
    setProblem('');
    try {
      const res = await fetch(`${API}/setting/birthday/`, {
        method: 'POST',
        headers: jsonHeaders(token),
        body: JSON.stringify({ date_of_birth: value }),
      });
      const body = await res.json().catch(() => ({}));
      if (body.status === 'success') {
        setSaved(body.data.date_of_birth);
        setEditing(false);
        showToast?.(tt('birthday.saved', 'Date of birth saved.'));
      } else {
        setProblem(apiMessage(tt, body, 'birthday.failed', 'That date could not be saved.'));
      }
    } catch {
      setProblem(tt('api.NETWORK_UNREACHABLE', 'Could not reach the server. Check the connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  const today = new Date().toISOString().slice(0, 10);
  const showField = saved === null || editing;
  return (
    <div className={shared.card}>
      <h3 className={shared.cardTitle}>{tt('birthday.title', 'Date of birth')}</h3>
      {saved === undefined && <p className={shared.fieldHelper}>{tt('ui.loading.33ce', 'Loading…')}</p>}
      {saved && !editing && <div className={styles.savedRow}>
        <p className={styles.savedDate}>{formatDate(saved)}</p>
        <button type="button" className={`${shared.btn} ${shared.btnSm} ${shared.ghostBTN}`} onClick={startChange}>
          {tt('birthday.change', 'Change')}
        </button>
      </div>}
      {showField && <div className={shared.formGroup}>
        <DateField value={value} onChange={(e) => setValue(e.target.value)} max={today}
          ariaLabel={tt('birthday.title', 'Date of birth')} placeholder={tt('birthday.placeholder', 'Choose your date of birth')} />
        {problem && <span className={`${shared.fieldHelper} ${styles.problem}`} role="alert">{problem}</span>}
        <div className={shared.formFooter}>
          {editing && <button type="button" className={`${shared.btn} ${shared.ghostBTN}`} disabled={busy}
            onClick={() => { setEditing(false); setProblem(''); }}>
            {tt('ui.cancel.77df', 'Cancel')}
          </button>}
          <button type="button" className={`${shared.btn} ${'redBTN'}`} disabled={busy || !value || value === saved} onClick={save}>
            {busy ? tt('ui.saving.8f2a', 'Saving…') : tt('birthday.save', 'Save date of birth')}
          </button>
        </div>
      </div>}
    </div>
  );
}
