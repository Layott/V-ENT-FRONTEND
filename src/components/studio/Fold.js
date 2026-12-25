'use client';

// A part used once in a while: a chip in the row of tools. Pressed, it opens
// under the row and says what is inside. Once opened it stays mounted, hidden:
// closing it, or opening another, must not lose a look or a form half done.

import { useRef } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import styles from './production.module.css';

export default function Fold({ id, title, what, open, onToggle, children }) {
  const tt = useT();
  const chip = useRef(null);
  const opened = useRef(false);
  if (open) opened.current = true;
  return (
    <section className={styles.tool}>
      <button ref={chip} type="button" className={open ? styles.chipOn : styles.chip} aria-expanded={open} title={what} onClick={onToggle}>
        {title}
      </button>
      {opened.current && (
        <div id={id} className={open ? styles.toolBody : styles.hidden}>
          <div className={styles.toolHead}>
            <p className={styles.muted}>{what}</p>
            <button type="button" className={styles.btn}
                    onClick={() => { onToggle(); chip.current?.focus(); }}>{tt('production.close', 'Close')}</button>
          </div>
          {children}
        </div>
      )}
    </section>
  );
}
