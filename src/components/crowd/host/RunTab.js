'use client';

// The live panel. The one next button sits at the top in a block of fixed
// height, so it is in the same place for every moment of the show.
import { useEffect, useRef, useState } from 'react';
import { crowd, showPath } from '@/lib/crowd/api';
import { formatNumber } from '@/lib/datetime';
import { hideBroken, mediaUrl } from '@/lib/mediaUrl';
import useLiveData from '@/lib/useLiveData';
import { kindName } from '@/components/crowd/words';
import { CLOCK } from '@/lib/crowd/more';
import { SIDES, SPIN, TAPS } from '@/lib/crowd/scene';
import { useT } from '@/i18n/LanguageProvider';
import { Chairs, Clues, Held } from './more/Run';
import Preview from './Preview';
import Share from './Share';
import { AskFirst, Problem, statusWord, useAction } from './ui';
import styles from './host.module.css';

const nameOf = (tt, game) => game.title || kindName(tt, game.kind);

/** What the one button says and does now: {label, say, path, body, tab, off}. */
// Once people are in, the number of groups cannot change.
export const groupsFixed = (data) => data.teams.length > 2 && data.live.players > 0;

export function nextMove(tt, data, running, waiting) {
  const toTwo = groupsFixed(data)
    ? { say: tt('crowd.run.groupsFixed', 'The groups are fixed now people are in, and this game needs exactly two. Remove it or move it to last.'),
      label: tt('crowd.run.toGames', 'Go to Games'), tab: 'games' }
    : { say: tt('crowd.run.twoGroups', 'Tug of war and the shoot-out need exactly two groups.'),
      label: tt('crowd.run.toSettings', 'Go to Settings'), tab: 'settings' };
  const shortOfGroups = data.teams.length !== 2
    && data.games.some((g) => g.phase !== 'done' && SIDES.has(g.kind));
  // `next` says which step was looked at, so a second press cannot skip one.
  const play = (game, what) => ({
    path: `games/${game.id}/play/`, body: what === 'next' ? { do: what, step: game.step } : { do: what },
  });
  if (data.status === 'ended' || data.status === 'cancelled') {
    return { say: tt('crowd.run.over', 'This show is over.'), label: statusWord(tt, data.status), off: true };
  }
  if (data.status === 'draft') {
    if (data.money?.needs_hold) {
      return { say: tt('crowd.run.needsHold', 'The prize coins have to be put aside first.'),
        label: tt('crowd.run.toMoney', 'Go to Money'), tab: 'money' };
    }
    if (!data.games.length) {
      return { say: tt('crowd.run.noGames', 'Add a game to start.'),
        label: tt('crowd.run.addGame', 'Add a game'), tab: 'games' };
    }
    if (shortOfGroups) return toTwo;
    return { say: tt('crowd.run.draft', 'Going live lets players join.'),
      label: tt('crowd.run.goLive', 'Go live'), path: 'status/', body: { to: 'live' } };
  }
  if (running) {
    const step = tt('crowd.run.step', '{name}: {n} of {total}').replace('{name}', nameOf(tt, running))
      .replace('{n}', running.step).replace('{total}', running.steps);
    // Imposter alternates clues and a vote: which this step is, the screen says.
    const clueStep = running.kind === 'imposter' && data.live.game?.play?.vote === false;
    if (running.phase === 'revealed') {
      if (running.step >= running.steps) {
        return { say: step, label: tt('crowd.run.final', 'Show final result'), ...play(running, 'finish') };
      }
      const label = running.kind === 'penalty' ? tt('crowd.run.nextKick', 'Next kick')
        : running.kind === 'higher_lower' ? tt('crowd.run.nextCard', 'Next card')
          : running.kind === 'imposter' ? tt('crowd.run.nextRound', 'Next round')
            : tt('crowd.run.nextQuestion', 'Next question');
      return { say: step, label, ...play(running, 'next') };
    }
    if (running.phase === 'ready') return { say: step, label: tt('crowd.run.ready', 'Get ready'), off: true };
    if (running.kind === 'predictions') {
      const say = running.host?.changed
        ? tt('crowd.run.matchChanged', 'The match was replaced, called off or has no winner. Close the picks, then mark the answer yourself or end it with nobody right.')
        : step;
      return { say, ...play(running, 'hold'), label: tt('crowd.run.hold', 'Close the picks') };
    }
    if (clueStep) return { say: step, ...play(running, 'next'), label: tt('crowd.run.nextTurn', 'Next turn') };
    if (TAPS.has(running.kind) || CLOCK.has(running.kind)) {
      return { say: step, ...play(running, 'finish'),
        label: running.phase === 'open' ? tt('crowd.run.endNow', 'End now') : tt('crowd.run.result', 'Show the result') };
    }
    return { say: step, ...play(running, 'reveal'),
      label: running.phase === 'open' ? tt('crowd.run.closeShow', 'Close and show') : tt('crowd.run.answer', 'Show answer') };
  }
  if (waiting) {
    if (data.teams.length !== 2 && SIDES.has(waiting.kind)) return toTwo;
    const say = tt('crowd.run.upNext', 'Up next: {name}').replace('{name}', nameOf(tt, waiting));
    if (waiting.kind !== 'wheel') return { say, label: tt('crowd.run.start', 'Start'), ...play(waiting, 'next') };
    if (waiting.prizes?.length && !waiting.locked) {
      return { say, label: tt('crowd.run.lock', 'Lock the entry list'), ...play(waiting, 'lock') };
    }
    return { say, label: tt('crowd.run.spin', 'Spin'), ...play(waiting, 'next') };
  }
  if (data.games.some((g) => g.phase === 'held')) {
    return { say: tt('crowd.run.markBelow', 'Mark the result below.'), label: tt('crowd.run.held', 'Waiting for the result'), off: true };
  }
  return { say: tt('crowd.run.allDone', 'Every game is finished. Add another or end the show.'),
    label: tt('crowd.run.addGame', 'Add a game'), tab: 'games' };
}

export default function RunTab({ slug, token, data, apply, refresh, catalogue, openTab }) {
  const tt = useT();
  const { busy, problem, run } = useAction();
  // A double tap must not press the next thing: quiet for a moment after each
  // answer, and after Spin until the wheel has stopped.
  const [quiet, setQuiet] = useState(false);
  const until = useRef(0);
  const timer = useRef(null);
  const hold = (ms) => {
    until.current = Math.max(until.current, Date.now() + ms);
    setQuiet(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setQuiet(false), until.current - Date.now());
  };
  useEffect(() => () => clearTimeout(timer.current), []);
  const running = data.games.find((g) => !['waiting', 'done', 'held'].includes(g.phase));
  const waiting = data.games.find((g) => g.phase === 'waiting');
  const move = nextMove(tt, data, running, waiting);
  const send = (path, body) => run(async () => {
    const spins = body.do === 'next' && (running || waiting)?.kind === 'wheel';
    try {
      apply(await crowd(showPath(slug, path), { token, body }));
    } catch (err) {
      // Already pressed, here or on another screen: show where the game is now.
      if (err.code !== 'CROWD_MOVED_ON') throw err;
      await refresh();
    }
    hold(spins ? SPIN * 1000 : 700);
  });
  const live = data.live;
  const held = data.games.filter((g) => g.phase === 'held');
  const chairs = !running && waiting && catalogue?.kinds.find((k) => k.kind === waiting.kind)?.chairs;
  const answered = running && live.game?.live?.answered != null ? live.game.live : null;

  return (
    <>
      <div className={styles.dock}>
        <button type="button" className={styles.next} disabled={busy || quiet || move.off}
          onClick={() => (move.tab ? openTab(move.tab) : send(move.path, move.body))}>
          {busy ? tt('crowd.run.working', 'Working...') : move.label || tt('crowd.status.ended', 'Ended')}
        </button>
        <p className={styles.dockSay} role="status">{move.say}</p>
        <p className={styles.dockCount}>
          {tt('crowd.run.joined', '{n} joined').replace('{n}', formatNumber(live.players))}
          {answered ? ` · ${tt('crowd.run.answered', '{n} of {total} have answered')
            .replace('{n}', formatNumber(answered.answered)).replace('{total}', formatNumber(answered.players))}` : ''}
        </p>
      </div>
      <Problem text={problem} />

      {data.pictures_waiting > 0 && <Pictures slug={slug} token={token} />}
      <Held games={held} busy={busy} send={send} />
      {running?.kind === 'imposter' && <Clues game={running} round={live.game?.play?.round} busy={busy} send={send} />}
      {chairs && data.status === 'live' && (
        <Chairs key={waiting.id} slug={slug} token={token} game={waiting} limits={chairs} busy={busy} send={send} />
      )}

      <div className={styles.split}>
        <div className={styles.column}>
          <Preview data={data} />
          {data.teams.length > 0 && running && SIDES.has(running.kind) && (
            <p className={styles.muted}>
              {data.teams.map((t) => tt('crowd.run.side', '{name}: {n}').replace('{name}', t.name)
                .replace('{n}', formatNumber(t.players))).join(' · ')}
            </p>
          )}
          {live.newest.length > 0 && (
            <div>
              <p className={styles.muted}>{tt('crowd.run.latest', 'Latest to join')}</p>
              <ul className={styles.names}>{live.newest.map((n, i) => <li key={`${n}-${i}`} className={styles.tag}>{n}</li>)}</ul>
            </div>
          )}
          {data.status === 'live' && (
            <div className={styles.row}>
              <AskFirst label={tt('crowd.run.end', 'End the show')} busy={busy}
                question={tt('crowd.run.endAsk', 'End the show for everybody? It cannot be opened again.')}
                yes={tt('crowd.run.endYes', 'Yes, end it')} onYes={() => send('status/', { to: 'ended' })} />
            </div>
          )}
        </div>
        <Share slug={slug} code={data.code} tiktok={data.platform === 'tiktok'} />
      </div>
    </>
  );
}

/** Uploaded pictures wait here until the host decides. */
function Pictures({ slug, token }) {
  const tt = useT();
  const { busy, problem, run } = useAction();
  const [done, setDone] = useState([]);
  const list = useLiveData(({ signal }) => crowd(showPath(slug, 'players/?waiting=1'), { token, signal }),
    [slug, token], { interval: 4000, maxInterval: 8000 });
  // Keyed by picture too, so a new upload from the same player comes back.
  const keyOf = (p) => `${p.player}|${p.picture}`;
  const decide = (p, what) => run(async () => {
    await crowd(showPath(slug, `players/${p.player}/`), { token, body: { do: what } });
    setDone((was) => [...was, keyOf(p)]);
    list.refresh();
  });
  const waiting = (list.data?.players || []).filter((p) => !done.includes(keyOf(p)));

  return (
    <section className={styles.panel} aria-label={tt('crowd.run.pictures', 'Pictures waiting')}>
      <h2 className={styles.h2}>{tt('crowd.run.pictures', 'Pictures waiting')}</h2>
      <Problem text={problem || list.error} />
      {waiting.map((p) => (
        <div key={p.player} className={styles.personRow}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img className={styles.face} src={mediaUrl(p.picture) || undefined} onError={hideBroken} alt={tt('crowd.run.pictureOf', 'Picture sent by {name}').replace('{name}', p.nickname)} />
          <span className={styles.strong}>{p.nickname}</span>
          <button type="button" className={styles.goldBtn} disabled={busy} onClick={() => decide(p, 'approve')}>
            {tt('crowd.run.approve', 'Approve')}
          </button>
          <button type="button" className={styles.btn} disabled={busy} onClick={() => decide(p, 'refuse')}>
            {tt('crowd.run.refuse', 'Do not use')}
          </button>
        </div>
      ))}
    </section>
  );
}
