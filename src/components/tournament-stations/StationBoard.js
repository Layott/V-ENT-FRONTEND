'use client';

// A station's desk screen (build list B6). Kept open on the moderator's phone at
// the venue: the match being played here, what is next in the running order, and
// the latest results. Somebody who may record results opens any of them in the
// match room, which is the one place a result is entered (penalties included).
// Everybody else, a player waiting their turn included, sees the same list.
//
// It refreshes itself, because the point of the screen is that nobody has to
// press anything to see that the next match is on.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import AuthHeader from '@/components/auth-header/AuthHeader';
import MatchRoom from '@/components/view-tournament/match-room/MatchRoom';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { formatTime } from '@/lib/datetime';
import { useAutoRefresh } from '@/lib/useLiveData';
import styles from './station-board.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

function side(p, tt) {
  return p?.name || tt('station.tbd', 'To be decided');
}

export default function StationBoard({ tournamentRef, stationSlug }) {
  const tt = useT();
  const router = useRouter();
  const { data: session, status } = useSession();
  const token = session?.user?.sessionToken || null;
  const [board, setBoard] = useState(null);
  const [problem, setProblem] = useState('');
  const [loading, setLoading] = useState(true);
  const [openMatch, setOpenMatch] = useState(null);

  const load = useCallback(async ({ quiet = false } = {}) => {
    try {
      const res = await fetch(`${API}/tournament/${encodeURIComponent(tournamentRef)}/stations/${encodeURIComponent(stationSlug)}/board/`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const body = await res.json();
      if (body?.status === 'moved' && body.data?.url) {
        router.replace(body.data.url);
        return;
      }
      if (!res.ok || body.status !== 'success') {
        if (!quiet) setProblem(apiMessage(tt, body, 'station.couldNotLoad', 'This station could not be opened.'));
        return;
      }
      setBoard(body.data);
      if (!quiet) setProblem('');
    } catch {
      if (!quiet) setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      if (!quiet) setLoading(false);
    }
  }, [tournamentRef, stationSlug, token, router, tt]);

  // Decide after the session answers: a moderator's first load must carry the
  // token, or the result buttons appear only on the second refresh.
  useEffect(() => {
    if (status === 'loading') return;
    load();
  }, [load, status]);
  useAutoRefresh(() => load({ quiet: true }), [tournamentRef, stationSlug, token],
    { interval: 10000, enabled: status !== 'loading' && !openMatch });

  const row = (m, kind) => (
    <li key={m.match_id} className={`${styles.match} ${kind === 'now' ? styles.matchNow : ''}`}>
      <div className={styles.sides}>
        <span className={styles.side}>{side(m.participant_1, tt)}</span>
        {kind === 'next'
          ? <span className={styles.vs}>{tt('station.vs', 'vs')}</span>
          : <span className={styles.score}>
              {m.score_p1 ?? 0} : {m.score_p2 ?? 0}
              {(m.penalties_p1 != null || m.penalties_p2 != null) &&
                <span className={styles.pens}>
                  {tt('station.pens', '({a} : {b} on penalties)')
                    .replace('{a}', String(m.penalties_p1 ?? 0)).replace('{b}', String(m.penalties_p2 ?? 0))}
                </span>}
            </span>}
        <span className={`${styles.side} ${styles.sideRight}`}>{side(m.participant_2, tt)}</span>
      </div>
      <div className={styles.meta}>
        <span>
          {tt('station.round', 'Round {n}').replace('{n}', String(m.round_number))}
          {m.scheduled_at ? ` · ${formatTime(m.scheduled_at)}` : ''}
          {m.wave ? ` · ${m.wave}` : ''}
        </span>
        {board?.may_record && kind !== 'done' &&
          <button type="button" className={kind === 'now' ? styles.primary : styles.quiet}
                  onClick={() => setOpenMatch(m.match_id)}>
            {kind === 'now' ? tt('station.enterResult', 'Enter the result') : tt('station.open', 'Open')}
          </button>}
      </div>
    </li>
  );

  return (
    <div className={styles.page}>
      <header className={styles.top}><AuthHeader /></header>
      <main className={styles.main}>
        {loading ? <p className={styles.muted}>{tt('ui.loading', 'Loading...')}</p>
          : problem ? <p className={styles.problem} role="alert">{problem}</p>
          : board && <>
            <div className={styles.head}>
              <Link className={styles.back} href={`/tournaments/${board.tournament?.slug || tournamentRef}`}>
                {board.tournament?.title}
              </Link>
              <h1 className={styles.title}>{board.name}</h1>
              <p className={styles.facts}>
                {board.consoles === 2 ? tt('stations.twoConsoles', 'Two consoles') : tt('stations.oneConsole', 'One console')}
                {board.streamed ? ` · ${tt('stations.streamed', 'On stream')}` : ''}
                {board.moderators?.length ? ` · ${board.moderators.map(m => '@' + m.username).join(', ')}` : ''}
              </p>
              {board.note && <p className={styles.note}>{board.note}</p>}
            </div>

            <section className={styles.section} aria-labelledby="now-title">
              <h2 id="now-title" className={styles.sectionTitle}>{tt('station.now', 'Playing now')}</h2>
              {board.now.length
                ? <ul className={styles.list}>{board.now.map(m => row(m, 'now'))}</ul>
                : <p className={styles.muted}>{tt('station.nothingNow', 'Nothing is being played here right now.')}</p>}
            </section>

            <section className={styles.section} aria-labelledby="next-title">
              <h2 id="next-title" className={styles.sectionTitle}>
                {tt('station.next', 'Up next')}
                {board.waiting_count > board.next.length &&
                  <span className={styles.count}>
                    {tt('station.moreWaiting', '{n} waiting in all').replace('{n}', String(board.waiting_count))}
                  </span>}
              </h2>
              {board.next.length
                ? <ul className={styles.list}>{board.next.map(m => row(m, 'next'))}</ul>
                : <p className={styles.muted}>{tt('station.nothingNext', 'No more matches on this station yet.')}</p>}
            </section>

            {board.results.length > 0 &&
              <section className={styles.section} aria-labelledby="done-title">
                <h2 id="done-title" className={styles.sectionTitle}>{tt('station.results', 'Latest results here')}</h2>
                <ul className={styles.list}>{board.results.map(m => row(m, 'done'))}</ul>
              </section>}
          </>}
      </main>

      {openMatch && <MatchRoom matchId={openMatch} tournamentRef={tournamentRef} token={token}
                               canRecord={!!board?.may_record}
                               onClose={() => setOpenMatch(null)}
                               onChanged={() => load({ quiet: true })} />}
    </div>
  );
}
