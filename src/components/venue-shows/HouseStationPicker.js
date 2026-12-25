'use client';

// The stations of a game house that accepted a tournament: tick the ones to
// play on (inbox 757). Added ones say so; out of order ones cannot be picked.

import { useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import styles from './venue-shows.module.css';

export default function HouseStationPicker({ row, busy, onUse }) {
  const tt = useT();
  const [picked, setPicked] = useState([]);
  const stations = row.stations || [];
  // Only what can still be added counts, so a refresh never sends a stale tick.
  const chosen = stations.filter(s => picked.includes(s.ref) && !s.added && s.working).map(s => s.ref);

  const groups = new Map();
  stations.forEach((s) => {
    const name = s.branch?.name || s.branch || '';
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(s);
  });

  const toggle = (ref) => setPicked(p => (p.includes(ref) ? p.filter(x => x !== ref) : [...p, ref]));

  return (
    <div className={styles.stations}>
      <p className={styles.label}>
        {tt('gameHouses.stationsTitle', 'Their stations')}
        {row.system ? `. ${tt('gameHouses.keptBy', '{name} keeps this list.').replace('{name}', () => row.system)}` : ''}
      </p>
      {stations.length === 0
        ? <p className={styles.hint}>{tt('gameHouses.noStations', 'They have not listed any stations yet.')}</p>
        : <>
          {[...groups].map(([branch, list]) => (
            <fieldset key={branch} className={styles.group}>
              {groups.size > 1 && <legend className={styles.name}>{branch}</legend>}
              {list.map(s => (
                <label key={s.ref} className={styles.pick}>
                  <input type="checkbox" checked={s.added || chosen.includes(s.ref)}
                         disabled={busy || s.added || !s.working} onChange={() => toggle(s.ref)} />
                  <span>{s.name}</span>
                  <span className={styles.hint}>
                    {s.consoles === 2 ? tt('stations.twoConsoles', 'Two consoles') : tt('stations.oneConsole', 'One console')}
                  </span>
                  {s.added && <span className={styles.hint}>{tt('gameHouses.added', 'Added')}</span>}
                  {!s.working && <span className={styles.error}>{tt('stations.outOfOrder', 'Out of order')}</span>}
                </label>
              ))}
            </fieldset>
          ))}
          {stations.some(s => !s.added && s.working) && <button type="button" className={`${styles.primary} ${styles.start}`} disabled={busy || chosen.length === 0}
                  onClick={() => { onUse(chosen); }}>
            {tt('gameHouses.use', 'Use these stations')}
          </button>}
        </>}
    </div>
  );
}
