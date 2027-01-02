'use client';

// Sixteen cards at most, face down. A card turns as soon as it is tapped and its
// face comes with the server's answer; only the server knows what lies where.
import { useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { FACES } from '@/lib/crowd/more';
import useAct from './useAct';
import styles from '../phone.module.css';
import more from './more.module.css';

export default function Pairs({ slug, secret, game, play, phase, left, onReload, onPlay }) {
  const tt = useT();
  const { mine, act, busy, problem } = useAct({ slug, secret, game, play, phase, onReload, onPlay });
  const [pending, setPending] = useState(null);
  const words = game.play.faces;
  const cards = mine?.cards || Array.from({ length: game.play.pairs * 2 }, () => null);
  // Two that did not match stay up long enough to be remembered, then lie face
  // down again and can be turned like any other.
  const loose = cards.map((face, i) => (face != null && !mine?.found.includes(i) ? i : -1)).filter((i) => i >= 0);
  const miss = loose.length === 2 ? `${mine.turns}:${loose}` : '';
  const [turnedBack, setTurnedBack] = useState('');
  useEffect(() => {
    if (!miss) return undefined;
    const id = setTimeout(() => setTurnedBack(miss), 1100);
    return () => clearTimeout(id);
  }, [miss]);

  const flip = async (index) => {
    setPending(index);
    await act('flip', index);
    setPending(null);
  };

  let line = tt('crowd.phone.pairsHow', 'Turn two cards that match.');
  if (phase === 'ready') line = tt('crowd.play.getReady', 'Get ready');
  else if (mine?.done) line = tt('crowd.phone.pairsDone', 'All found, in {n} turns.').replace('{n}', mine.turns);
  else if (phase !== 'open') line = tt('crowd.play.timeUp', 'Time is up.');
  return (
    <>
      <p className={styles.said} role="status">{line}</p>
      <div className={cards.length === 12 ? more.cards3 : more.cards4}>
        {cards.map((face, i) => {
          const up = miss && turnedBack === miss && loose.includes(i) ? null : face;
          const number = tt('crowd.phone.cardN', 'Card {n}').replace('{n}', i + 1);
          return (
            <button key={i} type="button"
              className={up != null ? more.up : pending === i ? more.turning : more.down}
              aria-label={up == null ? number : words ? `${number}, ${words[up]}` : `${number}, ${tt('crowd.phone.picture', 'picture {n}').replace('{n}', up + 1)}`}
              aria-disabled={busy || up != null || phase !== 'open'}
              onClick={() => { if (!busy && up == null && phase === 'open' && mine) flip(i); }}>
              {up == null ? <i aria-hidden="true">V</i>
                : words ? <span>{words[up]}</span>
                  : <svg viewBox="0 0 100 100" aria-hidden="true"><path d={FACES[up % FACES.length]} /></svg>}
            </button>
          );
        })}
      </div>
      {mine && <p className={styles.meta}>{tt('crowd.phone.pairsFound', '{n} of {total} pairs').replace('{n}', mine.pairs).replace('{total}', game.play.pairs)}{left > 0 && phase === 'open' ? ` · ${Math.ceil(left)}` : ''}</p>}
      {problem}
    </>
  );
}
