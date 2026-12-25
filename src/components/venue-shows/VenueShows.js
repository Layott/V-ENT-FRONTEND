'use client';
/**
 * "Venues that may show this", for a private tournament or an unlisted event
 * (inbox 651).
 *
 * Layo, 10 December: "there should be a form of accomodation for private or
 * protected events also." A venue's TVs and website read only public records,
 * so the organiser allows one partner at a time and can take it back.
 *
 * One card for both consoles, drawn beside the control that makes the record
 * private. The API decides who may do anything and who can be picked; this
 * only draws what it answers.
 */
import { useEffect, useState } from 'react';
import { useT } from '@/i18n/LanguageProvider';
import { apiMessage } from '@/lib/apiMessage';
import { formatDate } from '@/lib/datetime';
import styles from './venue-shows.module.css';

const API = process.env.NEXT_PUBLIC_API_URL;

// Why the card is there, in each kind's own words. An unlisted event is open to
// anybody with its link; it is off the listing, which is not "private".
const INTRO = {
  tournament: ['venueShows.intro', 'This is private, so a venue cannot show it. Allow one here and its screens can, until you take it back.'],
  event: ['venueShows.introEvent', "This is off the public listing, so a venue's screens do not get it. Allow one here and it can show it, until you take it back."],
};

// The words for the server's choices. Which choices exist is the server's.
const WHERE = {
  screens: ['venueShows.screens', 'Their screens only'],
  site: ['venueShows.site', 'Their screens and website'],
};

export async function call(path, token, body) {
  const res = await fetch(`${API}${path}`, {
    method: body ? 'POST' : 'GET',
    headers: {
      Authorization: `Bearer ${token}`,
      ...(body ? { 'Content-Type': 'application/json' } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    cache: 'no-store',
  });
  const data = await res.json().catch(() => ({}));
  return { ok: res.ok && data?.status === 'success', data };
}

// The permissions already given, each with its two-step "take back". Shared with
// the station permissions (StationVenues), which differ only in their words.
export function GrantRows({ grants, empty, describe, sure, asking, onAsk, busy, onTakeBack, extra }) {
  const tt = useT();
  if (grants.length === 0) return <p className={styles.empty}>{empty}</p>;
  return (
    <ul className={styles.list}>
      {grants.map((grant) => (
        <li key={grant.ref} className={styles.row}>
          <div className={styles.who}>
            <p className={styles.name}>{grant.partner.name}</p>
            <p className={styles.hint}>{describe(grant)}</p>
          </div>
          {asking === grant.ref ? (
            <div className={styles.actions}>
              <p className={styles.hint}>{sure(grant)}</p>
              <button type="button" className={`${styles.chip} ${styles.danger}`} disabled={busy}
                      onClick={() => onTakeBack(grant)}>
                {tt('venueShows.sureYes', 'Yes, take it back')}
              </button>
              <button type="button" className={styles.chip} disabled={busy} onClick={() => onAsk('')}>
                {tt('venueShows.keep', 'Keep it')}
              </button>
            </div>
          ) : (
            <button type="button" className={styles.chip} disabled={busy} onClick={() => onAsk(grant.ref)}>
              {tt('venueShows.takeBack', 'Take back')}
            </button>
          )}
          {extra && extra(grant)}
        </li>
      ))}
    </ul>
  );
}

export default function VenueShows({ kind, recordRef, token }) {
  const tt = useT();
  const [card, setCard] = useState(null);
  const [status, setStatus] = useState('loading');
  const [attempt, setAttempt] = useState(0);
  const [picked, setPicked] = useState('');
  const [where, setWhere] = useState('screens');
  const [asking, setAsking] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const base = `/partners/shows/${kind}/${encodeURIComponent(recordRef || '')}/`;

  useEffect(() => {
    if (!token || !recordRef) return undefined;
    let cancelled = false;
    setStatus('loading');
    setError('');
    call(base, token).then(({ ok, data }) => {
      if (cancelled) return;
      if (!ok) {
        setError(apiMessage(tt, data, 'venueShows.loadFailed', 'The venues could not be loaded.'));
        setStatus('failed');
        return;
      }
      setCard(data.data);
      setStatus('ready');
    }).catch(() => {
      if (!cancelled) {
        setError(tt('venueShows.loadFailed', 'The venues could not be loaded.'));
        setStatus('failed');
      }
    });
    return () => { cancelled = true; };
    // tt is read for the words only; asking again when it changes would refetch for nothing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [base, token, attempt]);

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

  const whereWords = (key) => (WHERE[key] ? tt(...WHERE[key]) : key);
  const held = new Set((card?.grants || []).map((g) => g.partner.slug));
  const choices = (card?.partners || []).filter((p) => !held.has(p.slug));

  return (
    <section className={styles.card} aria-label={tt('venueShows.title', 'Venues that may show this')}>
      <h2 className={styles.heading}>{tt('venueShows.title', 'Venues that may show this')}</h2>
      <p className={styles.hint}>
        {tt(...INTRO[kind])}
      </p>

      {status === 'loading' && <p className={styles.hint} role="status">{tt('venueShows.loading', 'Loading venues...')}</p>}
      {status === 'failed' && (
        <>
          <p className={styles.error} role="alert">{error}</p>
          <button type="button" className={styles.chip} onClick={() => setAttempt((n) => n + 1)}>
            {tt('venueShows.retry', 'Try again')}
          </button>
        </>
      )}

      {status === 'ready' && (
        <>
          <GrantRows
            grants={card.grants}
            empty={tt('venueShows.none', 'No venue may show this yet.')}
            describe={(grant) => tt('venueShows.since', '{where}. Allowed on {date}.')
              .replace('{where}', whereWords(grant.show_on))
              .replace('{date}', formatDate(grant.given_at))}
            sure={(grant) => tt('venueShows.sure', 'Take it back? {name} stops being able to show this at once.')
              .replace('{name}', () => grant.partner.name)}
            asking={asking}
            onAsk={setAsking}
            busy={busy}
            onTakeBack={(grant) => send(`${base}${grant.ref}/take-back/`, {},
              'venueShows.takeBackFailed', 'That could not be taken back.')}
          />

          {choices.length === 0 ? (
            <p className={styles.hint}>
              {card.partners.length === 0
                ? tt('venueShows.noPartners', 'There is no approved venue partner to pick yet.')
                : tt('venueShows.allHeld', 'Every approved venue partner is already on this list.')}
            </p>
          ) : (
            <div className={styles.give}>
              <label className={styles.field}>
                <span className={styles.label}>{tt('venueShows.venue', 'Venue')}</span>
                <select className={styles.input} value={picked} onChange={(e) => setPicked(e.target.value)}>
                  <option value="">{tt('venueShows.pick', 'Choose a venue')}</option>
                  {choices.map((p) => <option key={p.slug} value={p.slug}>{p.name}</option>)}
                </select>
              </label>
              <div className={styles.field}>
                <span className={styles.label}>{tt('venueShows.where', 'Where it may show')}</span>
                <div className={styles.actions}>
                  {card.show_on_choices.map((key) => (
                    <button key={key} type="button" aria-pressed={where === key}
                            className={where === key ? `${styles.chip} ${styles.chipOn}` : styles.chip}
                            onClick={() => setWhere(key)}>
                      {whereWords(key)}
                    </button>
                  ))}
                </div>
              </div>
              <p className={styles.hint}>
                {tt('venueShows.told', 'The venue is told where it may show this and is expected to keep to it.')}
              </p>
              <button type="button" className={styles.primary} disabled={busy || !picked}
                      onClick={() => send(base, { partner: picked, show_on: where },
                        'venueShows.giveFailed', 'That venue could not be allowed.')}>
                {busy ? tt('venueShows.saving', 'Saving...') : tt('venueShows.allow', 'Allow this venue')}
              </button>
            </div>
          )}
          {error && <p className={styles.error} role="alert">{error}</p>}
        </>
      )}
    </section>
  );
}
