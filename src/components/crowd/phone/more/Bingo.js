'use client';

// One card, fifteen squares in three rows of five. Squares are marked as balls
// are called, or by hand when the host chose that. The server judges a claim.
import { useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import useAct from './useAct';
import styles from '../phone.module.css';
import more from './more.module.css';

const PATTERNS = {
  line: ['crowd.bingo.line', 'Fill one line'],
  two_lines: ['crowd.bingo.two', 'Fill two lines'],
  full: ['crowd.bingo.full', 'Fill the whole card'],
};

export default function Bingo({ slug, secret, state, game, play, phase, onReload, onPlay }) {
  const tt = useT();
  const { mine, act, busy, problem } = useAct({ slug, secret, game, play, phase, onReload, onPlay });
  const round = game.play;
  const byHand = round.marking === 'hand';
  const key = `vent-crowd-bingo:${state.game_id}`;
  const [marks, setMarks] = useState([]);
  useEffect(() => {
    try { setMarks(JSON.parse(window.localStorage.getItem(key)) || []); } catch { setMarks([]); }
  }, [key]);
  const called = new Set(round.balls);
  const last = round.balls[round.balls.length - 1];

  const mark = (i) => {
    const next = marks.includes(i) ? marks.filter((m) => m !== i) : [...marks, i];
    setMarks(next);
    try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* Kept on screen only. */ }
  };

  let line = tt(...(PATTERNS[round.pattern] || PATTERNS.line));
  if (mine?.claimed) line = tt('crowd.phone.bingoWon', 'Bingo. You have it.');
  else if (mine?.wait > 0) {
    // After a wrong claim, or on a card dealt late.
    line = mine.wait === 1 ? tt('crowd.phone.claimInOne', 'You can claim in 1 ball.')
      : tt('crowd.phone.claimIn', 'You can claim in {n} balls.').replace('{n}', mine.wait);
  }
  else if (phase === 'done') line = tt('crowd.play.gameOver', 'Game over');

  return (
    <>
      <div className={more.ball} role="status" aria-live="polite">
        <span>{tt('crowd.phone.lastCall', 'Last call')}</span>
        <b>{last ?? tt('crowd.phone.noBall', 'Not yet')}</b>
      </div>
      {mine?.card && (
        <div className={more.bingo}>
          {mine.card.map((cell, i) => {
            const on = byHand ? marks.includes(i) : called.has(cell);
            return (
              <button key={i} type="button" aria-pressed={on} className={more.square}
                aria-disabled={!byHand || phase !== 'open'}
                onClick={() => { if (byHand && phase === 'open') mark(i); }}>
                {cell}
              </button>
            );
          })}
        </div>
      )}
      <p className={styles.said} role="status">{line}</p>
      {phase !== 'done' && (
        <button type="button" className={styles.main}
          disabled={busy || phase !== 'open' || !mine || mine.claimed || mine.wait > 0}
          onClick={() => act('claim')}>
          {tt('crowd.phone.bingo', 'Bingo')}
        </button>
      )}
      {problem}
    </>
  );
}
