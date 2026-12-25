'use client';

// A game house's own places (inbox 757): its stations, and the system that may
// keep them for it. Under "Played here", which lists the tournaments.

import { useT } from '@/i18n/LanguageProvider';
import useHouse from './useHouse';
import HouseStations from './HouseStations';
import ConnectSystem from './ConnectSystem';
import styles from '../manage-organization.module.css';

export default function OrgHousePanel({ orgRef, token }) {
  const tt = useT();
  const { house, problem, busy, load, send } = useHouse(orgRef, token);

  if (!house) {
    return <section className={styles.panel} aria-busy={!problem}>
        <div className={styles.panelHeader}>
          <h2 className={styles.panelTitle}>{tt('stations.title', 'Stations')}</h2>
        </div>
        {problem ? <div className={styles.runsProblem} role="alert">
              <p className={styles.bioText}>{problem}</p>
              <button type="button" className={styles.miniBtn} onClick={() => load()}>
                {tt('orgRuns.tryAgain', 'Try again')}
              </button>
            </div>
          : <ul className={styles.teamList} aria-label={tt('orgRuns.loading', 'Loading')}>
              {[0, 1].map(i => <li key={i} className={`${styles.teamRow} ${styles.runSkeleton}`} />)}
            </ul>}
      </section>;
  }

  return <>
      <HouseStations house={house} busy={busy} send={send} />
      {(house.may_connect || house.system) && <ConnectSystem house={house} busy={busy} send={send} />}
    </>;
}
