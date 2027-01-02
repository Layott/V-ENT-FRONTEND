'use client';

import { useT } from '@/i18n/LanguageProvider';
import { scored, waitLine } from './words';
import styles from '../phone.module.css';

export default function Predictions({ game, mine, phase, picked, choose }) {
  const tt = useT();
  const play = game.play;
  const shown = phase === 'shown' || phase === 'done';
  const right = shown ? play.answer ?? null : null;
  const label = picked == null ? '' : play.options[picked];
  let line = waitLine(tt, phase, picked);
  if (shown) {
    line = right == null ? tt('crowd.phone.noResult', 'No result this time.') : scored(tt, mine.answer);
  } else if (label) {
    line = tt('crowd.phone.youPicked', 'You picked {pick}. Waiting for the result.').replace('{pick}', label);
  } else if (phase === 'held') {
    line = tt('crowd.phone.picksClosed', 'The picks are closed. Waiting for the result.');
  }
  return (
    <>
      <h3 className={styles.heading}>{play.text}</h3>
      <div className={play.options.length > 4 ? styles.grid2 : styles.answers}>
        {play.options.map((option, i) => (
          <button key={i} type="button" disabled={phase !== 'open' || picked != null}
            aria-pressed={!shown && picked === i}
            className={`${styles.opt} ${right != null ? (i === right ? styles.right : styles.wrong) : ''}`}
            onClick={() => choose(i)}>
            <span>{option}</span>
          </button>
        ))}
      </div>
      <p className={styles.said} role="status">{line}</p>
    </>
  );
}
