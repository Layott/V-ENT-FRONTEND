'use client';

// What happened inside one fixture.
//
// On a knockout that is a scoreline. On a league it is more than that: the
// fixture is two matches added together, and the interesting part is which seat
// won what. "Nigeria 3-2 Ghana" hides the fact that Ghana won one of the two
// matches 2-0, which is exactly the thing people argue about afterwards.
//
// So the seats are listed with their players and their own scores, and the
// aggregate is shown as arithmetic rather than as a conclusion.
//
// Public, like the fixtures themselves. Reached by pressing any matchup in
// either view.

import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { IoClose } from 'react-icons/io5';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { formatWithZone } from '@/lib/datetime';
import { halfTimeLine } from '@/lib/halfTime';
import styles from './fixture-detail.module.css';
import InfoTip from '@/components/info-tip/InfoTip';
import { useAutoRefresh } from '@/lib/useLiveData';
import { sideLabel } from '@/lib/slotLabel';
import { markScrimDown, isScrimClick } from '@/lib/scrim';

const API = process.env.NEXT_PUBLIC_API_URL;

export default function FixtureDetail({ match, onClose, format }) {
  const tt = useT();
  const [tie, setTie] = useState(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!match?.match_id) { setLoading(false); return; }
    if (!quiet) setLoadError('');
    try {
      const res = await fetch(`${API}/tournament/tie/${match.match_id}/`);
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') setTie(body.data);
      // A 404 is a fixture that is one match and has no tie under it, which
      // the copy below says. Anything else is a failure, and used to render
      // as "One match, and that is the result" for a 2v2 tie whose seats
      // simply did not arrive.
      else if (res.status !== 404) {
        if (!quiet) setLoadError(apiMessage(tt, body, 'fixture.loadFailed', 'The matches inside this fixture could not be loaded.'));
      }
    } catch (err) {
      // The scoreline from the fixture list is already on screen, so a failed
      // detail costs the seats and not the result. It says so.
      if (!quiet) setLoadError(apiMessage(tt, err, 'fixture.loadFailed', 'The matches inside this fixture could not be loaded.'));
    } finally {
      setLoading(false);
    }
    // `tt` is read for the error sentence only; naming it would refetch the
    // tie on most renders.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [match]);

  useEffect(() => { load(); }, [load]);
  // Current without a reload: on a timer, and at once after any save on this
  // page (CEO, 28 September 2026, inbox 312: "all page should be like this").
  useAutoRefresh(() => load({ quiet: true }));

  useEffect(() => {
    const onKey = event => { if (event.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  if (!match) return null;

  const one = sideLabel(tt, match, 1, format);
  const two = sideLabel(tt, match, 2, format);
  const done = ['completed', 'walkover_p1', 'walkover_p2'].includes(match.status);
  // Closed with nobody there is a bye to the server; nobody went through.
  const bye = match.status === 'bye' && match.forfeit_reason !== 'both_no_show';
  const noGame = done && (match.status !== 'completed' || match.forfeit_reason);
  const seats = tie?.fixtures || [];
  const agg = tie?.aggregate;
  const rule = tie?.tie_rule || 'goals';

  /** A crew game is a game; the team game is the one after the seats. */
  const rowName = seat => {
    if (rule === 'crew') return tt('fixture.gameN', 'Game {n}').replace('{n}', seat.slot);
    if (tie?.team_game && seat.slot > tie?.seats) return tt('fixture.teamGame', 'Team game');
    return tt('fixture.seatN', 'Seat {n}').replace('{n}', seat.slot);
  };

  // Out of the page it was opened from; inside a widget, to the widget's own
  // frame, which carries the colours the organiser chose for it.
  return createPortal(
    <div className={styles.overlay}
         onPointerDown={markScrimDown} data-scrim="" onClick={e => { if (isScrimClick(e)) onClose(); }}>
      <div className={styles.panel} role="dialog" aria-modal="true">
        <div className={styles.head}>
          <p className={styles.title}>{tt('fixture.title', 'This fixture')}</p>
          <button type="button" className={styles.close} onClick={onClose}
                  aria-label={tt('ui.close.4c1a', 'Close')}>
            <IoClose />
          </button>
        </div>

        {/* The headline. Scores only once the fixture is decided: a 0-0 shown
            before anything is played reads as a goalless draw. */}
        <div className={styles.score}>
          <span className={styles.scoreName}>{one}</span>
          <span className={styles.scoreNums}>
            {noGame && match.score_p1 === match.score_p2 ? tt('bracket.walkoverShort', 'walkover')
              : done ? `${match.score_p1} - ${match.score_p2}`
                : bye ? tt('bracket.byeShort', 'bye')
                  : match.forfeit_reason === 'both_no_show' ? tt('match.vs', 'v')
                    : tt('bracket.toPlay', 'to play')}
          </span>
          <span className={styles.scoreName}>{two}</span>
          {halfTimeLine(tt, match) && <span className={styles.halfTime}>{halfTimeLine(tt, match)}</span>}
        </div>

        {loading && <p className={styles.state}>{tt('ui.loading', 'Loading…')}</p>}

        {!loading && loadError && (
          <p className={styles.state} role="alert">
            {loadError}
            {' '}
            <button type="button" className={styles.retry} onClick={load}>
              {tt('common.tryAgain', 'Try again')}
            </button>
          </p>
        )}

        {!loading && !loadError && seats.length > 0 && (
          <>
            <p className={styles.seatsTitle}>
              {tt('fixture.seats', 'The matches inside it')}
              <InfoTip text={tt('fixture.tipSeat', 'A seat is one player against one player. The seats are added up to settle the fixture.')} />
            </p>
            <ul className={styles.seats}>
              {seats.map(seat => {
                const played = seat.status === 'completed';
                return (
                  <li key={seat.slot} className={styles.seat}>
                    <span className={styles.seatNo}>
                      {rowName(seat)}
                    </span>
                    <span className={styles.seatSide}>
                      {seat.player_1?.name || tt('fixture.empty', 'Nobody seated')}
                    </span>
                    <span className={`${styles.seatScore} ${played ? '' : styles.seatPending}`}>
                      {played ? `${seat.goals_1} - ${seat.goals_2}`
                        : tt('bracket.toPlay', 'to play')}
                    </span>
                    <span className={styles.seatSide}>
                      {seat.player_2?.name || tt('fixture.empty', 'Nobody seated')}
                    </span>
                  </li>
                );
              })}
            </ul>

            {/* The arithmetic, said out loud. The whole format turns on the
                fact that this is goals added and not matches won. */}
            {agg && (
              <p className={styles.aggregate}>
                {(rule === 'goals'
                  ? tt('fixture.aggregate', 'Added across the seats: {a} - {b}.')
                  : tt('fixture.gamesWon', 'Games won: {a} - {b}.'))
                  .replace('{a}', agg.participant_1)
                  .replace('{b}', agg.participant_2)}
                {' '}
                {rule === 'goals'
                  ? tt('fixture.aggregateNote', 'The fixture goes on goals added, not on how many matches each side won.')
                  : tt('fixture.gamesWonNote', 'The fixture goes on games won, not on goals added.')}
              </p>
            )}
          </>
        )}

        {!loading && !loadError && seats.length === 0 && (
          <p className={styles.state}>
            {bye
              ? tt('bracket.bye', 'Through without playing')
              : match.forfeit_reason === 'both_no_show'
                ? tt('bracket.neitherTurnedUp', 'Neither side turned up')
                : noGame
                  ? tt('bracket.walkover', 'Won without playing')
                  : done
                    ? tt('fixture.single', 'One match, and that is the result.')
                    : tt('fixture.notYet', 'Not played yet.')}
            {bye && <InfoTip text={tt('bracket.tip.bye', 'A bye: nobody was drawn against this side, so it moves on without playing.')} />}
          </p>
        )}

        {/* When it is on, for anybody watching: the same time the players
            see, in the reader's own zone with the zone named. */}
        {!done && match?.status === 'scheduled' && match?.scheduled_at && (
          <p className={styles.state}>
            {tt('fixture.startsAt', 'Starts {time}.').replace('{time}', formatWithZone(match.scheduled_at))}
          </p>
        )}
        {/* Where, beside when: the grid opens this and not the match room, so
            a player reading the grid needs the station here too (walk, 25 Oct). */}
        {!done && (match?.station || match?.wave) && (
          <p className={styles.state}>
            {[match.station, match.wave].filter(Boolean).join(', ')}
          </p>
        )}
      </div>
    </div>,
    document.querySelector('[data-vent-embed]') || document.body,
  );
}
