'use client';

import { useT } from '@/i18n/LanguageProvider';
import { scored, waitLine } from './words';
import styles from '../phone.module.css';
import more from './more.module.css';

export default function FinishIt({ game, mine, phase, picked, choose }) {
  const tt = useT();
  const play = game.play;
  const shown = phase === 'shown' || phase === 'done';
  const right = shown ? play.answer ?? null : null;
  return (
    <>
      <h3 className={styles.heading}>
        {play.before}{' '}
        {right == null
          ? <span className={more.gap} role="img" aria-label={tt('crowd.phone.gap', 'missing words')} />
          : <span className={more.filled}>{play.options[right]}</span>}
        {' '}{play.after}
      </h3>
      <div className={styles.answers}>
        {play.options.map((option, i) => (
          <button key={i} type="button" disabled={phase !== 'open' || picked != null}
            aria-pressed={!shown && picked === i}
            className={`${styles.opt} ${right != null ? (i === right ? styles.right : styles.wrong) : ''}`}
            onClick={() => choose(i)}>
            <span>{option}</span>
          </button>
        ))}
      </div>
      <p className={styles.said} role="status">{shown ? scored(tt, mine.answer) : waitLine(tt, phase, picked)}</p>
    </>
  );
}
