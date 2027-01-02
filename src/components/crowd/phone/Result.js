'use client';

// What a player is told when a game ends: their place, points, any prize, the
// details asked only of winners, and for a guest how to keep an account.
import { useState } from 'react';
import Link from 'next/link';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { formatNumber } from '@/lib/datetime';
import { sameUser, signUpHref, useViewer } from '@/lib/gating';
import { crowd, showPath } from '@/lib/crowd/api';
import { SIDES, TAPS } from '@/lib/crowd/scene';
import { prizeName } from '@/lib/crowd/prizes';
import { CheckoutFieldList } from '@/components/checkout-fields/CheckoutFields';
import { nth } from './words';
import styles from './phone.module.css';

/** "You came 12th. Out of 176 players, with 2,140 points." */
export function Place({ state, mine }) {
  const tt = useT();
  const { game } = state;
  let head = tt('crowd.play.gameOver', 'Game over');
  let line = '';
  if (game.kind === 'wheel') {
    const names = (game.result?.winners || []).join(', ');
    head = mine.won ? tt('crowd.play.youPicked', 'You were picked')
      : tt('crowd.play.wasPicked', '{name} was picked').replace('{name}', names);
  } else if (mine.won && (game.kind === 'bingo' || game.kind === 'card_table')) {
    // Level winners all won, whatever place each is listed at.
    head = tt('crowd.play.youWon', 'You won');
  } else if (SIDES.has(game.kind)) {
    const { winner, goals } = game.result || {};
    head = winner == null ? tt('crowdStage.level', 'Level')
      : winner === mine.team ? tt('crowd.play.youWon', 'You won') : tt('crowd.play.youLost', 'You lost');
    if (goals) line = `${state.teams[0]?.name} ${goals[0]}, ${state.teams[1]?.name} ${goals[1]}`;
  } else if (mine.seat && game.standings?.length && !game.standings.some((row) => row.points > 0)) {
    // Everybody on nothing is level at first, and nobody came first.
    head = game.kind === 'bingo' ? tt('crowdStage.noBingo', 'No bingo this time') : tt('crowd.play.nobodyScored', 'Nobody scored this time');
  } else if (mine.seat?.rank) {
    head = tt('crowd.play.youCame', 'You came {place}').replace('{place}', nth(tt, mine.seat.rank));
    line = (state.players > 1 ? tt('crowd.play.outOf', 'Out of {n} players, with {p} points.')
      : tt('crowd.play.onlyOne', 'You were the only player, with {p} points.'))
      .replace('{n}', formatNumber(state.players)).replace('{p}', formatNumber(mine.seat.points));
  }
  return (
    <>
      <h2 className={styles.title}>{head}</h2>
      {line && <p className={styles.meta}>{line}</p>}
    </>
  );
}

/** Who finished on top. A game of two sides has its score in Place instead. */
export function Top({ state, mine }) {
  const { game } = state;
  const all = game.standings?.length ? game.standings
    : (game.live?.top || []).map((row) => ({ ...row, points: row.taps }));
  const rows = SIDES.has(game.kind) ? [] : all.filter((row) => row.points > 0).slice(0, 5);
  if (!rows.length) return null;
  return (
    <ol className={styles.rows}>
      {rows.map((row, i) => (
        <li key={row.player} className={sameUser(row.player, mine.player) ? styles.rowMe : styles.row}>
          <span className={styles.rowName}>{i + 1}. {row.name}</span>
          <b>{formatNumber(row.points)}</b>
        </li>
      ))}
    </ol>
  );
}

export default function Extras({ slug, secret, state, mine, onMine }) {
  const tt = useT();
  const viewer = useViewer();
  const [answers, setAnswers] = useState({});
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);

  const won = (state.game?.prizes || []).flatMap((prize) => (prize.winners || [])
    .filter((w) => sameUser(w.player, mine.player)).map(() => prize));
  const claim = mine.claim || [];
  const played = TAPS.has(state.game?.kind) || mine.seat;

  const send = async () => {
    setBusy(true);
    setProblem(null);
    try {
      onMine(await crowd(showPath(slug, 'me/'), { method: 'PATCH', body: { answers }, player: secret }));
    } catch (err) {
      setProblem(err);
    }
    setBusy(false);
  };

  return (
    <>
      {won.map((prize) => (
        <div key={prize.id} className={styles.panel} role="status">
          <b>{tt('crowd.play.prizeWon', 'You won a prize')}</b>
          <p className={styles.meta}>
            {/* A share of the entries has no amount until the show ends. */}
            {prizeName(tt, formatNumber, prize, prize.each ?? prize.coins)}
          </p>
        </div>
      ))}
      {claim.length > 0 && (
        <div className={styles.panel}>
          <b>{tt('crowd.play.claim', 'You won. The host asks for this.')}</b>
          <CheckoutFieldList fields={claim} values={answers}
            onChange={(id, value) => setAnswers((had) => ({ ...had, [id]: value }))} />
          {problem && <p className={styles.problem} role="alert">{apiMessage(tt, problem, 'crowd.play.claimFailed', 'That was not saved. Try again.')}</p>}
          <button type="button" className={styles.main} disabled={busy} onClick={send}>
            {busy ? tt('crowd.play.saving', 'Saving…') : tt('crowd.play.sendDetails', 'Send to the host')}
          </button>
        </div>
      )}
      {state.status === 'live' && !viewer.loading && !viewer.signedIn && played && (
        <div className={styles.panel}>
          <p className={styles.meta}>{tt('crowd.play.keepPoints', 'Keep your points for the next game with a V-ENT account.')}</p>
          <Link href={signUpHref(`/play/${slug}`)} className={styles.btn}>{tt('crowd.play.createAccount', 'Create an account')}</Link>
        </div>
      )}
    </>
  );
}
