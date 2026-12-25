'use client';

// What is played at this game house, on its console (inbox 753). Each row opens
// the floor: the one screen where the house's people set stations. Beside
// OrgRunsPanel, which lists what the organisation runs itself.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { apiMessage } from '@/lib/apiMessage';
import { useAutoRefresh } from '@/lib/useLiveData';
import { formatDateTime } from '@/lib/datetime';
import { useT } from '@/i18n/LanguageProvider';
import { call } from '@/components/venue-shows/VenueShows';
import styles from './manage-organization.module.css';

export default function OrgHostsPanel({ orgRef, orgName, token }) {
  const tt = useT();
  const [rows, setRows] = useState(null);
  const [problem, setProblem] = useState('');
  const [asking, setAsking] = useState('');
  const [busy, setBusy] = useState(false);
  const base = `/organization/${encodeURIComponent(orgRef || '')}/hosting/`;

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!orgRef || !token) return;
    try {
      const { ok, data } = await call(base, token);
      if (ok) {
        setRows(data.data.rows);
        if (!quiet) setProblem('');
      } else if (!quiet) setProblem(apiMessage(tt, data, 'api.somethingWentWrong', 'Something went wrong. Try again in a moment.'));
    } catch (err) {
      if (!quiet) setProblem(apiMessage(tt, err, 'api.somethingWentWrong', 'Something went wrong. Try again in a moment.'));
    }
  }, [orgRef, base, token, tt]);

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(() => load({ quiet: true }), [base, token], { enabled: !busy });

  const leave = async (row) => {
    setBusy(true);
    setProblem('');
    try {
      const { ok, data } = await call(`${base}${row.ref}/leave/`, token, {});
      if (ok) {
        setRows(data.data.rows);
        setAsking('');
      } else setProblem(apiMessage(tt, data, 'orgHosts.leaveFailed', 'That did not work. Try again in a moment.'));
    } catch (err) {
      setProblem(apiMessage(tt, err, 'orgHosts.leaveFailed', 'That did not work. Try again in a moment.'));
    } finally {
      setBusy(false);
    }
  };

  return <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>
          {tt('orgHosts.title', 'Played here')}
          {rows && <span className={styles.countPill}>{rows.length}</span>}
        </h2>
      </div>
      <p className={styles.bioText}>
        {tt('orgHosts.intro', 'Tournaments whose organiser says they are played at {org}. Open one to set which station each match is on.')
          .replace('{org}', () => orgName || '')}
      </p>
      {problem && <div className={styles.runsProblem} role="alert">
          <p className={styles.bioText}>{problem}</p>
          {rows === null && <button type="button" className={styles.miniBtn} onClick={() => load()}>
            {tt('orgRuns.tryAgain', 'Try again')}
          </button>}
        </div>}
      {rows === null ? !problem && <ul className={styles.teamList} aria-busy="true" aria-label={tt('orgRuns.loading', 'Loading')}>
            {[0, 1].map(i => <li key={i} className={`${styles.teamRow} ${styles.runSkeleton}`} />)}
          </ul>
        : rows.length === 0 ? <p className={styles.sectionEmpty}>
            {tt('orgHosts.none', 'Nothing yet. An organiser picks {org} on their tournament, under Manage, Stations, and it appears here.')
              .replace('{org}', () => orgName || '')}
          </p>
        : <ul className={styles.teamList}>
            {rows.map(row => <li key={row.ref} className={`${styles.teamRow} ${styles.runRow}`}>
                <div className={styles.teamMeta}>
                  <span className={styles.teamName}>{row.tournament.title}</span>
                  <span className={`${styles.teamSub} ${styles.runSub}`}>
                    {row.tournament.game && <span>{row.tournament.game}</span>}
                    {row.tournament.start_date && <span>{formatDateTime(row.tournament.start_date)}</span>}
                  </span>
                </div>
                <div className={styles.runActions}>
                  {asking === row.ref ? <>
                      <span className={styles.runNote} role="alert">{tt('orgHosts.sure', 'Stop hosting it? You can no longer set its stations.')}</span>
                      <button type="button" className={`${styles.miniBtn} ${styles.miniBtnDanger}`} disabled={busy} onClick={() => leave(row)}>
                        {tt('orgHosts.sureYes', 'Yes, stop')}
                      </button>
                      <button type="button" className={styles.miniBtn} disabled={busy} onClick={() => setAsking('')}>
                        {tt('venueShows.keep', 'Keep it')}
                      </button>
                    </> : <>
                      <button type="button" className={styles.miniBtn} onClick={() => setAsking(row.ref)}>
                        {tt('orgHosts.leave', 'Not played here')}
                      </button>
                      <Link href={`/tournaments/${row.tournament.slug}/floor`} className={styles.primaryBtn}>
                        {tt('orgHosts.open', 'Set stations')}
                      </Link>
                    </>}
                </div>
              </li>)}
          </ul>}
    </section>;
}
