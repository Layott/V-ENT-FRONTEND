'use client';

import { useT } from '@/i18n/LanguageProvider';
import { hideBroken, mediaUrl } from '@/lib/mediaUrl';
import { waitLine } from './words';
import styles from '../phone.module.css';
import more from './more.module.css';

export default function ThisOrThat({ game, mine, phase, picked, choose }) {
  const tt = useT();
  const { play, counts } = game;
  const shown = phase === 'shown' || phase === 'done';
  const total = (counts || []).reduce((sum, n) => sum + n, 0);
  let line = waitLine(tt, phase, picked);
  // No answer is wrong here: you are with most of the room, or you are not.
  if (shown) {
    if (!mine.answer) line = tt('crowd.play.noAnswer', 'No answer this time.');
    else if (mine.answer.points == null) line = '';
    else if (!mine.answer.correct) line = tt('crowd.phone.ownWay', 'You went your own way.');
    else line = `${tt('crowd.phone.withCrowd', 'With the crowd.')} ${mine.answer.points || ''}`.trim();
  }
  return (
    <>
      <h3 className={styles.heading}>{play.text}</h3>
      <div className={more.split}>
        {play.options.map((option, i) => (
          <button key={i} type="button" disabled={phase !== 'open' || picked != null}
            aria-pressed={picked === i} className={more.side} onClick={() => choose(i)}>
            {/* Our own media, drawn at the button's width. */}
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {option.picture && <img src={mediaUrl(option.picture)} onError={hideBroken} alt="" />}
            <span>{option.text}</span>
            {shown && total > 0 && <b>{Math.round((counts[i] / total) * 100)}%</b>}
          </button>
        ))}
      </div>
      <p className={styles.said} role="status">{line}</p>
    </>
  );
}
