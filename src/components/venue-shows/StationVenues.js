'use client';
/**
 * "Venues that may set stations" (inbox 744): the partners allowed to say which
 * station each match of this tournament is played on, inside the stations panel.
 *
 * The API decides who may see it (only who manages the tournament; anybody else
 * gets a 404) and who can be picked. It draws nothing while asking, and nothing
 * until there is a partner to allow or a permission to take back.
 */
import { useCallback, useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { formatDate } from '@/lib/datetime';
import { call, GrantRows } from './VenueShows';
import styles from './venue-shows.module.css';

export default function StationVenues({ tournamentRef, token }) {
  const tt = useT();
  const [card, setCard] = useState(null);
  const [status, setStatus] = useState('loading');
  const [picked, setPicked] = useState('');
  const [asking, setAsking] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const base = `/partners/stations/tournament/${encodeURIComponent(tournamentRef || '')}/`;

  const load = useCallback(async () => {
    setStatus('loading');
    setError('');
    try {
      const { ok, data } = await call(base, token);
      if (ok) {
        setCard(data.data);
        setStatus('ready');
      } else if (data?.code === 'TOURNAMENT_NOT_FOUND') {
        setStatus('hidden');
      } else {
        setError(apiMessage(tt, data, 'stationVenues.loadFailed', 'The venues could not be loaded.'));
        setStatus('failed');
      }
    } catch {
      setError(tt('stationVenues.loadFailed', 'The venues could not be loaded.'));
      setStatus('failed');
    }
    // tt is read for the words only; asking again when it changes would refetch for nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, token]);

  useEffect(() => { if (token && tournamentRef) load(); }, [load, token, tournamentRef]);

  // Give and take back answer the whole card, so it is drawn from the answer.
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

  if (status === 'loading' || status === 'hidden') return null;
  if (status === 'ready' && card.partners.length === 0 && card.grants.length === 0) return null;

  const held = new Set((card?.grants || []).map((g) => g.partner.slug));
  const choices = (card?.partners || []).filter((p) => !held.has(p.slug));
  const title = tt('stationVenues.title', 'Venues that may set stations');

  return (
    <section className={styles.inner} aria-label={title}>
      <h3 className={styles.heading}>{title}</h3>

      {status === 'failed' && (
        <>
          <p className={styles.error} role="alert">{error}</p>
          <button type="button" className={styles.chip} onClick={load}>
            {tt('venueShows.retry', 'Try again')}
          </button>
        </>
      )}

      {status === 'ready' && (
        <>
          <p className={styles.hint}>
            {tt('stationVenues.intro', 'Allow a venue partner to set which station each match is played on, until you take it back.')}
          </p>
          {card.private && (
            <p className={styles.hint}>
              {tt('stationVenues.private', 'This tournament is private, so the venue also needs to be allowed under Venues that may show this.')}
            </p>
          )}
          <GrantRows
            grants={card.grants}
            empty={tt('stationVenues.none', 'No venue may set stations yet.')}
            describe={(grant) => tt('stationVenues.since', 'Allowed on {date}.')
              .replace('{date}', formatDate(grant.given_at))}
            sure={(grant) => tt('stationVenues.sure', 'Take it back? {name} stops being able to set stations at once.')
              .replace('{name}', () => grant.partner.name)}
            asking={asking}
            onAsk={setAsking}
            busy={busy}
            onTakeBack={(grant) => send(`${base}${grant.ref}/take-back/`, {},
              'venueShows.takeBackFailed', 'That could not be taken back.')}
          />

          {choices.length > 0 && (
            <div className={styles.give}>
              <label className={styles.field}>
                <span className={styles.label}>{tt('venueShows.venue', 'Venue')}</span>
                <select className={styles.input} value={picked} onChange={(e) => setPicked(e.target.value)}>
                  <option value="">{tt('venueShows.pick', 'Choose a venue')}</option>
                  {choices.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
                </select>
              </label>
              <button type="button" className={styles.primary} disabled={busy || !picked}
                      onClick={() => send(base, { partner: picked },
                        'venueShows.giveFailed', 'That venue could not be allowed.')}>
                {busy ? tt('venueShows.saving', 'Saving...') : tt('stationVenues.allow', 'Allow this venue')}
              </button>
            </div>
          )}
          {error && <p className={styles.error} role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
