'use client';

// What the Run tab adds for the later games: results to mark, clues to take
// down, and who sits in the chairs.
import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { crowd, showPath } from '@/lib/crowd/api';
import useLiveData from '@/lib/useLiveData';
import { kindName } from '@/components/crowd/words';
import { AskFirst, Problem } from '../ui';
import styles from '../host.module.css';

/** Predictions waiting for their result, so one can be marked while another
 *  game runs. */
export function Held({ games, busy, send }) {
  const tt = useT();
  if (!games.length) return null;
  return (
    <section className={styles.panel} aria-label={tt('crowd.run.held', 'Waiting for the result')}>
      <h2 className={styles.h2}>{tt('crowd.run.held', 'Waiting for the result')}</h2>
      {games.map((game) => (
        <div key={game.id} className={styles.inner}>
          <p className={styles.strong}>{game.title || game.config.text || kindName(tt, game.kind)}</p>
          {game.title && <p className={styles.muted}>{game.config.text}</p>}
          {game.host?.changed && (
            <p className={styles.problem} role="status">
              {tt('crowd.run.matchGone', 'The match was replaced, called off or has no winner. Mark the answer yourself, or end it with nobody right.')}
            </p>
          )}
          <p className={styles.muted}>{tt('crowd.run.whatHappened', 'What happened? Press it once it has.')}</p>
          <div className={styles.row}>
            {(game.config.options || []).map((option, i) => (
              <AskFirst key={i} label={option} busy={busy} className={styles.btn}
                question={tt('crowd.run.markAsk', 'Mark {pick} as the result? It cannot be changed.').replace('{pick}', option)}
                yes={tt('crowd.run.markYes', 'Yes, mark it')}
                onYes={() => send(`games/${game.id}/play/`, { do: 'settle', answer: i })} />
            ))}
            <AskFirst label={tt('crowd.run.noResult', 'End with nobody right')} busy={busy}
              question={tt('crowd.run.noResultAsk', 'End this with nobody right? Nobody scores.')}
              yes={tt('crowd.run.noResultYes', 'Yes, end it')}
              onYes={() => send(`games/${game.id}/play/`, { do: 'finish' })} />
          </div>
        </div>
      ))}
    </section>
  );
}

/** The clues of this round, each with a way to take it off the screens. */
export function Clues({ game, round, busy, send }) {
  const tt = useT();
  const clues = (game.host?.clues || []).filter((c) => c.round === round && !c.hidden);
  if (!clues.length) return null;
  const name = (chair) => game.host.chairs.find((c) => c.chair === chair)?.name;
  return (
    <section className={styles.panel} aria-label={tt('crowd.run.clues', 'Clues on the screen')}>
      <h2 className={styles.h2}>{tt('crowd.run.clues', 'Clues on the screen')}</h2>
      {clues.map((c) => (
        <div key={`${c.round}:${c.chair}`} className={styles.personRow}>
          <span className={styles.strong}>{name(c.chair)}: {c.text}</span>
          <button type="button" className={styles.btn} disabled={busy}
            onClick={() => send(`games/${game.id}/play/`, { do: 'hide', seat: c.chair })}>
            {tt('crowd.run.hideClue', 'Take it down')}
          </button>
        </div>
      ))}
    </section>
  );
}

/** Who plays at the front: drawn by chance as it starts, unless the host says. */
export function Chairs({ slug, token, game, limits, busy, send }) {
  const tt = useT();
  const [low, high] = limits;
  const [chosen, setChosen] = useState([]);
  const [open, setOpen] = useState(false);
  const list = useLiveData(({ signal }) => crowd(showPath(slug, 'players/'), { token, signal }),
    [slug, token], { interval: 8000, enabled: open });
  const players = list.data?.players || [];
  // Somebody chosen may have left since.
  const still = chosen.filter((id) => players.some((p) => p.player === id));
  const seated = game.host?.chairs || [];
  const pick = (id) => setChosen(still.includes(id) ? still.filter((x) => x !== id)
    : still.length < high ? [...still, id] : still);

  return (
    <section className={styles.panel} aria-label={tt('crowd.run.chairs', 'Who plays')}>
      <h2 className={styles.h2}>{tt('crowd.run.chairs', 'Who plays')}</h2>
      <p className={styles.muted}>
        {seated.length ? seated.map((c) => c.name).join(', ')
          : tt('crowd.run.chairsChance', 'Drawn by chance when the game starts.')}
      </p>
      <div className={styles.row}>
        <button type="button" className={styles.btn} aria-expanded={open} onClick={() => setOpen(!open)}>
          {tt('crowd.run.chooseChairs', 'Choose them yourself')}
        </button>
        <button type="button" className={styles.quiet} disabled={busy}
          onClick={() => send(`games/${game.id}/play/`, { do: 'seats' })}>
          {tt('crowd.run.drawChairs', 'Draw them now')}
        </button>
      </div>
      {open && (
        <>
          <Problem text={list.error} />
          <p className={styles.muted}>
            {tt('crowd.run.chairsHow', 'Choose {low} to {high} people.').replace('{low}', low).replace('{high}', high)}
          </p>
          {players.length === 0 && <p className={styles.empty}>{tt('crowd.run.nobody', 'Nobody has joined yet.')}</p>}
          <div className={styles.chips}>
            {players.map((p) => (
              <button key={p.player} type="button" className={styles.chip} aria-pressed={chosen.includes(p.player)}
                onClick={() => pick(p.player)}>
                {p.nickname}
              </button>
            ))}
          </div>
          <button type="button" className={styles.goldBtn} disabled={busy || still.length < low}
            onClick={() => send(`games/${game.id}/play/`, { do: 'seats', players: still })}>
            {tt('crowd.run.useThese', 'Seat these people')}
          </button>
        </>
      )}
    </section>
  );
}
