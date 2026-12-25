'use client';

// The second half of a sign-in: for anybody with a second factor, and for every
// admin whether they set one up or not.

import { useState } from 'react';
import TotpQr from '@/components/totp-qr/TotpQr';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import styles from './SignIn.module.css';

export default function CodeStep({ challenge, onDone, problem, setProblem, busy, setBusy }) {
  const tt = useT();
  const [code, setCode] = useState('');
  const setUp = challenge.enrollment_required;

  const submit = async e => {
    e.preventDefault();
    if (busy || code.length < 6) return;
    setProblem('');
    setBusy(true);
    try {
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL}/auth/login/2fa/verify/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pending_token: challenge.pending_token, code }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) await onDone(body.session_token);
      else {
        setCode('');
        setProblem(apiMessage(tt, body, 'api.badCode', 'That code is not right, or it has already been used.'));
      }
    } catch {
      setProblem(tt('api.NETWORK_UNREACHABLE', 'Could not reach the server. Check the connection and try again.'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <form method="post" className={styles.form} onSubmit={submit}>
      <h1 className={styles.title}>{setUp ? tt('ui.2fa.setUpHeading', 'Set up your authenticator') : tt('ui.2fa.codeHeading', 'Enter your code')}</h1>
      <p className={styles.say}>
        {!setUp ? tt('ui.2fa.openYourApp', 'Open your authenticator app and type the six digits it shows for V-ENT.')
          : challenge.enrollment_reason === 'admin'
            ? tt('ui.2fa.adminMustEnrol', 'Admin accounts need an authenticator app. Add the key below to Google Authenticator, Authy or 1Password, then type the six digits it shows. You cannot sign in until this is done.')
            : tt('ui.2fa.memberMustEnrol', 'Add the key below to your authenticator app, then type the six digits it shows.')}
      </p>
      {challenge.provisioning_uri && <TotpQr uri={challenge.provisioning_uri} />}
      {challenge.secret && (
        <div className={styles.secret}>
          <span className={styles.hint}>{tt('ui.2fa.setupKey', 'Setup key')}</span>
          <code>{challenge.secret}</code>
        </div>
      )}
      <div className={styles.field}>
        <label htmlFor="totp">{tt('ui.2fa.sixDigits', 'Six-digit code')}</label>
        <input id="totp" name="totp" className={styles.code} value={code} onChange={e => { setCode(e.target.value.replace(/\D/g, '').slice(0, 6)); setProblem(''); }}
          inputMode="numeric" autoComplete="one-time-code" autoFocus placeholder="000000" aria-describedby="totp-help" />
        <p id="totp-help" className={styles.hint}>{tt('ui.2fa.codeChanges', 'The code changes every 30 seconds.')}</p>
      </div>
      {problem && <p className={styles.problem} role="alert">{problem}</p>}
      <button type="submit" className={`btn redBTN ${styles.go}`} disabled={busy || code.length < 6}>
        {busy ? tt('signIn.wait', 'One moment') : tt('ui.2fa.confirm', 'Confirm')}
      </button>
    </form>
  );
}
