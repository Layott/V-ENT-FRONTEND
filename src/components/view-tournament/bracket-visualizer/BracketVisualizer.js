'use client';

// Seeing the shape of a tournament, whatever shape it is, stage by stage.
//
// A tournament can now run in stages (groups, then Swiss, then a double
// elimination playoff), and each stage owns its own matches. So this reads one
// stage at a time, with a chip per stage, and draws it the way its format
// reads best:
//
//   groups       a table per group, then that group's fixtures
//   a table      (league, Swiss) the standings, then the matchdays
//   a knockout   the winners' bracket, then the losers' bracket and the grand
//                final as their own sections when the format has them. The old
//                drawing merged a double elimination's losers rounds into the
//                winners rounds, because the payload dropped which side a
//                match was on.
//
// Each reader sees what they can act on: the two sides of a match, and staff,
// open it in the match room (check in, the room code, report or record the
// result); everybody else gets the public fixture view. A reader who plays in
// this tournament sees their next match at the top.
//
// Public. A bracket is the most shareable thing a tournament produces, and
// putting it behind a sign-in is how a competition stays invisible.

import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { LuLayoutGrid, LuNetwork } from 'react-icons/lu';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { useAutoRefresh } from '@/lib/useLiveData';
import FixtureDetail from './FixtureDetail';
import FormatDecision from './FormatDecision';
import { titleOf } from '@/lib/formatDecision';
import MatchRoom from '../match-room/MatchRoom';
import BattleRoyaleBoard from '../battle-royale/BattleRoyaleBoard';
import Link from 'next/link';
import StageGraph from '@/components/stage-graph/StageGraph';
import { feedFrom, feedSentence } from '@/lib/feedWords';
import { formatWithZone } from '@/lib/datetime';
import { pathWithFeeds, stageState } from '@/lib/stageGraph';
import { formatDayShort, formatTime } from '@/lib/datetime';
import { formatLabel, stageName } from '@/lib/formatLabel';
import { matchName } from '@/lib/matchName';
import { halfTimeLine } from '@/lib/halfTime';
import { slotLabel, slotOf } from '@/lib/slotLabel';
import { bracketLayout, lastRoundKind } from '@/lib/bracketTree';
import InfoTip from '@/components/info-tip/InfoTip';
import styles from './bracket-visualizer.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

const TABLE_FORMATS = new Set(['round_robin', 'ladder', 'aggregate_2v2', 'swiss', 'league', 'league_phase']);
const OPEN = ['scheduled', 'in_progress', 'pending_opponent_confirm'];

const norm = format => String(format || '').trim().toLowerCase().replace(/[\s-]+/g, '_');
const isTable = format => TABLE_FORMATS.has(norm(format)) || norm(format) === 'swiss_system';
const groupLetter = n => String.fromCharCode(64 + Number(n || 1));
const DECIDED = ['completed', 'walkover_p1', 'walkover_p2'];
const isSwiss = format => ['swiss', 'swiss_system'].includes(norm(format));
const nameOf = side => side?.name || null;

// A person's @username beside their full name (CEO, 27 September 2026:
// "both"). Nothing for a team, which has one name, or when the two match.
const handleOf = side => (side?.handle && side.handle !== side.name ? `@${side.handle}` : null);

/** One fixture, drawn the same way everywhere so nothing looks like two things. */
const Fixture = ({ match, tt, onOpen, mine, format }) => {
  const one = nameOf(match.participant_1);
  const two = nameOf(match.participant_2);
  const decided = DECIDED.includes(match.status);
  const late = match.status === 'scheduled' && match.scheduled_at
    && new Date(match.scheduled_at).getTime() < Date.now();
  const winner = match.winner_registration_id;
  const pens = match.penalties_p1 != null && match.penalties_p2 != null;

  // An empty seat says where its player comes from ("Winner of Round 1,
  // match 2"), read from the match's slots (P1a), and only falls back to "To
  // be decided" when nothing is known yet.
  const side = (label, score, pen, regId, handle, n) => (
    <div className={`${styles.side} ${decided && winner && winner === regId ? styles.sideWon : ''}`}>
      <span className={styles.sideName}>
        {label || <span className={styles.tbd}>
          {slotLabel(tt, slotOf(match, n), format) || tt('bracket.tbd', 'To be decided')}
        </span>}
        {label && handle && <span className={styles.handle}>{handle}</span>}
      </span>
      <span className={styles.sideScore}>
        {decided ? score : ''}
        {decided && pens ? <span className={styles.pen}>({pen})</span> : null}
      </span>
    </div>
  );

  return (
    <button type="button" data-fixture="" className={`${styles.fixture} ${mine ? styles.fixtureMine : ''}`}
            onClick={() => onOpen && onOpen(match)}
            aria-label={`${one || '?'} v ${two || '?'}`}>
      {side(one, match.score_p1, match.penalties_p1, match.participant_1?.registration_id, handleOf(match.participant_1), 1)}
      {side(two, match.score_p2, match.penalties_p2, match.participant_2?.registration_id, handleOf(match.participant_2), 2)}
      {halfTimeLine(tt, match) && <span className={styles.fixtureNote}>{halfTimeLine(tt, match)}</span>}
      {match.loser_place && !match.winner_place && (
        <span className={styles.fixtureNote}>
          {tt('bracket.loserPlace', 'The loser finishes in place {n}').replace('{n}', match.loser_place)}
        </span>
      )}
      {match.winner_place && match.loser_place && match.winner_place > 1 && (
        <span className={styles.fixtureNote}>
          {matchName(tt, match, format)}
        </span>
      )}
      {match.qualifies && !decided && (
        <span className={styles.fixtureNote}>{tt('bracket.winnerGoesThrough', 'The winner goes through')}</span>
      )}
      {match.status === 'scheduled' && match.scheduled_at && (
        <span className={styles.fixtureNote}>
          {(late ? tt('bracket.wasDue', 'Was due {time}, not played yet') : tt('bracket.startsAt', 'Starts {time}'))
            .replace('{time}', () => `${formatDayShort(match.scheduled_at)}, ${formatTime(match.scheduled_at)}`)}
        </span>
      )}
      {(match.station || match.wave) && (
        <span className={styles.fixtureNote}>
          {[match.station, match.wave].filter(Boolean).join(', ')}
        </span>
      )}
      {(match.status === 'bye' || match.forfeit_reason || (decided && !winner)
        || match.status === 'disputed' || match.status === 'pending_opponent_confirm') && (
        <span className={styles.fixtureNote}>
          {match.forfeit_reason === 'both_no_show' ? tt('bracket.neitherTurnedUp', 'Neither side turned up')
            : match.status === 'bye' ? tt('bracket.bye', 'Through without playing')
            : match.status === 'disputed' ? tt('bracket.disputed', 'Disputed')
              : match.status === 'pending_opponent_confirm' ? tt('bracket.pending', 'Waiting to be confirmed')
                : match.forfeit_reason === 'no_show' ? tt('bracket.noShow', 'Won by forfeit, no show')
                    : match.forfeit_reason || match.status.startsWith('walkover')
                      ? tt('bracket.walkover', 'Won without playing')
                      : tt('bracket.draw', 'Draw')}
        </span>
      )}
    </button>
  );
};

export const roundTitle = (tt, round, index, count, side, format) => {
  // The formats whose matches have names share them with the console.
  if (['stepladder', 'page_playoff', 'winner_stays_on'].includes(norm(format))) {
    return matchName(tt, {
      round: round.round, side, is_final: round.matches?.some(m => m.is_final),
    }, format);
  }
  if (side === 'grand_final') {
    // Triple elimination plays the final of the lower brackets, and its
    // replay, on this side before the grand final (P3 W2b): four columns all
    // read "Grand final" (walk, 17 October 2026).
    if (round.matches?.some(m => Number(m.loser_place) >= 3)) {
      return round.matches.every(m => (m.slots || []).length && m.slots.every(s => s.kind === 'reset'))
        ? tt('bracket.lowerFinalReplay', 'Final of the lower brackets, replay')
        : tt('bracket.lowerFinal', 'Final of the lower brackets');
    }
    return count > 1 && index === count - 1
      ? tt('bracket.grandFinalReset', 'Grand final, reset')
      : tt('bracket.grandFinal', 'Grand final');
  }
  const last = lastRoundKind(norm(format), side, index, count);
  if (last === 'winners_final') return tt('bracket.winnersFinal', 'Winners final');
  if (last === 'losers_final') return tt('bracket.losersFinal', 'Losers final');
  if (side === 'losers') return tt('bracket.losersRoundN', 'Losers round {n}').replace('{n}', round.round);
  if (index === count - 1 && round.matches?.some(m => m.is_final)) return tt('bracket.final', 'Final');
  // The last round of a stage that stops at a threshold (P3 W1): its winners
  // go through, so it is no final.
  if (round.matches?.length && round.matches.every(m => m.qualifies)) {
    return tt('bracket.qualifyingRound', 'Qualifying round');
  }
  return tt('bracket.roundN', 'Round {n}').replace('{n}', round.round);
};

/** A knockout section as a tree: each match level with the middle of the two
 *  that feed it, joined to them by a line (N17). The geometry is
 *  lib/bracketTree; the card height is measured, because a card grows with a
 *  handle or a note. */
const COL_W = 212;
const LINK_W = 28;
const HEAD_H = 36;
const ROW_GAP = 14;

const MapKnockout = ({ rounds, tt, onOpen, isMine, side, format }) => {
  const box = useRef(null);
  const [card, setCard] = useState(112);
  useLayoutEffect(() => {
    const cards = [...(box.current?.querySelectorAll('[data-fixture]') || [])];
    if (!cards.length) return undefined;
    const measure = () => {
      const tallest = Math.max(...cards.map(el => el.offsetHeight));
      if (tallest) setCard(old => (Math.abs(old - tallest) > 1 ? tallest : old));
    };
    measure();
    if (typeof ResizeObserver === 'undefined') return undefined;
    const watch = new ResizeObserver(measure);
    cards.forEach(el => watch.observe(el));
    return () => watch.disconnect();
  }, [rounds, tt]);
  const layout = useMemo(() => bracketLayout(rounds, { height: card, gap: ROW_GAP }), [rounds, card]);
  const x = col => col * (COL_W + LINK_W);
  const at = new Map(layout.nodes.map(n => [n.match.match_id, n]));
  const width = Math.max(0, x(layout.columns) - LINK_W);
  return (
    <div className={styles.mapScroller}>
      <div className={styles.tree} ref={box} style={{ width, height: layout.height + HEAD_H }}>
        {rounds.map((round, index) => (
          <p key={`${side}-${round.round}`} className={`${styles.colTitle} ${styles.treeTitle}`}
             style={{ left: x(index), maxWidth: COL_W }}>
            {roundTitle(tt, round, index, rounds.length, side, format)}
          </p>
        ))}
        {layout.links.map(link => {
          const from = at.get(link.from);
          const to = at.get(link.to);
          const y1 = HEAD_H + from.y + card / 2;
          const y2 = HEAD_H + to.y + card / 2;
          const start = x(from.col) + COL_W;
          const mid = x(to.col) - LINK_W / 2;
          return (
            <span key={`${link.from}-${link.to}`} aria-hidden="true">
              <span className={styles.link} style={{ left: start, top: y1 - 1, width: mid - start, height: 2 }} />
              <span className={styles.link} style={{ left: mid - 1, top: Math.min(y1, y2) - 1, width: 2,
                                                     height: Math.abs(y2 - y1) + 2 }} />
              <span className={styles.link} style={{ left: mid, top: y2 - 1, width: x(to.col) - mid, height: 2 }} />
            </span>
          );
        })}
        {layout.nodes.map(node => (
          <div key={node.match.match_id} className={styles.node}
               style={{ left: x(node.col), top: HEAD_H + node.y, width: COL_W, height: card }}>
            <Fixture match={node.match} tt={tt} onOpen={onOpen} mine={isMine(node.match)} format={format} />
          </div>
        ))}
      </div>
    </div>
  );
};

/** Matchdays side by side. Nothing advances out of a round, so nothing joins. */
const MapFlat = ({ rounds, tt, onOpen, isMine, format }) => (
  <div className={styles.mapScroller}>
    <div className={styles.mapRow}>
      {rounds.map(round => (
        <div key={round.round} className={styles.mapCol}>
          <p className={styles.colTitle}>
            {isSwiss(format) ? tt('bracket.roundN', 'Round {n}').replace('{n}', round.round)
              : norm(format) === 'challenge_ladder'
              ? tt('bracket.challengeN', 'Challenge {n}').replace('{n}', round.round)
              : norm(format) === 'winner_stays_on'
                ? roundTitle(tt, round, 0, 0, 'winners', format)
                : tt('bracket.matchday', 'Matchday {n}').replace('{n}', round.round)}
          </p>
          <div className={styles.mapStack} style={{ gap: '12px' }}>
            {(round.matches || []).map(match => (
              <Fixture key={match.match_id} match={match} tt={tt} onOpen={onOpen} mine={isMine(match)} format={format} />
            ))}
          </div>
        </div>
      ))}
    </div>
  </div>
);

/** Everyone against everyone, so you can see who is left to play. */
const GridCrosstab = ({ rounds, tt, onOpen }) => {
  const { names, cells } = useMemo(() => {
    const seen = new Map();
    const byPair = new Map();
    for (const round of rounds) {
      for (const match of round.matches || []) {
        const one = nameOf(match.participant_1);
        const two = nameOf(match.participant_2);
        if (!one || !two) continue;
        seen.set(one, true);
        seen.set(two, true);
        // Home and away plays each pair twice; keep both.
        const key = `${one}|${two}`;
        byPair.set(key, [...(byPair.get(key) || []), match]);
      }
    }
    return { names: [...seen.keys()], cells: byPair };
  }, [rounds]);

  if (names.length === 0) {
    return <p className={styles.empty}>
      {tt('bracket.empty', 'No fixtures yet. They appear once the organiser generates them.')}
    </p>;
  }

  const find = (row, col) => [...(cells.get(`${row}|${col}`) || []), ...(cells.get(`${col}|${row}`) || [])];

  return (
    <div className={styles.gridScroller}>
      <table className={styles.grid}>
        <thead>
          <tr>
            <th className={styles.gridCorner} />
            {names.map(name => (
              <th key={name} className={styles.gridHead}>
                <span className={styles.gridHeadText}>{name}</span>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {names.map(row => (
            <tr key={row}>
              <th className={styles.gridRowHead}>{row}</th>
              {names.map(col => {
                if (row === col) return <td key={col} className={styles.gridSelf} aria-hidden="true" />;
                const matches = find(row, col);
                if (!matches.length) {
                  return <td key={col} className={styles.gridNone}><span className={styles.gridDash}>-</span></td>;
                }
                return (
                  <td key={col} className={styles.gridCell}>
                    {matches.map(match => {
                      const rowIsOne = nameOf(match.participant_1) === row;
                      const mine = rowIsOne ? match.score_p1 : match.score_p2;
                      const theirs = rowIsOne ? match.score_p2 : match.score_p1;
                      const done = DECIDED.includes(match.status);
                      const over = match.status !== 'completed' || match.forfeit_reason;
                      return (
                        <button key={match.match_id} type="button" className={styles.gridBtn}
                                onClick={() => onOpen && onOpen(match)}
                                aria-label={`${row} v ${col}`}>
                          {done && over && mine === theirs
                            ? <span className={styles.gridToPlay}>{tt('bracket.walkoverShort', 'walkover')}</span>
                            : done
                            ? <span className={`${styles.gridScore} ${
                                mine > theirs ? styles.gridWin : mine < theirs ? styles.gridLoss : styles.gridDraw}`}>
                                {mine}-{theirs}
                              </span>
                            : <span className={styles.gridToPlay}>{tt('bracket.toPlay', 'to play')}</span>}
                        </button>
                      );
                    })}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles.gridNote}>
        {tt('bracket.gridNote', 'Read across the row: that side’s score first. A blank means the two have no fixture.')}
      </p>
    </div>
  );
};

/** A stage's table, worked out on the server from its own matches. Also drawn
 *  by the standings widget on an organiser's own website (P8). */
export const StandingsTable = ({ rows, format, advancing, tt, settled = false }) => {
  if (!rows?.length) return null;
  const swiss = norm(format) === 'swiss';
  // Formats whose table is final places decided by the matches, not a record
  // of wins and goals: a stepladder's table read P0 W0 D0 L0 on every row
  // (walk, 28 September 2026).
  const placed = ['single_elimination', 'double_elimination', 'gsl', 'bracket_groups', 'stepladder',
    'page_playoff'].includes(norm(format));
  const goingThrough = new Set(advancing || []);
  // A football Swiss can end level, and a row that reads P3 W1 L1 hides the
  // draw it counted (second bracket walk, 28 September 2026). The column shows
  // on a Swiss table as soon as anybody has drawn.
  const showDraws = !swiss || rows.some(r => Number(r.draws) > 0);
  // What split two sides level on points. The server knows (`decided_by`);
  // a table that did not say so read as wrong to the very person checking it.
  const splitBy = row => (row.played !== 0 && row.decided_by && !['points', 'rank'].includes(row.decided_by)
    ? tt('bracket.splitBy', 'Level on points; {how}')
      .replace('{how}', tt(`tiebreak.${row.decided_by}`, row.decided_by.replace(/_/g, ' ')).toLowerCase())
    : null);
  return (
    <div className={styles.tableScroller}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>#</th>
            <th className={styles.tableName}>{tt('bracket.col.name', 'Name')}</th>
            {!placed && <th title={tt('bracket.col.playedLong', 'Played')}>{tt('bracket.col.played', 'P')}</th>}
            {!placed && <th title={tt('bracket.col.winsLong', 'Won')}>{tt('bracket.col.wins', 'W')}</th>}
            {!placed && showDraws && <th title={tt('bracket.col.drawsLong', 'Drawn')}>{tt('bracket.col.draws', 'D')}</th>}
            {!placed && <th title={tt('bracket.col.lossesLong', 'Lost')}>{tt('bracket.col.losses', 'L')}</th>}
            {!placed && <th title={tt('bracket.col.gdLong', 'Goal difference')}>{tt('bracket.col.gd', 'GD')}</th>}
            {swiss && <th title={tt('bracket.col.buchholzLong', 'Strength of the opponents faced')}>{tt('bracket.col.buchholz', 'Opp')}</th>}
            {!placed && <th title={tt('bracket.col.pointsLong', 'Points')}>{tt('bracket.col.points', 'Pts')}</th>}
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.registration_id}
                className={goingThrough.has(row.registration_id) || row.status === 'qualified'
                  ? styles.rowThrough : row.status === 'eliminated' ? styles.rowOut : ''}>
              <td>{row.rank ?? '-'}</td>
              <td className={styles.tableName}>
                {row.name}
                {row.handle && row.handle !== row.name && <span className={styles.handle}>@{row.handle}</span>}
                {!placed && splitBy(row) && <span className={styles.handle}>{splitBy(row)}</span>}
              </td>
              {!placed && <td>{row.played}</td>}
              {!placed && <td>{row.wins}</td>}
              {!placed && showDraws && <td>{row.draws}</td>}
              {!placed && <td>{row.losses}</td>}
              {!placed && <td>{row.goal_difference > 0 ? `+${row.goal_difference}` : row.goal_difference}</td>}
              {swiss && <td>{row.buchholz}</td>}
              {!placed && <td className={styles.tablePts}>{row.points}</td>}
            </tr>
          ))}
        </tbody>
      </table>
      {advancing?.length > 0 && (
        <p className={styles.gridNote}>
          {settled ? tt('bracket.throughDone', 'Highlighted: went through to the next stage.')
            : tt('bracket.throughNote', 'Highlighted: going through to the next stage as things stand.')}
        </p>
      )}
    </div>
  );
};

/** Winner stays on: placed by wins, then the longest run of them. */
const StreakTable = ({ rows, tt }) => {
  if (!rows?.length) return null;
  const holder = rows.find(r => r.holder);
  const queue = rows.filter(r => r.queue_position).sort((a, b) => a.queue_position - b.queue_position);
  return <>
    {holder && (
      <p className={styles.gridNote}>
        {tt('bracket.holderNow', '{name} holds the spot.').replace('{name}', holder.name)}
        {queue.length > 0 && ' ' + tt('bracket.queueNow', 'Next in the queue: {names}.')
          .replace('{names}', queue.map(r => r.name).join(', '))}
      </p>
    )}
    <div className={styles.tableScroller}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th>#</th>
            <th className={styles.tableName}>{tt('bracket.col.name', 'Name')}</th>
            <th title={tt('bracket.col.winsLong', 'Won')}>{tt('bracket.col.wins', 'W')}</th>
            <th title={tt('bracket.col.lossesLong', 'Lost')}>{tt('bracket.col.losses', 'L')}</th>
            <th title={tt('bracket.col.streakLong', 'Longest winning streak')}>{tt('bracket.col.streak', 'Streak')}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map(row => (
            <tr key={row.registration_id} className={row.holder ? styles.rowThrough : ''}>
              <td>{row.rank ?? '-'}</td>
              <td className={styles.tableName}>
                {row.name}
                {row.holder && <span className={styles.handle}>{tt('bracket.holder', 'holding the spot')}</span>}
                {row.challenger && <span className={styles.handle}>{tt('bracket.challenger', 'challenging now')}</span>}
                {row.queue_position && <span className={styles.handle}>
                  {tt('bracket.queuedN', 'number {n} in the queue').replace('{n}', row.queue_position)}
                </span>}
              </td>
              <td>{row.wins}</td>
              <td>{row.losses}</td>
              <td className={styles.tablePts}>{row.longest_streak}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </>;
};

/** A challenge ladder (P3 W3d): a filled row per place, or on a pyramid a line
 *  of filled tiles per level. Only the places the viewer may challenge carry a
 *  button, so a stranger or a signed-out reader never sees a live control. */
const LadderBoard = ({ rows, ladder, tt, challenging, onChallenge }) => {
  const open = new Set(ladder.challengeable || []);
  const slot = (row, tile) => (
    <div key={row.registration_id}
         className={`${tile ? styles.ladderTile : styles.ladderRow} ${ladder.mine === row.registration_id ? styles.ladderMine : ''}`}>
      <span className={styles.ladderPlace}>{row.rank ?? '-'}</span>
      <span className={styles.ladderName}>
        {row.name}
        {row.handle && row.handle !== row.name && <span className={styles.handle}>@{row.handle}</span>}
        {ladder.mine === row.registration_id && <span className={styles.handle}>{tt('ladder.yourPlace', 'Your place')}</span>}
      </span>
      <span className={styles.ladderRecord}>{row.wins}-{row.losses}</span>
      {open.has(row.registration_id) && (
        <button type="button" className={styles.ladderBtn} disabled={Boolean(challenging)}
                onClick={() => onChallenge(row.registration_id)}>
          {challenging === row.registration_id
            ? tt('ladder.challenging', 'Challenging…')
            : tt('ladder.challenge', 'Challenge')}
        </button>
      )}
    </div>
  );
  if (ladder.shape === 'pyramid') {
    const levels = [...new Set(rows.map(r => Number(r.level) || 1))].sort((a, b) => a - b);
    return levels.map(level => (
      <div key={level} className={styles.ladderLevel}>
        <p className={styles.ladderLevelTitle}>{tt('ladder.level', 'Level {n}').replace('{n}', level)}</p>
        <div className={styles.ladderTiles}>
          {rows.filter(r => (Number(r.level) || 1) === level).map(row => slot(row, true))}
        </div>
      </div>
    ));
  }
  return <div className={styles.ladderList}>{rows.map(row => slot(row, false))}</div>;
};

/** The matches below first place, one section per range of places. */
const PlacementSections = ({ rounds, tt, onOpen, isMine, format }) => {
  const ranges = new Map();
  for (const round of rounds) {
    for (const match of round.matches || []) {
      const key = (match.places || []).join('-') || 'x';
      if (!ranges.has(key)) ranges.set(key, { places: match.places, rounds: new Map() });
      const bucket = ranges.get(key).rounds;
      if (!bucket.has(round.round)) bucket.set(round.round, { ...round, matches: [] });
      bucket.get(round.round).matches.push(match);
    }
  }
  const ordered = [...ranges.values()].sort((a, b) => (a.places?.[0] || 0) - (b.places?.[0] || 0));
  return ordered.map(range => (
    <div key={(range.places || []).join('-')}>
      <p className={styles.sectionTitle}>
        {range.places
          ? tt(range.places[1] - range.places[0] === 1 ? 'bracket.placesAandB' : 'bracket.placesAtoB',
               range.places[1] - range.places[0] === 1 ? 'Places {a} and {b}' : 'Places {a} to {b}')
            .replace('{a}', range.places[0]).replace('{b}', range.places[1])
          : tt('bracket.placementMatches', 'Placement matches')}
      </p>
      <MapKnockout rounds={[...range.rounds.values()].sort((a, b) => a.round - b.round)} tt={tt}
                   onOpen={onOpen} isMine={isMine} side="placement" format={format} />
    </div>
  ));
};

// `path` false where the page already draws the stage picture itself (the
// organiser's console, whose planner sits above this): two copies of one
// picture on one screen (walk, 17 October 2026).
/**
 * Who a feed sent, once it has sent them (build list B12, inbox 608-11:
 * "organizers should be able to do this and in much detail also"). The line
 * above says "places 1 to 8 go to Division 2"; this says which eight, with
 * the place each earned, on both pages: the one they left and the one they
 * joined. A knockout shares its places, so two read place 3 and four place 5.
 */
function FeedNames({ feed, tt }) {
  const sent = (feed.qualifiers || []).filter(q => q.status === 'confirmed');
  if (!feed.fired_at || sent.length === 0) return null;
  return (
    <ul className={styles.feedNames} aria-label={tt('feeds.whoWent', 'Who it sent')}>
      {sent.map(q => (
        <li key={q.registration_id} className={styles.feedName}>
          <span>{q.name}</span>
          {q.source_place != null && (
            <span className={styles.feedPlace}>
              {tt('feeds.placeN', 'Place {n}').replace('{n}', q.source_place)}
            </span>
          )}
        </li>
      ))}
    </ul>
  );
}

export default function BracketVisualizer({ tournamentId, token = null, tournamentRef = null,
                                           onChanged = null, path: showPath = true,
                                           myStrip = true, tables = true }) {
  const tt = useT();
  const [data, setData] = useState(null);
  const [stageId, setStageId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [view, setView] = useState(null);
  const [openFixture, setOpenFixture] = useState(null);
  const [challenging, setChallenging] = useState(null);
  const [challengeProblem, setChallengeProblem] = useState('');

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!tournamentId) { setLoading(false); return; }
    if (!quiet) setError('');
    try {
      const query = stageId ? `?stage=${encodeURIComponent(stageId)}` : '';
      const res = await fetch(`${API}/tournament/get-tournament-brackets/${tournamentId}/${query}`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        setData(body.data);
        setError('');
      } else if (!quiet) {
        setError(apiMessage(tt, body, 'bracket.failed', 'Could not load the fixtures.'));
      }
    } catch {
      if (!quiet) {
        setError(tt('api.NETWORK_UNREACHABLE',
          'Could not reach the server. Check the connection and try again.'));
      }
    } finally {
      setLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournamentId, token, stageId]);

  useEffect(() => { load(); }, [load]);
  // Results arrive while people watch. Quiet, so a refresh never flashes the
  // loading state over somebody reading.
  useAutoRefresh(() => load({ quiet: true }));

  const format = data?.bracket_type;
  const table = isTable(format);

  useEffect(() => {
    if (data && view === null) setView(table && !isSwiss(format) ? 'grid' : 'map');
  }, [data, view, table, format]);

  const mineIds = useMemo(() => new Set(data?.you?.registration_ids || []), [data]);
  const isMine = useCallback(match => mineIds.has(match.participant_1?.registration_id)
    || mineIds.has(match.participant_2?.registration_id), [mineIds]);
  const canRecord = Boolean(data?.you?.can_record);

  const rounds = useMemo(() => data?.rounds || [], [data]);
  // A result waiting to be confirmed comes first: it is the one thing a
  // player has to act on now, and it sat behind an unplayed earlier match.
  const myNext = useMemo(() => {
    const mine = rounds.flatMap(round => round.matches || [])
      .filter(m => isMine(m) && OPEN.includes(m.status) && m.participant_1 && m.participant_2);
    return mine.find(m => m.status === 'pending_opponent_confirm') || mine[0] || null;
  }, [rounds, isMine]);

  // The Path view (P1f): the stages as boxes joined by their lines, with who
  // went through each, above the bracket of the stage picked. Read again when
  // a stage changes state, which is when somebody is sent on. If it cannot be
  // read, the stage buttons below stay as the way to pick a stage.
  const [path, setPath] = useState(null);
  // Feeds to and from other tournaments (P2): "Top 4 go to Nigeria Finals".
  const [feedRows, setFeedRows] = useState(null);
  const [declining, setDeclining] = useState(null);
  const [declineProblem, setDeclineProblem] = useState('');
  const [declineBusy, setDeclineBusy] = useState(false);
  const stagesKey = (data?.stages || []).map(s => `${s.id}:${s.status}:${s.drawn}`).join('|');
  useEffect(() => {
    if (!showPath || (data?.stages || []).length < 1) return undefined;
    let gone = false;
    (async () => {
      try {
        const res = await fetch(`${API}/tournament/${tournamentRef || tournamentId}/stages/`);
        const body = await res.json().catch(() => ({}));
        if (!gone && res.ok && body.status === 'success') setPath(body.data);
        const fed = await fetch(`${API}/tournament/${tournamentRef || tournamentId}/feeds/`);
        const fedBody = await fed.json().catch(() => ({}));
        if (!gone && fed.ok && fedBody.status === 'success') setFeedRows(fedBody.data);
      } catch { /* the stage buttons remain */ }
    })();
    return () => { gone = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stagesKey, tournamentRef, tournamentId]);

  // The Path view across tournaments (P2): a feed's other end is drawn as a
  // box of its own ("Lagos Qualifier: League"), joined by the feed's line;
  // pressing it opens that tournament. The Path widget draws the same graph.
  const graph = pathWithFeeds(path, feedRows, tt);
  const pickInPath = id => {
    const ext = graph.external.find(x => x.id === id);
    if (ext) { window.location.assign(ext.href); return; }
    setStageId(id);
    setView(null);
  };

  if (loading) return <p className={styles.state}>{tt('ui.loading', 'Loading…')}</p>;
  if (error) {
    return <div className={styles.state}>
      <p>{error}</p>
      <button type="button" className={styles.retry} onClick={() => { setLoading(true); load(); }}>
        {tt('ui.retry.9f5c', 'Retry')}
      </button>
    </div>;
  }
  if (!data) return null;

  const stages = data.stages || [];
  const battleRoyale = norm(format) === 'battle_royale';
  const streak = norm(format) === 'winner_stays_on';
  const ladderFormat = norm(format) === 'challenge_ladder';
  const current = view || (table && !isSwiss(format) ? 'grid' : 'map');
  const stageAt = stages.findIndex(s => s.id === data.stage_id);
  const settled = stages[stageAt]?.status === 'complete';
  // One plain sentence behind the word, for the formats whose name says nothing.
  const formatTip = isSwiss(format)
    ? tt('bracket.tip.swiss', 'Swiss: a set number of rounds, and each round you meet somebody on the same score as you.')
    : norm(format) === 'gsl'
      ? tt('bracket.tip.gsl', 'GSL: a group of four where two wins send you through and two losses send you out.')
      : norm(format) === 'stepladder'
        ? tt('bracket.tip.stepladder', 'Stepladder: the lowest seeds play first, and each winner climbs to meet the next one up.')
        : null;

  // Sections: one per group, or per side of a knockout, in playing order.
  const groups = [...new Set(rounds.map(r => r.group_number).filter(Boolean))];
  // Groups that are knockouts, GSL and bracket groups (P3 W1), not tables.
  const knockoutGroups = ['gsl', 'bracket_groups'].includes(norm(format));
  // A custom bracket's parts (P3 W2): one section per branch, in the order
  // they first appear, each round holding only that branch's matches.
  const branches = norm(format) === 'custom_bracket'
    ? [...new Set(rounds.flatMap(r => (r.matches || []).map(m => m.branch || '')))] : [];
  const roundsOf = branch => rounds
    .map(r => ({ ...r, matches: (r.matches || []).filter(m => (m.branch || '') === branch) }))
    .filter(r => r.matches.length);
  const bySide = side => rounds.filter(r => (r.bracket_side || 'winners') === side);
  const hasLosers = bySide('losers').length > 0;
  const standings = data.standings || [];

  const openMatch = match => setOpenFixture(match);

  // A challenge is made as the signed-in viewer, and the server decides whether
  // it may be. A made one reloads the bracket, which carries the new match.
  const challenge = async targetId => {
    setChallenging(targetId);
    setChallengeProblem('');
    try {
      const res = await fetch(`${API}/tournament/${tournamentRef || tournamentId}/stages/${data.stage_id}/challenge/`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        body: JSON.stringify({ target_registration_id: targetId }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') load({ quiet: true });
      else setChallengeProblem(apiMessage(tt, body, 'ladder.challengeFailed', 'The challenge was not made.'));
    } catch {
      setChallengeProblem(tt('api.NETWORK_UNREACHABLE', 'Could not reach the server. Check the connection and try again.'));
    } finally {
      setChallenging(null);
    }
  };
  const roomFor = openFixture && (canRecord || isMine(openFixture))
    && openFixture.participant_1 && openFixture.participant_2;

  const fixtures = list => (current === 'map' || !table
    ? (table
      ? <MapFlat rounds={list} tt={tt} onOpen={openMatch} isMine={isMine} format={format} />
      : <MapKnockout rounds={list} tt={tt} onOpen={openMatch} isMine={isMine} side="winners" />)
    : <GridCrosstab rounds={list} tt={tt} onOpen={openMatch} />);

  return (
    <div className={styles.wrap}>
      {showPath && graph.stages.length > 1 && (path?.stages || []).length > 0 ? (
        <section className={styles.path} aria-label={tt('stages.graph.pathLabel', 'The path through this tournament')}>
          <p className={styles.pathTitle}>{tt('stages.graph.pathTitle', 'How this tournament runs')}</p>
          <StageGraph stages={graph.stages} lines={graph.lines} selected={data.stage_id} showState
                      onPick={pickInPath} />
        </section>
      ) : stages.length > 1 && (
        <div className={styles.stageChips} role="group"
             aria-label={tt('bracket.stagesLabel', 'Stages of this tournament')}>
          {stages.map(stage => (
            <button key={stage.id} type="button"
                    className={`${styles.stageChip} ${data.stage_id === stage.id ? styles.stageChipOn : ''}`}
                    aria-pressed={data.stage_id === stage.id}
                    onClick={() => { setStageId(stage.id); setView(null); }}>
              <span>{titleOf(tt, stage)}</span>
              <span className={styles.stageChipState}>
                {stageState(tt, stage)}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* How the selected stage's format is decided, or how it was (P4c). Keyed
          on the formats, so the page reads it again once a stage is settled. */}
      {data.stage_id && stages.length > 0 && (
        <FormatDecision key={`${data.stage_id}:${stages.map(s => s.format).join('|')}`}
                        tournamentRef={tournamentRef || tournamentId} stageId={data.stage_id}
                        entrant={mineIds.size > 0} />
      )}

      {showPath && ((feedRows?.incoming || []).length > 0 || (feedRows?.outgoing || []).length > 0) && (
        <section className={styles.feeds} aria-label={tt('feeds.publicLabel', 'Places shared with other tournaments')}>
          {(feedRows.incoming || []).map(feed => (
            <div key={`in-${feed.id}`}>
              <p className={styles.feedLine}>
                <span className={styles.feedKind}>{tt('feeds.comesFrom', 'Comes from')}</span>{' '}
                <Link href={feedFrom(feed).href} className={styles.feedLink}>
                  {feedSentence(tt, feed, 'in')}
                </Link>
              </p>
              <FeedNames feed={feed} tt={tt} />
            </div>
          ))}
          {/* A qualifier's own place: when they qualified and until when they
              may turn it down (P2b). Only their own, only while it is open. */}
          {(feedRows.incoming || []).flatMap(feed => (feed.qualifiers || [])
            .filter(q => mineIds.has(q.registration_id) && q.status === 'confirmed'
              && q.decline_until && new Date(q.decline_until) > new Date())
            .map(q => (
              <div key={`mine-${q.registration_id}`} className={styles.feedMine}>
                <p className={styles.feedLine}>
                  {tt('feeds.youQualified', 'You qualified from {tournament}, place {place}. If you cannot play, decline before {date}.')
                    .replace('{tournament}', feedFrom(feed).title).replace('{place}', q.source_place ?? '')
                    .replace('{date}', formatWithZone(q.decline_until))}
                </p>
                {declining === q.registration_id ? (
                  <button type="button" className={styles.retry} disabled={declineBusy} onClick={async () => {
                    setDeclineBusy(true);
                    setDeclineProblem('');
                    try {
                      const res = await fetch(`${API}/tournament/${tournamentRef || tournamentId}/qualifiers/${q.registration_id}/decline/`, {
                        method: 'POST', headers: token ? { Authorization: `Bearer ${token}` } : {},
                      });
                      const body = await res.json().catch(() => ({}));
                      if (res.ok && body.status === 'success') {
                        setDeclining(null);
                        const again = await fetch(`${API}/tournament/${tournamentRef || tournamentId}/feeds/`);
                        const againBody = await again.json().catch(() => ({}));
                        if (again.ok && againBody.status === 'success') setFeedRows(againBody.data);
                        load({ quiet: true });
                        return;
                      }
                      setDeclineProblem(apiMessage(tt, body, 'feeds.declineFailed', 'The place was not declined.'));
                    } catch {
                      setDeclineProblem(tt('api.NETWORK_UNREACHABLE', 'Could not reach the server. Check the connection and try again.'));
                    } finally {
                      setDeclineBusy(false);
                    }
                  }}>
                    {tt('feeds.declineSure', 'Yes, decline it')}
                  </button>
                ) : (
                  <button type="button" className={styles.retry} onClick={() => setDeclining(q.registration_id)}>
                    {tt('feeds.decline', 'Decline this place')}
                  </button>
                )}
                {declineProblem && declining === q.registration_id && <p className={styles.state}>{declineProblem}</p>}
              </div>
            )))}
          {(feedRows.outgoing || []).map(feed => (
            <div key={`out-${feed.id}`}>
              <p className={styles.feedLine}>
                <span className={styles.feedKind}>{tt('feeds.goesTo', 'Goes to')}</span>{' '}
                <Link href={`/tournaments/${feed.target.tournament.slug}?tab=bracket`} className={styles.feedLink}>
                  {feedSentence(tt, feed, 'out', { labelled: true })}
                </Link>
              </p>
              <FeedNames feed={feed} tt={tt} />
            </div>
          ))}
        </section>
      )}

      {battleRoyale && (
        <BattleRoyaleBoard key={data.stage_id || 'br'} tournamentRef={tournamentRef || tournamentId}
                           stageId={data.stage_id} token={token} />
      )}

      {myStrip && !battleRoyale && myNext && (
        <button type="button" className={styles.myNext} onClick={() => openMatch(myNext)}>
          <span className={styles.myNextLabel}>{tt('bracket.yourMatch', 'Your match')}</span>
          <span className={styles.myNextVs}>
            {nameOf(myNext.participant_1)} v {nameOf(myNext.participant_2)}
          </span>
          <span className={styles.myNextGo}>
            {myNext.status === 'pending_opponent_confirm'
              ? tt('bracket.yourMatchConfirm', 'A result is waiting. Open it')
              : tt('bracket.yourMatchSee', 'Open it for the time, the room and the result')}
          </span>
        </button>
      )}

      {/* A ladder starts with no matches at all: every match is made by a
          challenge, so "no fixtures yet" here hid the only buttons that make
          one (walk, 25 October 2026). */}
      {battleRoyale ? null : rounds.length === 0 && !ladderFormat ? (
        <p className={styles.state}>
          {stageAt > 0 && !stages[stageAt].drawn
            ? tt('bracket.stageNotDrawn', 'This stage is drawn when the one before it finishes.')
            : tt('bracket.empty', 'No fixtures yet. They appear once the organiser generates them.')}
        </p>
      ) : <>
        <div className={styles.head}>
          <div>
            {/* In the reader's language; the server's label is English. */}
            <p className={styles.formatName}>
              {formatLabel(tt, format, data.format_label || format)}
              {formatTip && <InfoTip text={formatTip} />}
            </p>
            <p className={styles.formatHint}>
              {/* How THIS format runs, in the words the wizard used for it: a
                  page playoff carried the knockout sentence (walk, 28 September 2026). */}
              {ladderFormat
                ? tt('bracket.ladderHint', 'Everybody holds a place. Challenge somebody a few places above, win, and you swap places.')
                : isSwiss(format)
                ? tt('bracket.swissHint', 'You meet somebody on the same score each round. Nobody is knocked out, so the table decides it.')
                : norm(format) === 'gsl'
                ? tt('bracket.gslHint', 'Four to a group. Win twice to go through first. Lose once and you can still go through second. Two of each group go through, third and fourth are out.')
                : table
                ? tt('bracket.flatHint', 'Every entrant meets the others. Nobody is knocked out, so the table decides it.')
                : norm(format) === 'stepladder'
                  ? tt('format.stepladderBlurb', 'The lowest seeds play first and each winner climbs to meet the next seed up. The top seed waits in the final.')
                  : norm(format) === 'page_playoff'
                    ? tt('format.pageBlurb', 'Four sides. First plays second for a place in the final; third plays fourth to stay alive; the loser of the first meets the winner of the second for the other place in the final.')
                    : norm(format) === 'winner_stays_on'
                      ? tt('bracket.wsoHint', 'The winner keeps playing the next challenger in the queue until everybody has had a go, or somebody reaches the winning streak the organiser set.')
                      : tt('bracket.knockoutHint', 'The winner of each match moves along the line to the next one.')}
            </p>
          </div>
          {table && !groups.length && (
            <div className={styles.switch} role="group"
                 aria-label={tt('bracket.viewLabel', 'How to show the fixtures')}>
              <button type="button"
                      className={`${styles.switchBtn} ${current === 'map' ? styles.switchOn : ''}`}
                      onClick={() => setView('map')} aria-pressed={current === 'map'}>
                <LuNetwork aria-hidden="true" />
                {tt('bracket.viewMap', 'Map')}
              </button>
              <button type="button"
                      className={`${styles.switchBtn} ${current === 'grid' ? styles.switchOn : ''}`}
                      onClick={() => setView('grid')} aria-pressed={current === 'grid'}>
                <LuLayoutGrid aria-hidden="true" />
                {tt('bracket.viewGrid', 'Grid')}
              </button>
            </div>
          )}
        </div>

        {groups.length > 0 ? groups.map(g => (
          <section key={g} className={styles.section}>
            <p className={styles.sectionTitle}>{tt('bracket.groupN', 'Group {g}').replace('{g}', groupLetter(g))}</p>
            <StandingsTable rows={standings.filter(r => r.group === g)} format={format}
                            advancing={data.advancing} tt={tt} settled={settled} />
            {knockoutGroups && rounds.some(r => r.group_number === g && r.bracket_side === 'losers') ? <>
              {/* A bracket group drawn as a double elimination (P3 W1, and
                  GSL since): its winners bracket, then its losers bracket. */}
              <p className={styles.sectionTitle}>{tt('bracket.winnersBracket', 'Winners bracket')}</p>
              <MapKnockout rounds={rounds.filter(r => r.group_number === g && r.bracket_side === 'winners')}
                           tt={tt} onOpen={openMatch} isMine={isMine} side="winners" format={format} />
              <p className={styles.sectionTitle}>{tt('bracket.losersBracket', 'Losers bracket')}</p>
              <MapKnockout rounds={rounds.filter(r => r.group_number === g && r.bracket_side === 'losers')}
                           tt={tt} onOpen={openMatch} isMine={isMine} side="losers" format={format} />
            </> : knockoutGroups
              ? <MapKnockout rounds={rounds.filter(r => r.group_number === g)} tt={tt}
                             onOpen={openMatch} isMine={isMine}
                             side={norm(format) === 'gsl' ? 'gsl' : 'winners'} format={format} />
              : <MapFlat rounds={rounds.filter(r => r.group_number === g)} tt={tt}
                         onOpen={openMatch} isMine={isMine} format={format} />}
          </section>
        )) : branches.length > 1 ? branches.map(branch => (
          <section key={branch || 'main'} className={styles.section}>
            <p className={styles.sectionTitle}>
              {branch ? tt(`bracket.branch.${branch}`, branch) : tt('bracket.branchMain', 'Main draw')}
            </p>
            {['winners', 'losers', 'placement', 'grand_final'].map(side => {
              const list = roundsOf(branch).filter(r => (r.bracket_side || 'winners') === side);
              return list.length ? (
                // Placement rounds are titled as rounds: drawn as "losers",
                // West of a compass draw read "Losers round 2" (walk, 17
                // October 2026).
                <MapKnockout key={side} rounds={list} tt={tt} onOpen={openMatch} isMine={isMine}
                             side={side} format={format} />
              ) : null;
            })}
          </section>
        )) : ladderFormat ? (
          <>
            <LadderBoard rows={standings} ladder={data.ladder || {}} tt={tt}
                         challenging={challenging} onChallenge={challenge} />
            {challengeProblem && <p className={styles.state}>{challengeProblem}</p>}
            {data.ladder?.closed && <p className={styles.gridNote}>{tt('ladder.closed', 'This ladder has closed.')}</p>}
            {rounds.length > 0 && <MapFlat rounds={rounds} tt={tt} onOpen={openMatch} isMine={isMine} format={format} />}
          </>
        ) : table ? (
          <>
            {tables && <StandingsTable rows={standings} format={format} advancing={data.advancing} tt={tt}
                                       settled={settled} />}
            {fixtures(rounds)}
          </>
        ) : streak ? (
          <>
            <StreakTable rows={standings} tt={tt} />
            <MapFlat rounds={rounds} tt={tt} onOpen={openMatch} isMine={isMine} format={format} />
          </>
        ) : (
          <>
            {hasLosers && <p className={styles.sectionTitle}>
              {norm(format) === 'page_playoff'
                ? tt('bracket.pageTopPath', 'The top two')
                : tt('bracket.winnersBracket', 'Winners bracket')}
            </p>}
            <MapKnockout rounds={bySide('winners')} tt={tt} onOpen={openMatch} isMine={isMine}
                         side={norm(format) === 'single_elimination' || norm(format) === 'double_elimination' ? 'winners' : 'flat'}
                         format={format} />
            {hasLosers && <>
              <p className={styles.sectionTitle}>
                {norm(format) === 'page_playoff'
                  ? tt('bracket.pageBottomPath', 'The bottom two, and the second chance')
                  : tt('bracket.losersBracket', 'Losers bracket')}
              </p>
              <MapKnockout rounds={bySide('losers')} tt={tt} onOpen={openMatch} isMine={isMine} side="losers" format={format} />
            </>}
            {bySide('placement').length > 0 && (
              <PlacementSections rounds={bySide('placement')} tt={tt} onOpen={openMatch}
                                 isMine={isMine} format={format} />
            )}
            {bySide('grand_final').length > 0 && <>
              <p className={styles.sectionTitle}>{tt('bracket.grandFinal', 'Grand final')}</p>
              <MapKnockout rounds={bySide('grand_final')} tt={tt} onOpen={openMatch} isMine={isMine}
                           side="grand_final" format={format} />
            </>}
            {standings.some(r => r.rank) && (<>
              <p className={styles.sectionTitle}>{tt('bracket.finalPlaces', 'Final places')}</p>
              <StandingsTable rows={standings.filter(r => r.rank)} format={format} tt={tt} />
            </>)}
          </>
        )}
      </>}

      {openFixture && (roomFor
        ? <MatchRoom matchId={openFixture.match_id} tournamentRef={tournamentRef || tournamentId}
                     token={token} canRecord={canRecord}
                     onClose={() => setOpenFixture(null)}
                     onChanged={() => { load({ quiet: true }); if (onChanged) onChanged(); }} />
        : <FixtureDetail match={openFixture} format={format} onClose={() => setOpenFixture(null)} />)}
    </div>
  );
}
