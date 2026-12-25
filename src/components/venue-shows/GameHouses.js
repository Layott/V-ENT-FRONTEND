'use client';
/**
 * "Played at a game house" (inbox 753): the game houses on V-ENT whose people
 * may set which station each match of this tournament is played on, inside the
 * stations panel. The API decides who may see it and which can be picked.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { formatDate } from '@/lib/datetime';
import { useAutoRefresh } from '@/lib/useLiveData';
import { call, GrantRows } from './VenueShows';
import HouseStationPicker from './HouseStationPicker';
import styles from './venue-shows.module.css';

// `version` changes when the tournament's stations do, which changes what is
// already added here; `onChanged` tells the panel above to read them again.
export default function GameHouses({ tournamentRef, token, version = '', onChanged }) {
  const tt = useT();
  const [card, setCard] = useState(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState('');
  const [asking, setAsking] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = `/tournament/${encodeURIComponent(tournamentRef || '')}/houses/`;
  // A refresh that left before a press must not draw over its answer.
  const turn = useRef(0);
  const seen = useRef(version);

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!quiet) setFailed(false);
    if (!quiet) setError('');
    const mine = turn.current;
    try {
      const { ok, data } = await call(base, token);
      if (mine !== turn.current) return;
      if (ok) setCard(data.data);
      else if (!quiet && data?.code !== 'TOURNAMENT_NOT_FOUND') {
        setError(apiMessage(tt, data, 'gameHouses.loadFailed', 'The game houses could not be loaded.'));
        setFailed(true);
      }
    } catch {
      if (quiet) return;
      setError(tt('gameHouses.loadFailed', 'The game houses could not be loaded.'));
      setFailed(true);
    }
    // tt is read for the words only; asking again when it changes would refetch for nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, token]);

  useEffect(() => { if (token && tournamentRef) load(); }, [load, token, tournamentRef]);
  useEffect(() => {
    if (seen.current === version) return;
    seen.current = version;
    load({ quiet: true });
  }, [version, load]);
  // The house answers from its own screen or system.
  useAutoRefresh(() => load({ quiet: true }), [base, token], { interval: 30000, enabled: !busy });

  const send = async (path, body, key, fallback) => {
    turn.current += 1;
    setBusy(true);
    setError('');
    try {
      const { ok, data } = await call(path, token, body);
      if (!ok) {
        setError(apiMessage(tt, data, key, fallback));
        return;
      }
      setCard(data.data);
      setPicked('');
      setAsking('');
      onChanged?.();
    } catch {
      setError(tt(key, fallback));
    } finally {
      setBusy(false);
    }
  };

  if (!card && !failed) return null;
  const title = tt('gameHouses.title', 'Played at a game house');
  const held = new Set((card?.rows || []).map(r => r.house.slug));
  const choices = (card?.houses || []).filter(h => !held.has(h.slug));

  return (
    <section className={styles.inner} aria-label={title}>
      <h3 className={styles.heading}>{title}</h3>
      {failed && <>
          <p className={styles.error} role="alert">{error}</p>
          <button type="button" className={styles.chip} onClick={load}>{tt('venueShows.retry', 'Try again')}</button>
        </>}
      {card && <>
          <p className={styles.hint}>
            {tt('gameHouses.intro', 'Ask a game house. Once it accepts, its people and its own system can see the bracket, show it on the screens there, and set which station each match is played on. They cannot change results, entries or anything else.')}
          </p>
          <GrantRows
            grants={card.rows.map(r => ({ ...r, partner: r.house }))}
            empty={card.houses.length === 0
              ? tt('gameHouses.noneOnVent', 'No game house is on V-ENT yet. A game house makes an organisation and picks "Game house" as what it is.')
              : tt('gameHouses.none', 'Not played at a game house yet.')}
            describe={(row) => [row.house.location,
              row.state === 'asked' ? tt('gameHouses.waiting', 'Waiting for their answer')
                : tt('gameHouses.accepted', 'Accepted on {date}.').replace('{date}', () => formatDate(row.accepted_at))]
              .filter(Boolean).join(' · ')}
            sure={(row) => (row.state === 'asked'
              ? tt('gameHouses.sureAsked', 'Withdraw the request to {name}?')
              : tt('gameHouses.sure', 'Take it back? The people at {name} stop being able to set stations at once.'))
              .replace('{name}', () => row.house.name)}
            extra={(row) => row.state === 'accepted' && <HouseStationPicker row={row} busy={busy}
              onUse={(refs) => send(`${base}${row.ref}/stations/`, { stations: refs },
                'gameHouses.useFailed', 'Those stations could not be added.')} />}
            asking={asking}
            onAsk={setAsking}
            busy={busy}
            onTakeBack={(row) => send(`${base}${row.ref}/take-back/`, {},
              'venueShows.takeBackFailed', 'That could not be taken back.')}
          />
          {choices.length > 0 && <div className={styles.give}>
              <label className={styles.field}>
                <span className={styles.label}>{tt('gameHouses.pickLabel', 'Game house')}</span>
                <select className={styles.input} value={picked} onChange={(e) => setPicked(e.target.value)}>
                  <option value="">{tt('gameHouses.pick', 'Choose a game house')}</option>
                  {choices.map(h => <option key={h.slug} value={h.slug}>{h.location ? `${h.name}, ${h.location}` : h.name}</option>)}
                </select>
              </label>
              <button type="button" className={styles.primary} disabled={busy || !picked}
                      onClick={() => send(base, { house: picked }, 'gameHouses.addFailed', 'That game house could not be added.')}>
                {busy ? tt('venueShows.saving', 'Saving...') : tt('gameHouses.add', 'Ask to play it there')}
              </button>
            </div>}
          {error && <p className={styles.error} role="alert">{error}</p>}
        </>}
    </section>
  );
}
