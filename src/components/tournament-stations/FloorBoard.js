'use client';

// The floor of a tournament (inbox 753): every open match and the station it is
// played on, set from one list. For whoever records its results, and for the
// people of a game house it is played at, who get this screen and nothing else.
//
// Built from the station's own desk screen: the same surfaces and the same
// sizes, made for a phone in the room. The server decides who may open it and
// which stations exist; a clash is asked about, never kept silently.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useSession } from 'next-auth/react';
import AuthHeader from '@/components/auth-header/AuthHeader';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { signInHref } from '@/lib/gating';
import { formatDateTime } from '@/lib/datetime';
import { useAutoRefresh } from '@/lib/useLiveData';
import MatchStart from '@/components/match-start/MatchStart';
import { call } from '@/components/venue-shows/VenueShows';
import styles from './station-board.module.css';

export default function FloorBoard({ tournamentRef }) {
  const tt = useT();
  const { data: session, status } = useSession();
  const token = session?.user?.sessionToken || null;
  const [board, setBoard] = useState(null);
  const [problem, setProblem] = useState('');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(null); // match id being saved
  // What a press was answered with, beside the match it was about.
  const [asked, setAsked] = useState(null); // {match, station, clashes} or {match, text}
  const [onlyWaiting, setOnlyWaiting] = useState(false);
  const base = `/tournament/${encodeURIComponent(tournamentRef)}/floor/`;
  // A refresh that left before a press must not draw over its answer.
  const turn = useRef(0);

  const load = useCallback(async ({ quiet = false } = {}) => {
    const mine = turn.current;
    try {
      const { ok, data } = await call(base, token);
      if (mine !== turn.current) return;
      if (ok) {
        setBoard(data.data);
        setProblem('');
      } else if (!quiet || data?.code === 'TOURNAMENT_NOT_FOUND') {
        // Taken back while the screen was open: nothing here may be set any more.
        if (data?.code === 'TOURNAMENT_NOT_FOUND') setBoard(null);
        setProblem(apiMessage(tt, data, 'floor.couldNotLoad', 'The stations could not be opened.'));
      }
    } catch {
      if (!quiet) setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [base, token, tt]);

  useEffect(() => {
    if (status === 'authenticated') load();
    else if (status === 'unauthenticated') setLoading(false);
  }, [load, status]);
  useAutoRefresh(() => load({ quiet: true }), [base, token],
    { interval: 10000, enabled: status === 'authenticated' && busy === null });

  const put = async (match, station, allowClash = false) => {
    turn.current += 1;
    setBusy(match.match_id);
    setAsked(null);
    try {
      const { ok, data } = await call(`${base}${match.match_id}/station/`, token,
        { station, allow_clash: allowClash });
      if (ok) setBoard(data.data);
      else if (data?.code === 'MATCH_CLASH') setAsked({ match: match.match_id, station, clashes: data.data?.clashes || [] });
      else {
        setAsked({ match: match.match_id, text: apiMessage(tt, data, 'floor.couldNotSet', 'The station did not change.') });
        load({ quiet: true });
      }
    } catch {
      setAsked({ match: match.match_id, text: tt('api.networkProblem', 'The network is not answering. Try again.') });
    } finally {
      setBusy(null);
    }
  };

  const clashLine = (c, i) => (
    <span key={i}>
      {c.kind === 'station'
        ? tt('floor.clashStation', 'Another match is on that station at that time.')
        : c.person
          ? tt('floor.clashPerson', '{name} is in another match at that time.').replace('{name}', () => c.person)
          : tt('floor.clashSomebody', 'Somebody in it is in another match at that time.')}
      {' '}
    </span>
  );

  const side = (name) => name || tt('station.tbd', 'To be decided');
  const matches = board?.matches || [];
  const waiting = matches.filter(m => !m.station).length;
  const shown = onlyWaiting ? matches.filter(m => !m.station) : matches;
  // What is on each station now: how the room looks at a glance.
  const on = (name) => matches.filter(m => m.station === name).length;
  const isBroken = (name) => board?.stations.some(s => s.name === name && s.working === false);
  const outOfOrder = () => tt('stations.outOfOrder', 'Out of order');

  return (
    <div className={styles.page}>
      <div className={styles.top}><AuthHeader /></div>
      <main className={styles.main}>
        {loading && <p className={styles.muted}>{tt('ui.loading', 'Loading...')}</p>}
        {!loading && status === 'unauthenticated' && <p className={styles.muted}>
            <Link className={styles.back} href={signInHref(`/tournaments/${tournamentRef}/floor`)}>
              {tt('floor.signIn', 'Sign in to set stations.')}
            </Link>
          </p>}
        {!loading && !board && problem && <>
            <p className={styles.problem} role="alert">{problem}</p>
            <div className={styles.actions}>
              <button type="button" className={styles.quiet} onClick={() => { setLoading(true); load(); }}>
                {tt('venueShows.retry', 'Try again')}
              </button>
            </div>
          </>}

        {board && <>
            <div className={styles.head}>
              <Link className={styles.back} href={`/tournaments/${board.tournament.slug}`}>
                {tt('floor.toTournament', 'Open the tournament page')}
              </Link>
              <h1 className={styles.title}>{board.tournament.title}</h1>
              <p className={styles.facts}>
                {tt('floor.sub', 'Set which station each match is played on, and start it when both sides are there. Players see it on their match.')}
              </p>
            </div>

            {board.closed && <p className={styles.note}>
                {tt(`api.${board.closed}`, 'This tournament is over, so its stations can no longer be set.')}
              </p>}

            {!board.closed && (board.stations.length === 0
              ? <p className={styles.note}>
                  {tt('floor.noStations', 'The organiser has not set up any stations for this tournament yet. Once they do, you can put matches on them here.')}
                </p>
              : <section className={styles.section} aria-labelledby="floor-stations">
                  <h2 id="floor-stations" className={styles.sectionTitle}>
                    {tt('stations.title', 'Stations')}
                    <span className={styles.count}>{board.stations.length}</span>
                  </h2>
                  <ul className={styles.stationList}>
                    {board.stations.map(s => <li key={s.slug} className={styles.stationChip}>
                        <span>{s.name}</span>
                        {s.from_house && <span className={styles.count}>{s.from_house}</span>}
                        {s.working === false && <span className={styles.broken}>{outOfOrder()}</span>}
                        {(s.working !== false || on(s.name) > 0) && <span className={styles.count}>{on(s.name) === 0 ? tt('floor.free', 'Free')
                          : tt('floor.onIt', '{n} open').replace('{n}', () => on(s.name))}</span>}
                      </li>)}
                  </ul>
                </section>)}

            {!board.closed && <section className={styles.section} aria-labelledby="floor-matches">
              <h2 id="floor-matches" className={styles.sectionTitle}>
                {tt('floor.matches', 'Open matches')}
                <span className={styles.count}>
                  {waiting === 0 ? tt('floor.allPlaced', 'All on a station')
                    : tt('floor.waiting', '{n} without a station').replace('{n}', () => waiting)}
                </span>
              </h2>
              {matches.length > 0 && <div className={styles.actions}>
                  <button type="button" className={styles.quiet} aria-pressed={onlyWaiting}
                          onClick={() => setOnlyWaiting(v => !v)}>
                    {onlyWaiting ? tt('floor.showAll', 'Show every open match') : tt('floor.showWaiting', 'Show only those without one')}
                  </button>
                </div>}
              {matches.length === 0
                ? <p className={styles.muted}>{tt('floor.noMatches', 'No match is open right now. They appear here as soon as they are drawn.')}</p>
                : shown.length === 0
                  ? <p className={styles.muted}>{tt('floor.allPlacedLong', 'Every open match is on a station.')}</p>
                  : <ul className={styles.list}>
                  {shown.map(m => <li key={m.match_id} className={`${styles.match} ${m.station ? '' : styles.matchNow}`}>
                      <div className={styles.sides}>
                        <span className={styles.side}>{side(m.participant_1_name)}</span>
                        <span className={styles.vs}>{tt('station.vs', 'vs')}</span>
                        <span className={`${styles.side} ${styles.sideRight}`}>{side(m.participant_2_name)}</span>
                      </div>
                      <div className={styles.meta}>
                        <span>{m.label}{m.scheduled_at ? ` · ${formatDateTime(m.scheduled_at)}` : ''}</span>
                        {(board.stations.length > 0 || m.station) && <select className={styles.stationPick} value={m.station || ''} disabled={busy !== null}
                                aria-label={tt('floor.stationFor', 'Station for {match}').replace('{match}', () => m.label)}
                                onChange={e => put(m, e.target.value)}>
                          <option value="">{tt('floor.none', 'No station')}</option>
                          {m.station && !board.stations.some(s => s.name === m.station)
                            && <option value={m.station}>{m.station}</option>}
                          {board.stations.map(s => <option key={s.slug} value={s.name}
                            disabled={s.working === false && s.name !== m.station}>
                            {s.working === false ? `${s.name} (${outOfOrder()})` : s.name}
                          </option>)}
                        </select>}
                      </div>
                      <MatchStart path={`${base}${m.match_id}/start/`} token={token} start={m.start}
                                  startedAt={m.started_at} name={m.label}
                                  onDone={data => { turn.current += 1; setBoard(data); }}
                                  onRefused={() => load({ quiet: true })} />
                      {m.station && isBroken(m.station) && <p className={styles.broken}>
                          {tt('floor.moveOff', '{station} is out of order. Move this match to another station.').replace('{station}', () => m.station)}
                        </p>}
                      {asked?.match === m.match_id && (asked.text
                        ? <p className={styles.problem} role="alert">{asked.text}</p>
                        : <div className={styles.problem} role="alert">
                            <p className={styles.clash}>{asked.clashes.map(clashLine)}</p>
                            <div className={styles.actions}>
                              <button type="button" className={styles.primary} disabled={busy !== null}
                                      onClick={() => put(m, asked.station, true)}>
                                {tt('floor.putAnyway', 'Put it on {station} anyway').replace('{station}', () => asked.station)}
                              </button>
                              <button type="button" className={styles.quiet} onClick={() => setAsked(null)}>
                                {tt('floor.leaveIt', 'Leave it')}
                              </button>
                            </div>
                          </div>)}
                    </li>)}
                </ul>}
            </section>}
          </>}
      </main>
    </div>
  );
}
