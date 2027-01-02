'use client';

// The buttons of a game, the same for the full screen and the bar.
import { useT } from '@/i18n/LanguageProvider';
import { SIDES } from '@/lib/crowd/scene';
import { nth, rightPick } from './words';
import styles from './phone.module.css';

const LETTERS = 'ABCDEF';

function Choices({ list, right, shown, picked, choose, off, className, button, letters }) {
  return (
    <div className={className}>
      {list.map((label, i) => (
        <button key={i} type="button" disabled={off || picked != null}
          aria-pressed={!shown && picked === i}
          className={`${button} ${shown && right != null ? (i === right ? styles.right : styles.wrong) : ''}`}
          onClick={() => choose(i)}>
          {letters && <i aria-hidden="true">{LETTERS[i]}</i>}
          <span>{label}</span>
        </button>
      ))}
    </div>
  );
}

/** Answers, sides or cards, for the games where one thing is picked. */
export function Picks({ game, mine, phase, picked, choose }) {
  const tt = useT();
  const shown = phase === 'shown';
  const off = phase !== 'open' || Boolean(game.kind === 'last_standing' && mine.seat?.out);
  const common = { shown, picked, choose, off };
  const sides = [tt('crowdStage.left', 'Left'), tt('crowdStage.middle', 'Middle'), tt('crowdStage.right', 'Right')];
  if (game.question) {
    const many = game.question.options.length > 4;
    return (
      <Choices {...common} letters list={game.question.options} right={rightPick(game, mine)}
        button={styles.opt} className={many ? styles.grid2 : styles.answers} />
    );
  }
  if (game.cards) {
    return (
      <Choices {...common} list={[tt('crowdStage.higher', 'Higher'), tt('crowdStage.lower', 'Lower')]}
        right={rightPick(game, mine)} button={styles.pick} className={styles.two} />
    );
  }
  // A shooter is right everywhere the keeper did not go, so no one button is.
  return <Choices {...common} list={sides} right={rightPick(game, mine)} button={styles.pick} className={styles.picks} />;
}

/** The one big button of a tapping game. It says what came of it once over. */
export function Pull({ game, mine, phase, press, rank }) {
  const tt = useT();
  const open = phase === 'open';
  let word = game.kind === 'sprint' ? tt('crowd.play.run', 'RUN') : tt('crowdStage.pull', 'PULL');
  if (!open) {
    word = tt('crowd.play.timeUp', 'Time is up.');
    if (phase === 'ready') word = tt('crowd.play.getReady', 'Get ready');
    if (phase === 'done') {
      if (SIDES.has(game.kind)) {
        word = game.result?.winner == null ? tt('crowdStage.level', 'Level')
          : game.result.winner === mine.team ? tt('crowd.play.youWon', 'You won')
            : tt('crowd.play.youLost', 'You lost');
      } else {
        word = rank ? tt('crowd.play.youCame', 'You came {place}').replace('{place}', nth(tt, rank))
          : tt('crowd.play.gameOver', 'Game over');
      }
    }
  }
  return (
    <button type="button" disabled={!open}
      className={`${styles.pull} ${game.kind === 'tug_of_war' && mine.team === 1 ? styles.second : ''}`}
      onPointerDown={(e) => { e.preventDefault(); press(); }}
      onKeyDown={(e) => {
        if (e.key !== ' ' && e.key !== 'Enter') return;
        e.preventDefault();
        if (!e.repeat) press();
      }}
      onContextMenu={(e) => e.preventDefault()}>
      {word}
    </button>
  );
}

/** "3rd on your side. Your side is winning." */
export function Where({ game, mine, rank }) {
  const tt = useT();
  let text = '';
  if (rank && game.kind === 'sprint') {
    text = tt('crowd.play.youAre', 'You are {place}').replace('{place}', nth(tt, rank));
  } else if (rank) {
    const place = 50 - (game.rope?.place || 0) / 2;
    const level = Math.abs(place - 50) < 1.5;
    const up = mine.team === 1 ? place < 50 : place > 50;
    const side = level ? tt('crowd.play.sideLevel', 'Your side is level.')
      : up ? tt('crowd.play.sideWinning', 'Your side is winning.')
        : tt('crowd.play.sideBehind', 'Your side is behind.');
    text = `${tt('crowd.play.onYourSide', '{place} on your side.').replace('{place}', nth(tt, rank))} ${side}`;
  }
  return <p className={styles.meta} role="status">{text}</p>;
}
