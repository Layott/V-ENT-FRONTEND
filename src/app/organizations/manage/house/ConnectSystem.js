'use client';

// The house's own software, connected to this organisation. Only the owner or
// an admin may connect or disconnect (`may_connect`, the server's answer).

import Link from 'next/link';
import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { formatDate } from '@/lib/datetime';
import styles from '../manage-organization.module.css';
import own from './house.module.css';

export default function ConnectSystem({ house, busy, send }) {
  const tt = useT();
  const [picked, setPicked] = useState('');
  const [asking, setAsking] = useState(false);
  const [problem, setProblem] = useState('');
  const system = house.system;
  const systems = house.systems || [];

  const connect = async () => {
    setProblem('');
    const failed = await send('POST', 'connect/', { system: picked }, 'orgHouse.connectFailed', 'That system could not be connected.');
    if (failed) setProblem(failed);
    else setPicked('');
  };
  const disconnect = async () => {
    setProblem('');
    const failed = await send('POST', 'disconnect/', {}, 'orgHouse.disconnectFailed', 'That system could not be disconnected.');
    if (failed) setProblem(failed);
    else setAsking(false);
  };

  return <section className={styles.panel}>
      <div className={styles.panelHeader}>
        <h2 className={styles.panelTitle}>{tt('orgHouse.connectTitle', 'Connect your system')}</h2>
      </div>

      {system ? <div className={`${styles.teamRow} ${styles.runRow}`}>
            <div className={styles.teamMeta}>
              <span className={`${styles.teamName} ${own.wrap}`}>{system.name}</span>
              <span className={styles.teamSub}>
                {tt('orgHouse.connectedSince', 'Connected since {date}.').replace('{date}', () => formatDate(system.connected_at))}
              </span>
            </div>
            {house.may_connect && (asking ? <div className={styles.runActions}>
                <span className={styles.runNote} role="alert">
                  {tt('orgHouse.disconnectAsk', 'Disconnect {name}? The list stays and you can change it by hand again.')
                    .replace('{name}', () => system.name)}
                </span>
                <button type="button" className={`${styles.miniBtn} ${styles.miniBtnDanger} ${own.tap}`} disabled={busy} onClick={disconnect}>
                  {tt('orgHouse.disconnectYes', 'Yes, disconnect')}
                </button>
                <button type="button" className={`${styles.miniBtn} ${own.tap}`} disabled={busy} onClick={() => setAsking(false)}>
                  {tt('venueShows.keep', 'Keep it')}
                </button>
              </div> : <button type="button" className={`${styles.miniBtn} ${own.tap}`} disabled={busy}
                              onClick={() => { setAsking(true); setProblem(''); }}>
                {tt('orgHouse.disconnect', 'Disconnect')}
              </button>)}
          </div>
        : <>
            <p className={styles.bioText}>
              {tt('orgHouse.connectIntro', 'It keeps your station list, sees the brackets of tournaments played here and sets their stations. What it sends replaces the list typed here.')}
            </p>
            {systems.length === 0
              ? <p className={styles.bioText}>
                  {tt('orgHouse.noSystems', 'No system can be connected yet. A software maker applies for one on the')}{' '}
                  <Link href="/partners" className={own.link}>{tt('orgHouse.partnersPage', 'partners page')}</Link>.
                </p>
              : <div className={own.form}>
                  <label className={styles.formField}>
                    <span className={styles.formLabel}>{tt('orgHouse.system', 'System')}</span>
                    <select className={`${styles.formInput} ${own.tap}`} value={picked} onChange={(e) => setPicked(e.target.value)}>
                      <option value="">{tt('orgHouse.pickSystem', 'Choose your system')}</option>
                      {systems.map(s => <option key={s.slug} value={s.slug}>{s.name}</option>)}
                    </select>
                  </label>
                  <button type="button" className={`${styles.primaryBtn} ${own.tap} ${own.start}`} disabled={busy || !picked} onClick={connect}>
                    {tt('orgHouse.connect', 'Connect')}
                  </button>
                </div>}
          </>}
      {problem && <p className={own.error} role="alert">{problem}</p>}
    </section>;
}
