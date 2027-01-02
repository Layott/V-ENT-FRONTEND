'use client';

// The real stage, playing a few moments of a game with made-up players.
import { useCallback, useEffect, useRef, useState } from 'react';
import { StageCanvas } from '@/components/crowd/stage';
import { SHORT_PLAY } from '@/lib/crowd/address';
import { DEMO } from '@/lib/crowd/demo';
import { qrPath } from '@/lib/crowd/qr';
import { useT } from '@/i18n/LanguageProvider';
import styles from './host.module.css';

const HOLD = 7000;

export default function Demo() {
  const tt = useT();
  const [at, setAt] = useState(0);
  const [qr, setQr] = useState(null);
  const began = useRef(0);
  const scene = DEMO[at];

  useEffect(() => {
    let here = true;
    qrPath(`${window.location.origin}/play`).then((q) => { if (here) setQr(q); }).catch(() => {});
    return () => { here = false; };
  }, []);

  useEffect(() => {
    began.current = Date.now();
    // Somebody who asked for less motion gets one still moment, not a reel.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return undefined;
    const timer = setTimeout(() => setAt((i) => (i + 1) % DEMO.length), HOLD);
    return () => clearTimeout(timer);
  }, [at]);

  const now = useCallback(() => {
    const still = typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    return Date.parse(scene.state.now) + (still ? 3000 : Date.now() - (began.current || Date.now()));
  }, [scene]);

  return (
    <figure className={styles.demo}>
      <div className={styles.stage}>
        {qr && <StageCanvas state={scene.state} now={now} qr={qr} address={SHORT_PLAY} className={styles.canvas} />}
      </div>
      <figcaption className={styles.muted}>{tt('crowd.page.demo', 'A demo with made-up players: what your stream shows while they play.')}</figcaption>
    </figure>
  );
}
