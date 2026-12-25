'use client';

// Following a tournament's join link (742), and saying which of the names the
// organiser typed is you (743).
//
// The link is read BEFORE anybody is asked to sign in: somebody who follows it
// out of a group chat wants to know which tournament it is first. Only the
// buttons that do something need an account, and the API refuses the same.

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import Header from '@/components/header/Header';
import MobileHeader from '@/components/mobile-header/MobileHeader';
import Sidebar from '@/components/sidebar/Sidebar';
import BottomMenu from '@/components/bottom-menu/BottomMenu';
import BackLink from '@/components/back-link/BackLink';
import Avatar from '@/components/avatar/Avatar';
import { ventFetch } from '@/components/tournament-lib/tournamentApi';
import { formatNumber, formatWithZone } from '@/lib/datetime';
import { signInHref, useViewer } from '@/lib/gating';
import { inviteJoinPath, inviteMessage, inviteStateProblem } from '@/lib/invites';
import { useAutoRefresh } from '@/lib/useLiveData';
import { useT } from '@/i18n/LanguageProvider';
import styles from './join.module.css';

const OVER = ['completed', 'cancelled'];
// A browser timer holds no more than this.
const LONGEST_WAIT = 2147000000;

// `served` is the tournament's name as the server read it, so the page says it
// from the first moment and in its own HTML.
const JoinTournamentClient = ({ slug, code, served }) => {
  const tt = useT();
  const viewer = useViewer();
  const { token } = viewer;

  const [link, setLink] = useState(null);
  const [loading, setLoading] = useState(true);
  const [unknown, setUnknown] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [picked, setPicked] = useState(null);
  const [search, setSearch] = useState('');
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState('');

  const path = `/tournament/${encodeURIComponent(slug)}`;
  // The words change identity on most renders; the loader must not, or every
  // render would ask the server again.
  const ttRef = useRef(tt);
  ttRef.current = tt;
  const lastRef = useRef('');

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (viewer.loading) return false;
    // Whether the answer moved: a page left open asks less and less often.
    let moved = false;
    try {
      // Not ventFetch's shared GET: after a claim the answer has to be new.
      const res = await fetch(`${process.env.NEXT_PUBLIC_API_URL || ''}${path}/join/${encodeURIComponent(code)}/`, {
        headers: token ? { Authorization: `Bearer ${token}` } : {},
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok && body.status === 'success') {
        const said = JSON.stringify(body.data);
        moved = said !== lastRef.current;
        lastRef.current = said;
        setLink(body.data);
        setUnknown(false);
        setLoadError('');
      } else if (res.status === 404) {
        setLink(null);
        setUnknown(true);
      } else if (!quiet) {
        setLoadError(inviteMessage(ttRef.current, body, 'join.loadFailed', 'This link could not be checked.'));
      }
    } catch {
      if (!quiet) setLoadError(ttRef.current('api.NETWORK_UNREACHABLE', 'Could not reach the server.'));
    } finally {
      setLoading(false);
    }
    return moved;
  }, [path, code, token, viewer.loading]);
  const loadRef = useRef(load);
  loadRef.current = load;

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(() => load({ quiet: true }), [path, code]);

  // Usable the moment it opens, with nothing to press.
  const opensAt = link?.state === 'not_yet' ? link.opens_at : null;
  useEffect(() => {
    if (!opensAt) return undefined;
    let timer = null;
    const wait = () => {
      const left = new Date(opensAt).getTime() - Date.now();
      // A device clock ahead of the server's still gets there: ask every few
      // seconds once the time has passed.
      timer = setTimeout(() => {
        if (left <= LONGEST_WAIT) loadRef.current({ quiet: true });
        wait();
        // Everybody waiting on one link would ask in the same instant: spread out.
      }, left > 0 ? Math.min(left + 500 + Math.random() * 2500, LONGEST_WAIT) : 5000);
    };
    wait();
    return () => clearTimeout(timer);
  }, [opensAt]);

  const send = async (to, body, key, english) => {
    setBusy(true);
    setProblem('');
    try {
      await ventFetch(to, { method: 'POST', token, body });
      setPicked(null);
    } catch (err) {
      setPicked(null);
      setProblem(inviteMessage(tt, err, key, english));
    }
    await load({ quiet: true });
    setBusy(false);
  };

  const claim = () => send(`${path}/join/${encodeURIComponent(code)}/claim/`,
    { registration_id: picked.registration_id }, 'join.claimFailed', 'That name was not taken. Try again.');
  const takeBack = () => send(`${path}/claims/${encodeURIComponent(link.my_claim.token)}/withdraw/`,
    {}, 'join.takeBackFailed', 'That was not taken back. Try again.');

  const t = link?.tournament;
  const tournamentHref = `/tournaments/${t?.slug || slug}`;
  const registerHref = `/tournaments/${t?.slug || slug}/register?invite=${encodeURIComponent(code)}`;
  const myClaim = link?.my_claim || null;
  const slots = link?.slots || [];
  const wanted = search.trim().toLowerCase();
  const shownSlots = wanted ? slots.filter((s) => String(s.name).toLowerCase().includes(wanted)) : slots;

  const seeTournament = (main) => (
    <Link href={tournamentHref} className={main ? styles.primary : styles.secondary}>
      {tt('join.seeTournament', 'See the tournament')}
    </Link>
  );

  const step = () => {
    if (OVER.includes(t.status)) {
      return <>
        <p className={styles.message}>
          {t.status === 'cancelled'
            ? tt('join.cancelled', 'This tournament was cancelled.')
            : tt('join.finished', 'This tournament is over.')}
        </p>
        {seeTournament(true)}
      </>;
    }
    if (link.my_entry) {
      return <>
        <p className={styles.message} role="status">
          {myClaim?.status === 'approved'
            ? tt('join.claimDone', '{name} is yours. You are in.').replace('{name}', () => myClaim.name)
            : tt('join.alreadyIn', 'You are in this tournament.')}
        </p>
        {seeTournament(true)}
      </>;
    }
    if (myClaim?.status === 'pending') {
      return <>
        <p className={styles.message} role="status">
          {tt('join.waiting', 'You said you are {name}. The organiser has to accept it, and then the place is yours.')
            .replace('{name}', () => myClaim.name)}
        </p>
        <button type="button" className={styles.secondary} disabled={busy} onClick={takeBack}>
          {tt('join.takeBack', 'Take it back')}
        </button>
        {seeTournament(false)}
      </>;
    }
    const closedWords = inviteStateProblem(tt, link);
    if (closedWords) {
      return <>
        <p className={styles.message} role="status">{closedWords}</p>
        {link.state === 'not_yet' && (
          <p className={styles.muted}>{tt('join.staysOpen', 'You can leave this page open. It is ready when the time comes.')}</p>
        )}
        {seeTournament(false)}
      </>;
    }
    if (!viewer.signedIn) {
      return <>
        {link.lets_claim && link.slots_open > 0 && (
          <p className={styles.message}>
            {tt('join.namesWaiting', 'The organiser already typed some players in. If you are one of them, sign in and pick your name ({count} left).')
              .replace('{count}', formatNumber(link.slots_open))}
          </p>
        )}
        <p className={styles.muted}>{tt('join.signInBack', 'You need an account to enter. You will come straight back here.')}</p>
        <Link href={signInHref(inviteJoinPath(slug, code))} className={styles.primary}>
          {tt('join.signIn', 'Sign in or create an account')}
        </Link>
        {seeTournament(false)}
      </>;
    }
    const refused = myClaim?.status === 'refused' && (
      <p className={styles.warning}>
        {tt('join.refused', 'The organiser did not accept that you are {name}. Pick again, or register as yourself.')
          .replace('{name}', () => myClaim.name)}
      </p>
    );
    if (link.lets_claim && slots.length > 0) {
      if (picked) {
        return <>
          <h2 className={styles.subtitle}>
            {tt('join.confirmName', 'Are you {name}?').replace('{name}', () => picked.name)}
          </h2>
          <p className={styles.muted}>
            {link.approve_claims
              ? tt('join.confirmWaits', 'The organiser is asked to accept it. Once they do, this place is on your account.')
              : tt('join.confirmNow', 'This place goes on your account straight away.')}
          </p>
          <button type="button" className={styles.primary} disabled={busy} onClick={claim}>
            {tt('join.confirmYes', 'Yes, that is me')}
          </button>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => setPicked(null)}>
            {tt('join.confirmNo', 'No, go back')}
          </button>
        </>;
      }
      return <>
        {refused}
        <h2 className={styles.subtitle}>{tt('join.oneOfThese', 'Is one of these you?')}</h2>
        {slots.length > 8 && (
          <input type="search" className={styles.search} value={search}
                 aria-label={tt('join.search', 'Search the names')}
                 placeholder={tt('join.search', 'Search the names')}
                 onChange={(e) => setSearch(e.target.value)} />
        )}
        {shownSlots.length === 0
          ? <p className={styles.muted}>{tt('join.noMatch', 'No name matches that.')}</p>
          : <ul className={styles.names}>
              {shownSlots.map((slot) => (
                <li key={slot.registration_id}>
                  <button type="button" className={styles.name} disabled={busy}
                          onClick={() => { setProblem(''); setPicked(slot); }}>
                    {slot.name}
                  </button>
                </li>
              ))}
            </ul>}
        <Link href={registerHref} className={styles.secondary}>
          {tt('join.notHere', 'My name is not here')}
        </Link>
      </>;
    }
    return <>
      {refused}
      <Link href={registerHref} className={styles.primary}>{tt('join.register', 'Register')}</Link>
      {seeTournament(false)}
    </>;
  };

  return (
    <div className={styles.page}>
      <Header />
      <MobileHeader />
      <main className={styles.main}>
        <Sidebar />
        <div className={styles.content}>
          <BackLink href="/tournaments">{tt('back.toTournaments', 'Back to tournaments')}</BackLink>
          <div className={styles.card}>
            {loading && !link && <>
              {served && <h1 className={styles.title}>{served}</h1>}
              <p className={styles.muted}>{tt('ui.loading', 'Loading...')}</p>
            </>}

            {!loading && !link && unknown && <>
              <h1 className={styles.title}>{tt('join.badTitle', 'That link does not work')}</h1>
              <p className={styles.muted}>{tt('join.bad', 'Check it with whoever sent it, or ask them for a new one.')}</p>
              <Link href="/tournaments" className={styles.primary}>{tt('join.browse', 'Browse tournaments')}</Link>
            </>}

            {!loading && !link && !unknown && <>
              <h1 className={styles.title}>{tt('join.loadTitle', 'This link could not be checked')}</h1>
              <p className={styles.warning} role="alert">{loadError}</p>
              <button type="button" className={styles.primary} onClick={() => load()}>
                {tt('ui.tryAgain', 'Try again')}
              </button>
            </>}

            {link && <>
              <div className={styles.head}>
                <Avatar src={t.logo} name={t.title} size={56} rounded={false} />
                <div className={styles.headText}>
                  <h1 className={styles.title}>{t.title}</h1>
                  {t.game && <span className={styles.muted}>{t.game}</span>}
                </div>
              </div>
              <dl className={styles.facts}>
                <div>
                  <dt>{tt('join.starts', 'Starts')}</dt>
                  <dd>{formatWithZone(t.starts_at, { fallback: tt('join.noDate', 'Not set yet') })}</dd>
                </div>
                <div>
                  <dt>{tt('join.entry', 'Entry')}</dt>
                  <dd>
                    {Number(t.entry_fee_vc) > 0
                      ? tt('join.entryVc', '{n} VENT COINS').replace('{n}', formatNumber(Number(t.entry_fee_vc)))
                      : tt('register.free', 'Free')}
                  </dd>
                </div>
              </dl>
              {problem && <p className={styles.warning} role="alert">{problem}</p>}
              {viewer.loading ? <p className={styles.muted}>{tt('ui.loading', 'Loading...')}</p> : step()}
            </>}
          </div>
        </div>
      </main>
      <BottomMenu />
    </div>
  );
};

export default JoinTournamentClient;
