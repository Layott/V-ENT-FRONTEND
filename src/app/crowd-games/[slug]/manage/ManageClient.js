'use client';

// Set-up and live control of one show. The server's host answer is the one
// source: every press returns it and it replaces what is on screen.
import { useEffect, useRef, useState } from 'react';
import OverlayShell from '@/app/overlays/OverlayShell';
import BackLink from '@/components/back-link/BackLink';
import ErrorState from '@/components/error-state/ErrorState';
import NeedsAccount from '@/components/needs-account/NeedsAccount';
import RunTab from '@/components/crowd/host/RunTab';
import GamesTab from '@/components/crowd/host/GamesTab';
import PlayersTab from '@/components/crowd/host/PlayersTab';
import SettingsTab from '@/components/crowd/host/SettingsTab';
import MoneyTab from '@/components/crowd/host/MoneyTab';
import { Chips, statusWord } from '@/components/crowd/host/ui';
import styles from '@/components/crowd/host/host.module.css';
import { crowd, showPath } from '@/lib/crowd/api';
import { useViewer } from '@/lib/gating';
import useLiveData from '@/lib/useLiveData';
import { useT } from '@/i18n/LanguageProvider';

export default function ManageClient({ slug }) {
  const tt = useT();
  const viewer = useViewer();

  return (
    <OverlayShell>
      <BackLink href="/crowd-games">{tt('crowd.page.title', 'Crowd games')}</BackLink>
      <NeedsAccount action={tt('crowd.host.action', 'run a game show')}>
        <Manage slug={slug} token={viewer.token} />
      </NeedsAccount>
    </OverlayShell>
  );
}

function Manage({ slug: first, token }) {
  const tt = useT();
  const [slug, setSlug] = useState(first);
  // The tab lives in the address, so a new name or a card trip comes back to it.
  const [tab, setTabState] = useState(() => (typeof window !== 'undefined'
    && new URLSearchParams(window.location.search).get('tab')) || 'run');
  const opened = useRef(new Set());
  const setTab = (next) => {
    setTabState(next);
    const url = new URL(window.location.href);
    url.searchParams.set('tab', next);
    window.history.replaceState(window.history.state, '', url);
  };
  const [every, setEvery] = useState(15000);
  const [gone, setGone] = useState(false);
  const show = useLiveData(async ({ signal }) => {
    try {
      return await crowd(showPath(slug, 'manage/'), { token, signal });
    } catch (err) {
      if (err.code === 'CROWD_NO_SHOW') setGone(true);
      throw err;
    }
  }, [slug, token], { interval: every, maxInterval: every === 1000 ? 1000 : 60000, enabled: Boolean(token) });
  const catalogue = useLiveData(({ signal }) => crowd('catalogue/', { token, signal }),
    [token], { interval: 60000, enabled: Boolean(token) });
  const { data } = show;

  // A running show is watched every second; one being set up is not.
  useEffect(() => { setEvery(data?.status === 'live' ? 1000 : 15000); }, [data?.status]);
  // A new name is a new address.
  useEffect(() => {
    if (!data?.slug || data.slug === slug) return;
    // Swapped in place: a page change would lose what is typed in other tabs.
    window.history.replaceState(window.history.state, '', `/crowd-games/${data.slug}/manage${window.location.search}`);
    setSlug(data.slug);
  }, [data?.slug, slug]);

  if (!data && gone) {
    return (
      <>
        <h1 className={styles.title}>{tt('crowd.host.noShow', 'There is no show here for you to run')}</h1>
        <p className={styles.muted}>{tt('crowd.host.noShowWhat', 'The address may be wrong, or this account does not run the show. Sign in with the account that made it, or ask its host.')}</p>
      </>
    );
  }
  if (!data) {
    return show.error
      ? <ErrorState message={show.error} onRetry={show.refresh} />
      : <p className={styles.muted}>{tt('crowd.host.loading', 'Loading the show...')}</p>;
  }

  const c = catalogue.data;
  const paid = Boolean(c && (c.switches.paid || c.open_paid));
  const draws = Boolean(c && (c.switches.draws || c.open_draws));
  const money = data.money || {};
  const hasMoney = money.fee_vc > 0 || money.held_vc > 0 || data.games.some((g) => g.prizes?.length);
  const ctx = { slug: data.slug, token, data, apply: show.setData, refresh: show.refresh, catalogue: c, paid, draws, openTab: setTab };
  const tabs = [
    ['run', tt('crowd.host.tabRun', 'Run')],
    ['games', tt('crowd.host.tabGames', 'Games')],
    ['players', tt('crowd.host.tabPlayers', 'Players')],
    ['settings', tt('crowd.host.tabSettings', 'Settings')],
    ...(paid || draws || hasMoney ? [['money', tt('crowd.host.tabMoney', 'Money')]] : []),
  ];

  // Once opened, a tab with typing in it stays, hidden, and stops asking.
  opened.current.add(tab);
  const kept = (name, Part) => opened.current.has(name) && (
    <div className={tab === name ? styles.column : styles.gone}>
      <Part {...ctx} active={tab === name} />
    </div>
  );

  return (
    <>
      <div className={styles.head}>
        <h1 className={styles.title}>{data.name}</h1>
        <span className={data.status === 'live' ? styles.goldTag : styles.tag}>{statusWord(tt, data.status)}</span>
      </div>
      <Chips value={tab} options={tabs} onChange={setTab} label={tt('crowd.host.tabs', 'Parts of this show')} />
      <div className={styles.wrap}>
        {tab === 'run' && <RunTab {...ctx} />}
        {kept('games', GamesTab)}
        {tab === 'players' && <PlayersTab {...ctx} />}
        {kept('settings', SettingsTab)}
        {kept('money', MoneyTab)}
      </div>
    </>
  );
}
