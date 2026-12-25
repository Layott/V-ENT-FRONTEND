'use client';
/**
 * "Played at a game house" (inbox 753): the game houses on V-ENT whose people
 * may set which station each match of this tournament is played on, inside the
 * stations panel. The API decides who may see it and which can be picked.
 */
import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { formatDate } from '@/lib/datetime';
import { call, GrantRows } from './VenueShows';
import styles from './venue-shows.module.css';

export default function GameHouses({ tournamentRef, token }) {
  const tt = useT();
  const [card, setCard] = useState(null);
  const [failed, setFailed] = useState(false);
  const [picked, setPicked] = useState('');
  const [asking, setAsking] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const base = `/tournament/${encodeURIComponent(tournamentRef || '')}/houses/`;

  const load = useCallback(async () => {
    setFailed(false);
    setError('');
    try {
      const { ok, data } = await call(base, token);
      if (ok) setCard(data.data);
      else if (data?.code !== 'TOURNAMENT_NOT_FOUND') {
        setError(apiMessage(tt, data, 'gameHouses.loadFailed', 'The game houses could not be loaded.'));
        setFailed(true);
      }
    } catch {
      setError(tt('gameHouses.loadFailed', 'The game houses could not be loaded.'));
      setFailed(true);
    }
    // tt is read for the words only; asking again when it changes would refetch for nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, token]);

  useEffect(() => { if (token && tournamentRef) load(); }, [load, token, tournamentRef]);

  const send = async (path, body, key, fallback) => {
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
            {tt('gameHouses.intro', 'Its people can set which station each match is played on, from their own account. They cannot change results, entries or anything else.')}
          </p>
          <GrantRows
            grants={card.rows.map(r => ({ ...r, partner: r.house }))}
            empty={card.houses.length === 0
              ? tt('gameHouses.noneOnVent', 'No game house is on V-ENT yet. A game house makes an organisation and picks "Game house" as what it is.')
              : tt('gameHouses.none', 'Not played at a game house yet.')}
            describe={(row) => [row.house.location,
              tt('gameHouses.since', 'Added on {date}.').replace('{date}', formatDate(row.added_at))].filter(Boolean).join(' · ')}
            sure={(row) => tt('gameHouses.sure', 'Take it back? The people at {name} stop being able to set stations at once.')
              .replace('{name}', () => row.house.name)}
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
                {busy ? tt('venueShows.saving', 'Saving...') : tt('gameHouses.add', 'Play it there')}
              </button>
            </div>}
          {error && <p className={styles.error} role="alert">{error}</p>}
        </>}
    </section>
  );
}
