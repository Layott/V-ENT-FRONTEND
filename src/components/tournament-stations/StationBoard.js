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
  // Staff controls are drawn only for a resolved, signed-in session that the
  // server says may record results; a stranger sees the schedule only.
  const signedIn = status === 'authenticated';
  const [board, setBoard] = useState(null);
  const [problem, setProblem] = useState('');
  const [loading, setLoading] = useState(true);
  const [openMatch, setOpenMatch] = useState(null);
  // The live score (B7): the moderator's taps are the match's own score, which
  // the broadcast reads. Recording the result later is the same numbers.
  const [sending, setSending] = useState(false);
  const [pens, setPens] = useState({});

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

  const sendLive = async (m, body) => {
    setSending(true);
    try {
      const res = await fetch(`${API}/tournament/match/${m.match_id}/live/`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok || data.status !== 'success') {
        setProblem(apiMessage(tt, data, 'station.couldNotScore', 'The score did not change.'));
        return;
      }
      setProblem('');
      await load({ quiet: true });
    } catch {
      setProblem(tt('api.networkProblem', 'The network is not answering. Try again.'));
    } finally {
      setSending(false);
    }
  };

  const bump = (m, side, delta) => {
    const s1 = Math.max(0, (m.score_p1 ?? 0) + (side === 1 ? delta : 0));
    const s2 = Math.max(0, (m.score_p2 ?? 0) + (side === 2 ? delta : 0));
    sendLive(m, { score_p1: s1, score_p2: s2 });
  };

  const savePens = (m) => {
    const p = pens[m.match_id] || {};
    sendLive(m, {
      score_p1: m.score_p1 ?? 0, score_p2: m.score_p2 ?? 0,
      penalties_p1: Number(p.a || 0), penalties_p2: Number(p.b || 0),
    });
  };

  const liveControls = (m) => (
    <div className={styles.live}>
      <div className={styles.liveSide}>
        <button type="button" className={styles.quiet} disabled={sending || !(m.score_p1 > 0)}
                aria-label={tt('station.minusFor', 'One less for {name}').replace('{name}', side(m.participant_1, tt))}
                onClick={() => bump(m, 1, -1)}>-1</button>
        <button type="button" className={styles.primary} disabled={sending}
                aria-label={tt('station.goalFor', 'Goal for {name}').replace('{name}', side(m.participant_1, tt))}
                onClick={() => bump(m, 1, 1)}>+1</button>
      </div>
      <div className={`${styles.liveSide} ${styles.liveSideRight}`}>
        <button type="button" className={styles.primary} disabled={sending}
                aria-label={tt('station.goalFor', 'Goal for {name}').replace('{name}', side(m.participant_2, tt))}
                onClick={() => bump(m, 2, 1)}>+1</button>
        <button type="button" className={styles.quiet} disabled={sending || !(m.score_p2 > 0)}
                aria-label={tt('station.minusFor', 'One less for {name}').replace('{name}', side(m.participant_2, tt))}
                onClick={() => bump(m, 2, -1)}>-1</button>
      </div>
      {(m.score_p1 ?? 0) === (m.score_p2 ?? 0) && !pens[m.match_id]?.open && m.penalties_p1 == null && (
        <div className={styles.pensRow}>
          <button type="button" className={styles.quiet} disabled={sending}
                  onClick={() => setPens({ ...pens, [m.match_id]: { ...(pens[m.match_id] || {}), open: true } })}>
            {tt('station.wentToPens', 'Went to penalties')}
          </button>
        </div>
      )}
      {(m.score_p1 ?? 0) === (m.score_p2 ?? 0) && (pens[m.match_id]?.open || m.penalties_p1 != null) && (
        <div className={styles.pensRow}>
          <span className={styles.pensLabel}>{tt('station.shootout', 'Penalties')}</span>
          <input className={styles.pensInput} inputMode="numeric" maxLength={2}
                 aria-label={tt('station.pensFor', 'Penalties scored by {name}').replace('{name}', side(m.participant_1, tt))}
                 value={pens[m.match_id]?.a ?? (m.penalties_p1 ?? '')}
                 onChange={e => setPens({ ...pens, [m.match_id]: { ...(pens[m.match_id] || {}), a: e.target.value.replace(/\D/g, '') } })} />
          <span className={styles.pensDash}>:</span>
          <input className={styles.pensInput} inputMode="numeric" maxLength={2}
                 aria-label={tt('station.pensFor', 'Penalties scored by {name}').replace('{name}', side(m.participant_2, tt))}
                 value={pens[m.match_id]?.b ?? (m.penalties_p2 ?? '')}
                 onChange={e => setPens({ ...pens, [m.match_id]: { ...(pens[m.match_id] || {}), b: e.target.value.replace(/\D/g, '') } })} />
          <button type="button" className={styles.quiet} disabled={sending} onClick={() => savePens(m)}>
            {tt('station.savePens', 'Save penalties')}
          </button>
        </div>
      )}
    </div>
  );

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
        {signedIn && board?.may_record && kind !== 'done' &&
          <span className={styles.actions}>
            {kind === 'next' && m.participant_1 && m.participant_2 &&
              <button type="button" className={styles.quiet} disabled={sending}
                      onClick={() => sendLive(m, { score_p1: 0, score_p2: 0 })}>
                {tt('station.start', 'Start')}
              </button>}
            <button type="button" className={kind === 'now' ? styles.primary : styles.quiet}
                    onClick={() => setOpenMatch(m.match_id)}>
              {kind === 'now' ? tt('station.enterResult', 'Enter the result') : tt('station.open', 'Open')}
            </button>
          </span>}
      </div>
      {kind === 'now' && signedIn && board?.may_record && liveControls(m)}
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
