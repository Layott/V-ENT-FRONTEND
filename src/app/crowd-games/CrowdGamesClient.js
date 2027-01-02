'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import OverlayShell from '@/app/overlays/OverlayShell';
import ErrorState from '@/components/error-state/ErrorState';
import NeedsAccount from '@/components/needs-account/NeedsAccount';
import Demo from '@/components/crowd/host/Demo';
import { Problem, statusWord, useAction } from '@/components/crowd/host/ui';
import styles from '@/components/crowd/host/host.module.css';
import { KIND_WORDS, kindName } from '@/components/crowd/words';
import { crowd } from '@/lib/crowd/api';
import { formatDate, formatNumber } from '@/lib/datetime';
import { useViewer } from '@/lib/gating';
import useLiveData from '@/lib/useLiveData';
import { useT } from '@/i18n/LanguageProvider';

export default function CrowdGamesClient({ event, tournament }) {
  const tt = useT();
  const viewer = useViewer();
  const catalogue = useLiveData(({ signal }) => crowd('catalogue/', { token: viewer.token, signal }),
    [viewer.token], { interval: 60000, enabled: !viewer.loading });
  const closed = catalogue.data && !catalogue.data.switches.games && !catalogue.data.open;

  return (
    <OverlayShell>
      <h1 className={styles.title}>{tt('crowd.page.title', 'Crowd games')}</h1>
      <p className={styles.lede}>
        {tt('crowd.page.lede', 'Games your audience plays on their phones while your stream or venue screen shows what happens. They scan a code or type it, pick a name and play. No app to install.')}
      </p>

      <Demo />

      <section className={styles.panel} aria-labelledby="crowd-seven">
        <h2 id="crowd-seven" className={styles.h2}>{tt('crowd.page.games', 'Seven games')}</h2>
        <dl className={styles.games}>
          {Object.keys(KIND_WORDS).map((kind) => (
            <div key={kind} className={styles.inner}>
              <dt className={styles.strong}>{kindName(tt, kind)}</dt>
              <dd className={styles.muted}>{tt(...KIND_WORDS[kind].how)}</dd>
            </div>
          ))}
        </dl>
      </section>

      <section className={styles.panel} aria-labelledby="crowd-mine">
        <h2 id="crowd-mine" className={styles.h2}>
          {event || tournament
            ? tt('crowd.page.showsHere', 'Game shows here')
            : tt('crowd.page.yourShows', 'Your game shows')}
        </h2>
        {closed && <p className={styles.empty}>{tt('crowd.page.closed', 'Crowd games are not open yet.')}</p>}
        {catalogue.error && <ErrorState message={catalogue.error} onRetry={catalogue.refresh} compact />}
        {/* Signed out and switched off: only the sentence above. */}
        {catalogue.data && !viewer.loading && (viewer.signedIn || !closed) && (
          <NeedsAccount action={tt('crowd.page.action', 'make a game show')}>
            <Shows viewer={viewer} event={event} tournament={tournament} canMake={!closed} />
          </NeedsAccount>
        )}
      </section>
    </OverlayShell>
  );
}

function Shows({ viewer, event, tournament, canMake }) {
  const tt = useT();
  const router = useRouter();
  const [name, setName] = useState('');
  const { busy, problem, run } = useAction();
  const query = event ? `?event=${encodeURIComponent(event)}`
    : tournament ? `?tournament=${encodeURIComponent(tournament)}` : '';
  const list = useLiveData(async ({ signal }) => {
    try {
      return await crowd(`shows/${query}`, { token: viewer.token, signal });
    } catch (err) {
      if (err?.code === 'CROWD_NOT_YOURS') return { notYours: true, shows: [] };
      throw err;
    }
  }, [viewer.token, query]);
  if (list.data?.notYours) {
    return <p className={styles.empty}>{tt('crowd.page.notYours', 'Only the people who run this can make its game shows.')}</p>;
  }

  const make = (e) => {
    e.preventDefault();
    run(async () => {
      const made = await crowd('shows/', {
        token: viewer.token,
        body: { name: name.trim(), ...(event ? { event } : {}), ...(tournament ? { tournament } : {}) },
      });
      router.push(`/crowd-games/${made.slug}/manage`);
    });
  };

  return (
    <>
      {canMake && (!query || list.data) && (
        <form className={styles.row} onSubmit={make}>
          <input className={styles.input} value={name} maxLength={120} required
            aria-label={tt('crowd.page.showName', 'Name of the show')}
            placeholder={tt('crowd.page.showName', 'Name of the show')}
            onChange={(e) => setName(e.target.value)} />
          <button type="submit" className={styles.goldBtn} disabled={busy || !name.trim()}>
            {busy ? tt('crowd.host.saving', 'Saving...') : tt('crowd.page.make', 'Make a show')}
          </button>
        </form>
      )}
      <Problem text={problem} />
      {list.loading && !list.data && <p className={styles.muted}>{tt('crowd.page.loading', 'Loading your shows...')}</p>}
      {list.error && !list.data && <ErrorState message={list.error} onRetry={list.refresh} compact />}
      {list.data?.shows.length === 0 && <p className={styles.empty}>{tt('crowd.page.none', 'No game shows yet.')}</p>}
      {list.data?.shows.map((show) => (
        <Link key={show.slug} href={`/crowd-games/${show.slug}/manage`} className={styles.showRow}>
          <span className={styles.strong}>{show.name}</span>
          <span className={show.status === 'live' ? styles.goldTag : styles.tag}>{statusWord(tt, show.status)}</span>
          <span className={styles.muted}>
            {tt('crowd.page.counts', 'Games: {g}. Players: {p}. Made {date}.')
              .replace('{g}', formatNumber(show.games)).replace('{p}', formatNumber(show.players))
              .replace('{date}', formatDate(show.created_at))}
          </span>
        </Link>
      ))}
    </>
  );
}
