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

  // Accept, or leave/decline: both answer the whole list.
  const answer = async (row, what) => {
    setBusy(true);
    setProblem('');
    try {
      const { ok, data } = await call(`${base}${row.ref}/${what}/`, token, {});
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

  // Requests waiting for an answer sit above what is already accepted.
  const ordered = rows && [...rows.filter(r => r.state === 'asked'), ...rows.filter(r => r.state !== 'asked')];
  const askedBy = (row) => row.asked_by?.username || row.asked_by;

  return <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>
          {tt('orgHosts.title', 'Played here')}
          {rows && <span className={styles.countPill}>{rows.length}</span>}
        </h2>
      </div>
      <p className={styles.bioText}>
        {tt('orgHosts.intro', 'Organisers ask to play a tournament at {org}. Accept it, then set which station each match is on.')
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
            {ordered.map(row => { const waiting = row.state === 'asked'; return <li key={row.ref} className={`${styles.teamRow} ${styles.runRow}`}>
                <div className={styles.teamMeta}>
                  <span className={styles.teamName}>{row.tournament.title}</span>
                  <span className={`${styles.teamSub} ${styles.runSub}`}>
                    {waiting && <span className={styles.runChip}>{tt('orgHosts.asked', 'Waiting for your answer')}</span>}
                    {row.tournament.game && <span>{row.tournament.game}</span>}
                    {row.tournament.start_date && <span>{formatDateTime(row.tournament.start_date)}</span>}
                    {waiting && askedBy(row) && <span>{tt('orgHosts.askedBy', 'Asked by @{name}').replace('{name}', () => askedBy(row))}</span>}
                  </span>
                </div>
                <div className={styles.runActions}>
                  {asking === row.ref ? <>
                      <span className={styles.runNote} role="alert">
                        {waiting ? tt('orgHosts.declineSure', 'Decline it? The organiser is told.')
                          : tt('orgHosts.sure', 'Stop hosting it? You can no longer set its stations.')}
                      </span>
                      <button type="button" className={`${styles.miniBtn} ${styles.miniBtnDanger}`} disabled={busy} onClick={() => answer(row, 'leave')}>
                        {waiting ? tt('orgHosts.declineYes', 'Yes, decline') : tt('orgHosts.sureYes', 'Yes, stop')}
                      </button>
                      <button type="button" className={styles.miniBtn} disabled={busy} onClick={() => setAsking('')}>
                        {tt('venueShows.keep', 'Keep it')}
                      </button>
                    </> : waiting ? <>
                      <button type="button" className={styles.miniBtn} disabled={busy} onClick={() => setAsking(row.ref)}>
                        {tt('orgHosts.decline', 'Decline')}
                      </button>
                      <button type="button" className={styles.primaryBtn} disabled={busy} onClick={() => answer(row, 'accept')}>
                        {tt('orgHosts.accept', 'Accept')}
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
              </li>; })}
          </ul>}
    </section>;
}
