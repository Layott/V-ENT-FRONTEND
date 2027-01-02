'use client';

// The few controls every part of the host's page shares.
import { useCallback, useRef, useState } from 'react';
import { apiMessage } from '@/lib/apiMessage';
import { useT } from '@/i18n/LanguageProvider';
import styles from './host.module.css';

const STATUS = {
  draft: ['crowd.status.draft', 'Being set up'],
  live: ['crowd.status.live', 'Live'],
  ended: ['crowd.status.ended', 'Ended'],
  cancelled: ['crowd.status.cancelled', 'Cancelled'],
};
export const statusWord = (tt, status) => (STATUS[status] ? tt(...STATUS[status]) : status);

/** One press at a time: a second click while one is travelling does nothing.
 *  `run` resolves to true when it worked; the refusal is kept in `problem`. */
export function useAction() {
  const tt = useT();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');
  const [code, setCode] = useState('');
  const [at, setAt] = useState('');
  const [about, setAbout] = useState(null);
  const going = useRef(false);
  // `where` names the button, so a refusal shows beside it.
  const run = useCallback(async (work, where = '', otherwise) => {
    if (going.current) return false;
    going.current = true;
    setBusy(true);
    setProblem('');
    setCode('');
    setAt(where);
    setAbout(null);
    try {
      await work();
      return true;
    } catch (err) {
      setCode(err?.code || '');
      setAbout(err?.data?.number ?? err?.number ?? null);
      setProblem(apiMessage(tt, err, ...(otherwise || ['crowd.host.failed', 'That did not go through. Try again.'])));
      return false;
    } finally {
      going.current = false;
      setBusy(false);
    }
  }, [tt]);
  /** The refusal, if it came from this button. */
  const said = (where) => (at === where ? problem : '');
  return { busy, problem, code, about, said, run };
}

export const Problem = ({ text }) => (text ? <p className={styles.problem} role="alert">{text}</p> : null);

export function Chips({ value, options, onChange, label, disabled }) {
  return (
    <div className={styles.chips} role="group" aria-label={label}>
      {options.map(([v, words]) => (
        <button key={String(v)} type="button" className={styles.chip} aria-pressed={value === v}
          disabled={disabled} onClick={() => onChange(v)}>
          {words}
        </button>
      ))}
    </div>
  );
}

/** A setting with its name and one line on what it does. */
export function Field({ name, what, children }) {
  return (
    <div className={styles.field}>
      <span className={styles.strong}>{name}</span>
      {what && <span className={styles.muted}>{what}</span>}
      {children}
    </div>
  );
}

export function CopyLine({ value, name }) {
  const tt = useT();
  const [copied, setCopied] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      // No clipboard here: the address is on screen to select.
    }
  };
  return (
    <div className={styles.copyLine}>
      <span className={styles.strong}>{name}</span>
      <code className={styles.address}>{value}</code>
      <button type="button" className={styles.btn} onClick={copy}>
        {copied ? tt('crowd.host.copied', 'Copied') : tt('crowd.host.copy', 'Copy')}
      </button>
    </div>
  );
}

/** A button that asks once before doing it. */
export function AskFirst({ label, question, yes, onYes, busy, className }) {
  const tt = useT();
  const [asking, setAsking] = useState(false);
  if (!asking) {
    return (
      <button type="button" className={className || styles.quiet} disabled={busy} onClick={() => setAsking(true)}>
        {label}
      </button>
    );
  }
  return (
    <div className={styles.inner}>
      <p className={styles.strong}>{question}</p>
      <div className={styles.row}>
        <button type="button" className={styles.dangerBtn} disabled={busy}
          onClick={async () => { await onYes(); setAsking(false); }}>
          {yes}
        </button>
        <button type="button" className={styles.quiet} disabled={busy} onClick={() => setAsking(false)}>
          {tt('crowd.host.keep', 'No, go back')}
        </button>
      </div>
    </div>
  );
}
