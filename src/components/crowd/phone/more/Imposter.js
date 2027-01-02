'use client';

// Everybody in a chair is told the word but one. It shows only while a thumb (or
// a key) holds the button, and is not in the page at any other time.
import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { formatNumber } from '@/lib/datetime';
import { scored } from './words';
import styles from '../phone.module.css';
import more from './more.module.css';

function Secret({ play }) {
  const tt = useT();
  const [held, setHeld] = useState(false);
  const show = () => setHeld(true);
  const hide = () => setHeld(false);
  return (
    <button type="button" className={more.secret} aria-live="polite"
      onPointerDown={show} onPointerUp={hide} onPointerLeave={hide} onPointerCancel={hide} onBlur={hide}
      onKeyDown={(e) => { if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); show(); } }}
      onKeyUp={(e) => { e.preventDefault(); hide(); }}
      // A screen reader presses without holding: the word stays until the next press.
      onClick={(e) => { if (e.detail === 0) setHeld((was) => !was); }}
      onContextMenu={(e) => e.preventDefault()}>
      {!held ? tt('crowd.phone.holdWord', 'Hold to see your word')
        : play.imposter ? tt('crowd.phone.youImposter', 'You are the imposter. Blend in.') : play.word}
    </button>
  );
}

export default function Imposter({ game, mine, play: held, phase, picked, choose }) {
  const tt = useT();
  const round = game.play;
  // The last round's word is not this one's, until the new one has come.
  const play = held?.round === round.round ? held : null;
  const [clue, setClue] = useState('');
  const shown = phase === 'shown' || phase === 'done';
  const open = phase === 'open';
  const chair = held?.chair;
  const turn = round.chairs.find((c) => c.chair === round.turn);
  const imposter = round.chairs.find((c) => c.chair === round.imposter);
  const myTurn = chair != null && round.turn === chair;
  const topic = tt('crowdStage.topic', 'Topic: {topic}').replace('{topic}', round.topic);

  let line = '';
  if (shown) {
    if (round.void) line = tt('crowdStage.roundVoid', 'The imposter left. Nobody scores.');
    else if (imposter) {
      line = `${tt('crowdStage.wasImposter', '{name} was the imposter').replace('{name}', imposter.name)}. ${tt('crowdStage.theWord', 'The word was {word}').replace('{word}', round.word)}.`;
    }
  } else if (round.vote) {
    line = picked != null ? tt('crowd.play.sent', 'Sent.') : tt('crowdStage.voteImposter', 'Vote for the imposter');
  } else if (myTurn) {
    if (picked != null) line = tt('crowd.play.sent', 'Sent.');
    else line = round.typed ? tt('crowd.phone.yourClue', 'Your turn. Type one clue.') : tt('crowd.phone.sayClue', 'Your turn. Say your clue out loud.');
  } else if (turn) {
    line = tt('crowdStage.givesClue', '{name} gives a clue').replace('{name}', turn.name);
  }

  return (
    <>
      <p className={styles.meta}>{topic}</p>
      {play && !shown && <Secret play={play} />}
      {!held && <p className={styles.meta}>{tt('crowd.phone.watching', 'You are watching this one. You still vote.')}</p>}
      <h3 className={styles.heading} role="status">{line}</h3>
      {!shown && !round.vote && myTurn && round.typed && (
        <form className={styles.field} onSubmit={(e) => { e.preventDefault(); if (clue.trim()) choose(clue.trim()); }}>
          <label htmlFor="crowd-clue">{tt('crowd.phone.clue', 'Your clue')}</label>
          <input id="crowd-clue" className={styles.input} value={clue} maxLength={40} autoComplete="off"
            disabled={!open || picked != null} onChange={(e) => setClue(e.target.value)} />
          <button type="submit" className={styles.main} disabled={!open || picked != null || !clue.trim()}>
            {tt('crowd.phone.send', 'Send')}
          </button>
        </form>
      )}
      {!shown && round.vote && (
        <div className={styles.answers}>
          {round.chairs.filter((c) => c.chair !== chair && !c.gone).map((c) => (
            <button key={c.chair} type="button" className={styles.opt} aria-pressed={picked === c.chair}
              disabled={!open || picked != null} onClick={() => choose(c.chair)}>
              <span>{c.name}</span>
            </button>
          ))}
        </div>
      )}
      {!shown && round.clues.length > 0 && (
        <ul className={styles.rows}>
          {round.clues.map((row) => (
            <li key={row.chair} className={styles.row}>
              <span className={styles.rowName}>{round.chairs.find((c) => c.chair === row.chair)?.name}</span>
              <b>{row.text}</b>
            </li>
          ))}
        </ul>
      )}
      {shown && !round.void && mine.answer && !play?.imposter && (
        <p className={styles.said} role="status">{scored(tt, mine.answer)}</p>
      )}
      {/* The imposter's own vote wins nothing: what counts is whether they were caught. */}
      {shown && play?.caught != null && (
        <p className={styles.said} role="status">
          {play.caught ? tt('crowd.phone.caught', 'They caught you.')
            : tt('crowd.phone.notCaught', 'They did not catch you. {n} points.').replace('{n}', formatNumber(play.bluff))}
        </p>
      )}
    </>
  );
}
