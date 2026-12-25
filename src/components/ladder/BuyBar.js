'use client';

// The main button stuck above the bottom menu on a phone, only while no other
// copy of it is on screen. Under every dialog, and the help button is not
// drawn on a phone, so it covers neither.

import { useEffect, useState } from 'react';
import { MainButton } from './Ladder';
import styles from './ladder.module.css';

/**
 * @param watch any value that changes when the main buttons on the page do
 */
export default function BuyBar({ watch, price, ...button }) {
  const [away, setAway] = useState(false);

  useEffect(() => {
    const all = document.querySelectorAll('[data-main-buy]:not([data-in-bar] [data-main-buy])');
    if (typeof IntersectionObserver === 'undefined' || !all.length) {
      setAway(false);
      return undefined;
    }
    const seen = new Set();
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((e) => { if (e.isIntersecting) seen.add(e.target); else seen.delete(e.target); });
      setAway(seen.size === 0);
    });
    all.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [watch]);

  if (!away) return null;
  return (
    <div className={styles.bar} data-in-bar="">
      {price ? <span className={styles.barPrice}>{price}</span> : null}
      <MainButton {...button} />
    </div>
  );
}
