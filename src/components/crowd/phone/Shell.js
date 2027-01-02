'use client';

// The frame of every player page: no site shell, painted in the show's colours
// (inbox 777) by the same palette the stream is drawn from.
import { useEffect, useState } from 'react';
import { loadStage } from '../stage';
import styles from './phone.module.css';

const VARS = {
  bg: '--cg-bg', panel: '--cg-panel', step: '--cg-step', step2: '--cg-step2', text: '--cg-text',
  muted: '--cg-muted', red: '--cg-main', onRed: '--cg-on-main', gold: '--cg-second',
  onGold: '--cg-on-second', green: '--cg-green', greenInk: '--cg-on-green',
};

/** `long`: the whole page scrolls, for a screen with more under it. */
export default function Shell({ colours, long, children }) {
  const [vars, setVars] = useState(undefined);
  const paint = JSON.stringify(colours || {});
  useEffect(() => {
    let here = true;
    loadStage().then((api) => {
      const got = api.palette(JSON.parse(paint));
      if (here) setVars(Object.fromEntries(Object.entries(VARS).map(([k, v]) => [v, got[k]])));
    }).catch(() => {});
    return () => { here = false; };
  }, [paint]);
  return <div className={styles.root} style={vars}><div className={`${styles.column} ${long ? styles.long : ''}`}>{children}</div></div>;
}

/** One screen of words: loading, an error, or a show that cannot be played. */
export function Notice({ title, text, colours, children }) {
  return (
    <Shell colours={colours}>
      <main className={styles.page}>
        <h1 className={styles.title}>{title}</h1>
        {text && <p className={styles.meta} role="status">{text}</p>}
        {children}
      </main>
    </Shell>
  );
}
