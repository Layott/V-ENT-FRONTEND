'use client';

// A picture of one overlay as it would be with the kit being edited: the served
// page itself, told the unsaved kit. It only listens to the page that framed it.

import { useCallback, useEffect, useRef, useState } from 'react';
import { onMoving } from '@/lib/overlayLooks';
import styles from './kit-screen.module.css';

export default function KitThumb({ row, api, kit, fonts, change }) {
  const frame = useRef(null);
  const box = useRef(null);
  const looks = useRef(null);
  const ready = useRef(false);
  const [scale, setScale] = useState(0.1);

  const latest = useRef({});
  latest.current = { kit, fonts, change };
  const paint = useCallback(() => {
    const now = latest.current;
    if (!ready.current || !looks.current || !now.kit) return;
    frame.current?.contentWindow?.postMessage({
      type: 'vent-looks', looks: now.change(looks.current), kit: now.kit, fonts: now.fonts,
    }, '*');
  }, []);

  // What is stored for this overlay, read when the page starts and again after
  // anything on this screen changes it.
  const read = useCallback(async () => {
    const answer = await api.looks(row.id);
    if (!answer.ok) return;
    looks.current = answer.data.looks || {};
    paint();
  }, [api, row.id, paint]);

  useEffect(() => {
    const onMessage = (event) => {
      if (event.source !== frame.current?.contentWindow || event.data?.type !== 'vent-bindings-ready') return;
      ready.current = true;
      read();
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [read]);
  useEffect(() => onMoving(() => read), [read]);

  useEffect(() => { paint(); }, [kit, fonts, change, paint]);

  useEffect(() => {
    if (!box.current) return undefined;
    const measure = () => setScale(box.current.clientWidth / 1920);
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watcher = new ResizeObserver(measure);
    watcher.observe(box.current);
    return () => watcher.disconnect();
  }, []);

  return (
    <div className={styles.thumb} ref={box}>
      {row.url && (
        <iframe ref={frame} className={styles.frame} style={{ transform: `scale(${scale})` }} title={row.name}
                src={`${row.url}${row.url.includes('?') ? '&' : '?'}always=1`} loading="lazy" scrolling="no" tabIndex={-1} />
      )}
    </div>
  );
}
