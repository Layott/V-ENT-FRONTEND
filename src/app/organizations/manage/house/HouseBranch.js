'use client';

// One branch and its stations. Change and remove are drawn only when the list
// is typed here.

import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import BranchForm from './BranchForm';
import StationForm from './StationForm';
import { kindLabel, consolesLabel } from './labels';
import styles from '../manage-organization.module.css';
import own from './house.module.css';

export default function HouseBranch({ branch, readOnly, busy, send }) {
  const tt = useT();
  // 'branch', 'new', or a station ref: one form open at a time.
  const [editing, setEditing] = useState(null);
  const [removing, setRemoving] = useState(null); // 'branch' or a station ref
  const [problem, setProblem] = useState('');
  const stations = branch.stations || [];
  const path = `branches/${encodeURIComponent(branch.ref)}/`;

  const open = (what) => { setEditing(what); setRemoving(null); setProblem(''); };
  const ask = (what) => { setRemoving(what); setProblem(''); };
  const save = async (method, to, body) => {
    const failed = await send(method, to, body, 'orgHouse.saveFailed', 'That did not save.');
    if (!failed) setEditing(null);
    return failed;
  };
  const remove = async (to) => {
    setProblem('');
    const failed = await send('DELETE', to, null, 'orgHouse.removeFailed', 'That could not be removed.');
    if (failed) setProblem(failed);
    else setRemoving(null);
  };

  const sure = (name, to) => <div className={styles.runActions}>
      <span className={styles.runNote} role="alert">{tt('orgHouse.removeAsk', 'Remove {name}?').replace('{name}', () => name)}</span>
      <button type="button" className={`${styles.miniBtn} ${styles.miniBtnDanger} ${own.tap}`} disabled={busy} onClick={() => remove(to)}>
        {tt('stations.removeYes', 'Yes, remove it')}
      </button>
      <button type="button" className={`${styles.miniBtn} ${own.tap}`} disabled={busy} onClick={() => setRemoving(null)}>
        {tt('venueShows.keep', 'Keep it')}
      </button>
    </div>;

  return <div className={own.branch}>
      {editing === 'branch' && !readOnly
        ? <BranchForm branch={branch} busy={busy} onSave={(body) => save('PATCH', path, body)} onCancel={() => setEditing(null)} />
        : <div className={own.branchHead}>
            <div className={styles.teamMeta}>
              <h3 className={own.branchName}>{branch.name}</h3>
              {branch.location && <span className={styles.teamSub}>{branch.location}</span>}
            </div>
            {!readOnly && (removing === 'branch' ? sure(branch.name, path) : <div className={styles.runActions}>
                <button type="button" className={`${styles.miniBtn} ${own.tap}`} disabled={busy} onClick={() => open('branch')}>
                  {tt('stations.edit', 'Change')}
                </button>
                <button type="button" className={`${styles.miniBtn} ${own.tap}`} disabled={busy} onClick={() => ask('branch')}>
                  {tt('stations.remove', 'Remove')}
                </button>
              </div>)}
          </div>}

      {stations.length === 0
        ? <p className={styles.bioText}>{tt('orgHouse.noStations', 'No stations in this branch yet.')}</p>
        : <ul className={styles.teamList}>
            {stations.map(station => {
              const to = `stations/${encodeURIComponent(station.ref)}/`;
              if (editing === station.ref && !readOnly) {
                return <li key={station.ref}>
                    <StationForm station={station} busy={busy} onSave={(body) => save('PATCH', to, body)} onCancel={() => setEditing(null)} />
                  </li>;
              }
              return <li key={station.ref} className={`${styles.teamRow} ${styles.runRow}`}>
                  <div className={styles.teamMeta}>
                    <span className={`${styles.teamName} ${own.wrap}`}>{station.name}</span>
                    <span className={`${styles.teamSub} ${styles.runSub}`}>
                      <span>{kindLabel(tt, station.kind)}</span>
                      <span>{consolesLabel(tt, station.consoles)}</span>
                      <span>{tt('orgHouse.playersCount', 'Players: {n}').replace('{n}', () => station.players)}</span>
                      {!station.working && <span className={own.broken}>{tt('stations.outOfOrder', 'Out of order')}</span>}
                    </span>
                  </div>
                  {!readOnly && (removing === station.ref ? sure(station.name, to) : <div className={styles.runActions}>
                      <button type="button" className={`${styles.miniBtn} ${own.tap}`} disabled={busy} onClick={() => open(station.ref)}>
                        {tt('stations.edit', 'Change')}
                      </button>
                      <button type="button" className={`${styles.miniBtn} ${own.tap}`} disabled={busy} onClick={() => ask(station.ref)}>
                        {tt('stations.remove', 'Remove')}
                      </button>
                    </div>)}
                </li>;
            })}
          </ul>}

      {problem && <p className={own.error} role="alert">{problem}</p>}
      {!readOnly && (editing === 'new'
        ? <StationForm busy={busy} onSave={(body) => save('POST', `${path}stations/`, body)} onCancel={() => setEditing(null)} />
        : <button type="button" className={`${own.choice} ${own.start}`} disabled={busy} onClick={() => open('new')}>
            {tt('stations.add', 'Add a station')}
          </button>)}
    </div>;
}
