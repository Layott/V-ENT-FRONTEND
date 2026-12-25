'use client';

// The house's branches and their stations. Typed here by hand, or, once a
// system is connected, read only because that system keeps them.

import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { formatDateTime } from '@/lib/datetime';
import BranchForm from './BranchForm';
import HouseBranch from './HouseBranch';
import styles from '../manage-organization.module.css';
import own from './house.module.css';

export default function HouseStations({ house, busy, send }) {
  const tt = useT();
  const [adding, setAdding] = useState(false);
  const branches = house.structure?.branches || [];
  const system = house.system;
  const readOnly = !!system;
  const total = branches.reduce((n, b) => n + (b.stations || []).length, 0);

  return <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>
          {tt('stations.title', 'Stations')}
          <span className={styles.countPill}>{total}</span>
        </h2>
        {!readOnly && !adding && <button type="button" className={`${styles.primaryBtn} ${own.tap}`} onClick={() => setAdding(true)}>
            {tt('orgHouse.addBranch', 'Add a branch')}
          </button>}
      </div>
      <p className={styles.bioText}>
        {!system ? tt('orgHouse.intro', 'The places and stations you have. An organiser picks from these once you accept their tournament.')
          : system.structure_sent_at
            ? tt('orgHouse.keptBy', '{name} keeps this list. It last sent it on {date}.')
              .replace('{name}', () => system.name).replace('{date}', () => formatDateTime(system.structure_sent_at))
            : tt('orgHouse.keptByNotYet', '{name} keeps this list. It has not sent it yet.').replace('{name}', () => system.name)}
      </p>

      {adding && !readOnly && <BranchForm busy={busy}
        onSave={async (body) => {
          const failed = await send('POST', 'branches/', body, 'orgHouse.saveFailed', 'That did not save.');
          if (!failed) setAdding(false);
          return failed;
        }}
        onCancel={() => setAdding(false)} />}

      {branches.length === 0
        ? <p className={styles.sectionEmpty}>
            {readOnly ? tt('orgHouse.noneSent', 'No stations have been sent yet.')
              : tt('orgHouse.none', 'No branches yet. Add one, then its stations.')}
          </p>
        : branches.map(branch => <HouseBranch key={branch.ref} branch={branch} readOnly={readOnly} busy={busy} send={send} />)}
    </section>;
}
