'use client';

// Tap the picture where it is, move the mark as much as you like, send once.
// Arrow keys move the mark and Enter sends it.
import { useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { mediaUrl } from '@/lib/mediaUrl';
import { scored, waitLine } from './words';
import styles from '../phone.module.css';
import more from './more.module.css';

const within = (n) => Math.max(0, Math.min(100, Math.round(n)));
const STEPS = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };

export default function FindIt({ game, mine, phase, picked, choose }) {
  const tt = useT();
  const play = game.play;
  const url = mediaUrl(play.picture);
  const [mark, setMark] = useState(null);
  const dragging = useRef(false);
  const shown = phase === 'shown' || phase === 'done';
  const open = phase === 'open' && picked == null;
  const at = picked || mark;
  const spot = shown ? play.spot : null;

  const place = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    setMark({ x: within(((e.clientX - box.left) / box.width) * 100), y: within(((e.clientY - box.top) / box.height) * 100) });
  };
  const keys = (e) => {
    if (!open) return;
    if (e.key === 'Enter') { if (mark) choose(mark); return; }
    const step = STEPS[e.key];
    if (!step) return;
    e.preventDefault();
    const size = e.shiftKey ? 10 : 2;
    setMark((had) => {
      const from = had || { x: 50, y: 50 };
      return { x: within(from.x + step[0] * size), y: within(from.y + step[1] * size) };
    });
  };

  return (
    <>
      <h3 className={styles.heading}>{play.text}</h3>
      <div className={more.picture} tabIndex={open ? 0 : -1} role="group"
        aria-label={tt('crowd.phone.tapWhere', 'Tap the picture where it is, or move the mark with the arrow keys')}
        onKeyDown={keys}
        onPointerDown={(e) => { if (!open) return; dragging.current = true; e.currentTarget.setPointerCapture(e.pointerId); place(e); }}
        onPointerMove={(e) => { if (open && dragging.current) place(e); }}
        onPointerUp={() => { dragging.current = false; }}
        onPointerCancel={() => { dragging.current = false; }}>
        {/* Our own media: the tap is measured on the picture itself. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        {url && <img src={url} alt={play.text} draggable={false} />}
        {spot && (
          <span className={more.spot}
            style={{ left: `${spot.x}%`, top: `${spot.y}%`, width: `${spot.r * 2}%`, height: `${spot.r * 2}%` }} />
        )}
        {at && <span className={more.mark} style={{ left: `${at.x}%`, top: `${at.y}%` }} />}
      </div>
      {!shown && (
        <button type="button" className={styles.main} disabled={!open || !mark} onClick={() => choose(mark)}>
          {tt('crowd.phone.send', 'Send')}
        </button>
      )}
      <p className={styles.said} role="status">{shown ? scored(tt, mine.answer) : waitLine(tt, phase, picked)}</p>
    </>
  );
}
