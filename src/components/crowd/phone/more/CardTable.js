'use client';

// Empty hands: the chairs play their own cards, one turn at a time; everybody
// else backs a chair in the first seconds and watches.
import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { cardOf, SHAPES } from '@/lib/crowd/more';
import useAct from './useAct';
import styles from '../phone.module.css';
import more from './more.module.css';

const NAMES = {
  drum: ['crowdStage.drum', 'Drum'], leaf: ['crowdStage.leaf', 'Leaf'],
  sun: ['crowdStage.sun', 'Sun'], wave: ['crowdStage.wave', 'Wave'],
};

const Shape = ({ name }) => <svg viewBox="0 0 100 100" aria-hidden="true"><path d={SHAPES[name]} /></svg>;

/** A card's name, said out for a screen reader and for the top of the pile. */
function cardName(tt, card) {
  const { shape, n } = cardOf(card);
  return shape === 'wild' ? tt('crowdStage.wild', 'Wild') : `${tt(...NAMES[shape])} ${n}`;
}

function Face({ card }) {
  const { shape, n } = cardOf(card);
  if (shape === 'wild') {
    return <span className={more.wild}>{Object.keys(SHAPES).map((name) => <Shape key={name} name={name} />)}</span>;
  }
  return <><Shape name={shape} /><b>{n}</b></>;
}

export default function CardTable({ slug, secret, game, mine, play, phase, picked, choose, now, onReload, onPlay }) {
  const tt = useT();
  const { mine: held, act, busy, problem } = useAct({ slug, secret, game, play, phase, onReload, onPlay });
  const [wild, setWild] = useState(null);
  const table = game.play;
  const open = phase === 'open';
  const done = phase === 'done' || table.over;
  const turn = table.chairs.find((c) => c.chair === table.turn);
  const backing = open && table.backing_until && Date.parse(table.backing_until) > now();
  const backed = table.chairs.find((c) => c.chair === picked);
  const follow = tt('crowdStage.follow', 'Follow {shape}').replace('{shape}', tt(...(NAMES[table.shape] || NAMES.drum)));
  const winners = table.chairs.filter((c) => (table.winners || []).includes(c.chair)).map((c) => c.name).join(', ');

  // Out for good, even after coming back to the show.
  const left = held && table.chairs.find((c) => c.chair === held.chair)?.gone;

  const playCard = (card, shape) => { setWild(null); act('play', shape ? { card, shape } : { card }); };

  let line = turn ? tt('crowdStage.turnOf', '{name} to play').replace('{name}', turn.name) : '';
  const many = (table.winners || []).length > 1;
  if (done) line = winners ? (many ? tt('crowdStage.handsWinMany', 'Winners: {name}') : tt('crowdStage.handsWin', '{name} wins')).replace('{name}', winners) : tt('crowd.play.gameOver', 'Game over');
  else if (phase === 'ready') line = tt('crowd.play.getReady', 'Get ready');
  else if (left) line = tt('crowd.phone.leftTable', 'You left the table. Watch the rest.');
  else if (held?.turn) line = tt('crowd.phone.yourTurn', 'Your turn.');

  return (
    <>
      <h3 className={styles.heading} role="status">{line}</h3>
      {!done && (
        <div className={more.tableTop}>
          <span className={more.card} role="img" aria-label={cardName(tt, table.top)}><Face card={table.top} /></span>
          <p className={styles.said}>{follow}</p>
        </div>
      )}
      {held && !left && !done && (
        <>
          {wild ? (
            <div className={styles.field}>
              {tt('crowd.phone.chooseShape', 'Choose the shape to follow')}
              <div className={more.shapes}>
                {Object.keys(SHAPES).map((name) => (
                  <button key={name} type="button" className={styles.btn} disabled={busy} onClick={() => playCard(wild, name)}>
                    <Shape name={name} />{tt(...NAMES[name])}
                  </button>
                ))}
              </div>
              <button type="button" className={styles.btn} onClick={() => setWild(null)}>{tt('crowd.phone.back', 'Back')}</button>
            </div>
          ) : (
            <div className={more.hand}>
              {held.cards.map((card, i) => {
                const can = open && held.turn && held.playable.includes(card);
                return (
                  <button key={`${card}:${i}`} type="button" className={can ? more.playable : more.card}
                    aria-label={cardName(tt, card)} disabled={!can || busy}
                    onClick={() => (cardOf(card).shape === 'wild' ? setWild(card) : playCard(card))}>
                    <Face card={card} />
                  </button>
                );
              })}
            </div>
          )}
          <button type="button" className={styles.btn} disabled={!open || !held.turn || busy} onClick={() => act('draw')}>
            {tt('crowd.phone.draw', 'Draw a card')}
          </button>
        </>
      )}
      {!held && !done && (
        <>
          <p className={styles.said} role="status">
            {backed ? tt('crowd.phone.youBack', 'You back {name}.').replace('{name}', backed.name)
              : backing ? tt('crowd.phone.backOne', 'Back one player. Choose now.')
                : tt('crowd.phone.backingOver', 'Backing has closed. Watch the table.')}
          </p>
          <div className={styles.answers}>
            {table.chairs.map((c) => (
              <button key={c.chair} type="button" className={styles.opt} aria-pressed={picked === c.chair}
                disabled={!backing || picked != null} onClick={() => choose(c.chair)}>
                <span>{c.name}</span>
                <span className={more.count}>{tt('crowdStage.nCards', '{n} cards').replace('{n}', c.cards)}</span>
              </button>
            ))}
          </div>
        </>
      )}
      {done && mine.seat?.points > 0 && (
        <p className={styles.said}>{tt('crowd.phone.youScored', 'You scored {n}.').replace('{n}', mine.seat.points)}</p>
      )}
      {problem}
    </>
  );
}
