'use client';

// `/play`: the code on the stream, typed. `/play?code=KF7M2X` opens it at once.
import { useCallback, useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { crowd } from '@/lib/crowd/api';
import Shell from './Shell';
import styles from './phone.module.css';

export default function CodeEntry() {
  const tt = useT();
  const router = useRouter();
  const given = useSearchParams().get('code') || '';
  const [code, setCode] = useState(given.toUpperCase());
  const [busy, setBusy] = useState(Boolean(given));
  const [problem, setProblem] = useState(null);

  const open = useCallback(async (value) => {
    setBusy(true);
    setProblem(null);
    try {
      const got = await crowd(`find/${encodeURIComponent(value.trim())}/`);
      // A link with the code in it does not stay in the back button's way.
      router[value === given ? 'replace' : 'push'](`/play/${got.slug}`);
    } catch (err) {
      setProblem(err);
      setBusy(false);
    }
  }, [router, given]);

  useEffect(() => { if (given) open(given); }, [given, open]);

  return (
    <Shell>
      <form className={styles.page} onSubmit={(e) => { e.preventDefault(); if (code.trim()) open(code); }}>
        <h1 className={styles.title}>{tt('crowd.play.codeTitle', 'Join a crowd game')}</h1>
        <p className={styles.meta}>{tt('crowd.play.codeHint', 'Type the code shown on the stream.')}</p>
        <label className={styles.field}>
          {tt('crowd.play.code', 'Code')}
          <input className={styles.code} value={code} maxLength={8} autoComplete="off"
            autoCapitalize="characters" spellCheck="false"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))} />
        </label>
        {problem && (
          <p className={styles.problem} role="alert">
            {apiMessage(tt, problem, 'crowd.play.findFailed', 'That code could not be checked. Try again.')}
          </p>
        )}
        <button type="submit" className={`${styles.main} ${styles.bottom}`} disabled={busy || !code}>
          {busy ? tt('crowd.play.opening', 'Opening…') : tt('crowd.play.openShow', 'Open the show')}
        </button>
      </form>
    </Shell>
  );
}
