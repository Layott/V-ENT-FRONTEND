'use client';

// A joined player's phone, in the mockup's two shapes (inbox 776): the whole
// screen is the game, or the stream plays on top with the game as a bar. The
// count of taps lives above both, so switching never loses one.
import { useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { crowd, showPath } from '@/lib/crowd/api';
import { embedOf, leftOf, phaseNow, SIDES, TAPS } from '@/lib/crowd/scene';
import { MeCanvas, photoOf } from '../stage';
import { KIND_WORDS, kindName } from '../words';
import { Picks, Pull, Where } from './Controls';
import MORE from './more';
import Extras, { Place, Top } from './Result';
import useTaps from './useTaps';
import You from './You';
import { cardName, timeLeft, verdict } from './words';
import styles from './phone.module.css';

/** Games asked one question after another. */
const QUESTIONS = new Set(['this_or_that', 'finish_it', 'find_it']);

/** The phase by the server's clock, re-rendered when it or the second turns. */
function useBeat(game, now) {
  const [, turn] = useState('');
  useEffect(() => {
    const id = setInterval(() => turn(`${phaseNow(game, now())}:${Math.ceil(leftOf(game, now()))}`), 100);
    return () => clearInterval(id);
  }, [game, now]);
  return { phase: phaseNow(game, now()), left: leftOf(game, now()) };
}

export default function Game({
  slug, secret, front, state, mine, now, onMine, onReload, onPictureTry, onLeft,
}) {
  const tt = useT();
  const { game } = state;
  const { phase, left } = useBeat(game, now);
  const [small, setSmall] = useState(false);
  const [you, setYou] = useState(false);
  const [chosen, setChosen] = useState({});
  const [refused, setRefused] = useState(null);
  const { own, counter, press, rank } = useTaps({ slug, secret, state, mine, now, onLost: onReload });

  const kind = game?.kind;
  const playing = Boolean(game) && phase !== 'none';
  const round = `${state.game_id}:${game?.step}`;
  const fresh = mine.game_id === state.game_id;
  const kept = fresh && game && mine.answer && mine.answer.step === game.step ? mine.answer : null;
  // What the server holds wins over what this phone pressed.
  const picked = kept?.value ?? chosen[round] ?? null;
  // The drawing and the sentences see a pick before the server has answered.
  const seen = !fresh ? { ...mine, seat: null, answer: null, won: false }
    : picked != null && !kept ? { ...mine, answer: { step: game.step, value: picked, correct: null } } : mine;

  useEffect(() => { setRefused(null); }, [round]);
  // The player's own face on their character, once the host has passed it.
  own.current.photo = mine.picture_state === 'approved' ? photoOf(mine.picture) : null;

  const choose = async (value) => {
    setChosen((had) => ({ ...had, [round]: value }));
    setRefused(null);
    navigator.vibrate?.(20);
    try {
      await crowd(showPath(slug, 'answer/'), { body: { step: game.step, value }, player: secret });
    } catch (err) {
      // An earlier press, here or on another phone, got there first.
      if (err.code === 'CROWD_ANSWERED') { onReload(); return; }
      if (err.code === 'CROWD_NOT_IN') onReload();
      setChosen((had) => { const rest = { ...had }; delete rest[round]; return rest; });
      setRefused(err);
    }
  };

  const over = state.status !== 'live';
  // A side game for somebody the host has not placed yet: nothing to press.
  const sideless = playing && phase !== 'done' && fresh && SIDES.has(kind) && mine.team == null;
  const placeFirst = tt('crowd.play.placeFirst', 'The host will put you on a side before the next game.');

  if (you) {
    return (
      <You slug={slug} secret={secret} front={front} mine={mine} over={over} onMine={onMine} onAsk={onReload}
        onPictureTry={onPictureTry} onLeft={onLeft} onClose={() => setYou(false)} />
    );
  }

  const youButton = (
    <button type="button" className={styles.small} onClick={() => setYou(true)}>{tt('crowd.play.you', 'You')}</button>
  );
  const problem = refused && (
    <p className={styles.problem} role="alert">{apiMessage(tt, refused, 'crowd.play.sendFailed', 'That did not reach the show. Press again.')}</p>
  );
  const clock = (phase === 'ready' || phase === 'open') && (
    <span className={styles.clock}>{phase === 'ready' ? tt('crowd.play.ready', 'Ready') : timeLeft(left)}</span>
  );
  const team = mine.team != null ? state.teams[mine.team]?.name : '';
  const done = phase === 'done';
  const tapping = playing && TAPS.has(kind) && !sideless;
  const asking = playing && !done && !sideless && (game.question || game.cards || game.kick);
  let ask = '';
  if (asking) {
    if (game.question) ask = game.question.text;
    else if (game.cards) ask = tt('crowd.play.higherAsk', 'Is the next card higher or lower?');
    else ask = mine.team === game.kick.side ? tt('crowd.play.shoot', 'You shoot. Pick a side.') : tt('crowd.play.inGoal', 'You are in goal. Which way?');
  }
  // The eight later games each bring their own control.
  const Control = playing && !sideless ? MORE[kind] : null;
  const control = Control && game.play && (
    <Control key={round} slug={slug} secret={secret} state={state} game={game} mine={seen}
      play={fresh ? mine.play ?? null : null} phase={phase} left={left} picked={picked}
      choose={choose} now={now} onReload={onReload} onPlay={(play) => onMine({ ...mine, play })} />
  );
  const meBox = (className) => (
    <div className={className}><MeCanvas state={state} mine={seen} now={now} own={own} className={styles.me} /></div>
  );

  if (small) {
    const stream = typeof window === 'undefined' ? null : embedOf(front.stream_url, window.location.hostname);
    let line = '';
    if (sideless) line = placeFirst;
    else if (asking) line = verdict(tt, game, seen, phase, picked);
    else if (done && !tapping) line = over ? '' : tt('crowd.play.overMore', 'Game over. Another may start.');
    else if (playing && kind === 'wheel') line = tt('crowd.play.spinning', 'The wheel is spinning.');
    else if (!playing && !over) line = tt('crowd.play.waiting', 'You are in. The next game starts soon.');
    return (
      <main className={styles.tight}>
        {stream ? (
          <iframe className={styles.watch} src={stream} title={tt('crowd.play.stream', 'The livestream')}
            allow="autoplay; encrypted-media; picture-in-picture" allowFullScreen />
        ) : (
          <div className={styles.noWatch}>
            <p className={styles.meta}>{tt('crowd.play.noStream', 'This stream cannot play here. Use your phone’s split screen to watch it beside the game.')}</p>
          </div>
        )}
        <div className={styles.under}>
          <div className={styles.top}>
            <b>{front.name}</b>
            <span className={styles.end}>{Control && clock}{youButton}</span>
          </div>
          {stream && !done && <p className={styles.meta}>{tt('crowd.play.streamLate', 'The livestream runs a few seconds behind your phone.')}</p>}
          {/* The place, any prize and the winner's form, as on the full screen. */}
          {done && <Place state={state} mine={seen} />}
          {done && <Top state={state} mine={seen} />}
          {(done || !playing) && <Extras slug={slug} secret={secret} state={state} mine={done ? seen : mine} onMine={onMine} />}
        </div>
        <div className={styles.dock}>
          {/* The later games need the room for their cards, so nobody stands over them. */}
          {!Control && (
            <div className={styles.strip}>
              <MeCanvas state={state} mine={seen} now={now} own={own} className={styles.me} />
              {clock}
            </div>
          )}
          {Control ? <div className={styles.dockGame}>{control}</div> : tapping ? (
            <div className={styles.dockRow}>
              <Where game={game} mine={mine} rank={rank} />
              <Pull game={game} mine={mine} phase={phase} press={press} rank={rank} />
            </div>
          ) : (
            <>
              {ask && <h2 className={styles.heading}>{ask} {game.cards && cardName(tt, game.cards.card)}</h2>}
              {asking && <Picks game={game} mine={seen} phase={phase} picked={picked} choose={choose} />}
              <p className={styles.said} role="status">{line}</p>
            </>
          )}
          {problem}
          <button type="button" className={styles.btn} onClick={() => setSmall(false)}>{tt('crowd.play.bigger', 'Make the game bigger')}</button>
        </div>
      </main>
    );
  }

  const shrink = (
    <button type="button" className={styles.btn} onClick={() => setSmall(true)}>{tt('crowd.play.smaller', 'Watch the stream as you play')}</button>
  );

  if (!playing) {
    const next = state.next;
    return (
      <main className={styles.page}>
        <div className={styles.top}>
          <p className={styles.meta}>{front.name}</p>
          <span className={styles.end}>{youButton}</span>
        </div>
        <h1 className={styles.title}>{over ? mine.shown_as : tt('crowd.play.youAreIn', 'You are in, {name}').replace('{name}', mine.shown_as)}</h1>
        {team && <p className={styles.meta}>{team}</p>}
        {!over && (
          <>
            <p className={styles.meta} role="status">
              {next ? tt('crowd.play.next', 'Next: {game}').replace('{game}', next.title) : tt('crowd.play.waitHost', 'Waiting for the host to start a game.')}
            </p>
            {next && KIND_WORDS[next.kind] && <p className={styles.meta}>{tt(...KIND_WORDS[next.kind].how)}</p>}
          </>
        )}
        {meBox(styles.meBox)}
        {mine.claim?.length > 0 && <Extras slug={slug} secret={secret} state={state} mine={mine} onMine={onMine} />}
        <div className={styles.bottom}>{shrink}</div>
      </main>
    );
  }

  const head = tapping ? (kind === 'tug_of_war' ? team : kindName(tt, kind))
    : game.question ? tt('crowdStage.questionOf', 'Question {n} of {total}').replace('{n}', game.step).replace('{total}', game.steps)
      : game.cards ? tt('crowdStage.cardOf', 'Card {n} of {total}').replace('{n}', game.step).replace('{total}', game.steps)
        : game.kick ? tt('crowdStage.kickOf', 'Kick {n} of {total}').replace('{n}', game.step).replace('{total}', game.steps)
          : QUESTIONS.has(kind) && game.steps > 1
            ? tt('crowdStage.questionOf', 'Question {n} of {total}').replace('{n}', game.step).replace('{total}', game.steps)
            : kindName(tt, kind);

  return (
    <main className={`${tapping || asking ? styles.play : styles.page} ${styles.enter}`} key={`${round}:${done}`}>
      <div className={styles.top}>
        <h2 className={tapping ? styles.heading : styles.meta}>{head}</h2>
        <span className={styles.end}>{clock}{youButton}</span>
      </div>
      {!Control && meBox(tapping ? styles.meBox : done ? styles.meEnd : styles.meLow)}
      {control}
      {sideless && <p className={styles.said} role="status">{placeFirst}</p>}

      {tapping && (
        <>
          <Pull game={game} mine={mine} phase={phase} press={press} rank={rank} />
          <p className={styles.meta}>
            {kind === 'sprint' ? tt('crowd.play.steps', 'Your steps:') : tt('crowd.play.pulls', 'Your pulls:')}{' '}
            {/* Written here and by each tap, so a tap shows without a render. Once it
                is over the counted figure stands: a tap can land after the finish. */}
            <b ref={(el) => { counter.current = el; if (el) el.textContent = done ? seen?.seat?.taps ?? own.current.n : own.current.n; }} />
          </p>
          {!(done && kind === 'sprint') && <Where game={game} mine={mine} rank={rank} />}
        </>
      )}

      {asking && (
        <>
          <h3 className={styles.heading}>{game.cards ? cardName(tt, game.cards.card) : ask}</h3>
          {game.cards && <p className={styles.meta}>{ask}</p>}
          <Picks game={game} mine={seen} phase={phase} picked={picked} choose={choose} />
          <p className={styles.said} role="status">{verdict(tt, game, seen, phase, picked)}</p>
        </>
      )}

      {done && !tapping && <Place state={state} mine={seen} />}
      {done && <Top state={state} mine={seen} />}
      {kind === 'wheel' && !done && (
        <>
          <h2 className={styles.title}>{tt('crowd.play.spinning', 'The wheel is spinning.')}</h2>
          <p className={styles.meta}>{tt('crowd.play.watchStream', 'Watch the stream.')}</p>
        </>
      )}
      {done && <Extras slug={slug} secret={secret} state={state} mine={seen} onMine={onMine} />}
      {problem}
      <div className={done || kind === 'wheel' || sideless ? styles.bottom : undefined}>{shrink}</div>
    </main>
  );
}
