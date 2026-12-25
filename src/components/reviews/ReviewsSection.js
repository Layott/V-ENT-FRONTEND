'use client';

// Reviews of one thing: the score, how the stars spread, what people wrote and
// one way to write your own (inbox 721, R90). Every page that sells or shows
// something draws this and nothing else.
//
// Who may write, and why not, is the server's answer (`may`). This screen never
// works it out, so it cannot disagree with the door that refuses.

import { useCallback, useEffect, useRef, useState } from 'react';
import Stars from './Stars';
import NeedsAccount from '@/components/needs-account/NeedsAccount';
import UserChip from '@/components/user-chip/UserChip';
import BotTrap from '@/components/bot-trap/BotTrap';
import { useT } from '@/i18n/LanguageProvider';
import { useBotChallenge } from '@/lib/botChallenge';
import { formatDate, formatNumber, formatWithZone } from '@/lib/datetime';
import { useViewer } from '@/lib/gating';
import { refusal, reportUrl, reviewsCall, reviewsUrl } from '@/lib/reviews';
import { useAutoRefresh } from '@/lib/useLiveData';
import styles from './reviews.module.css';

const WORDS_MAX = 1000;

/**
 * @param kind   what is reviewed, as the server names it
 * @param refId  its public address
 * @param anchor the id a "Leave a review" link lands on; null for a second
 *               section on one page
 * @param onSummary told the new score, for a page that shows it elsewhere
 */
export default function ReviewsSection({ kind, refId, title, anchor = 'reviews', onSummary, className = '' }) {
  const tt = useT();
  const viewer = useViewer();
  const token = viewer.signedIn ? viewer.token : null;
  const { take, prime } = useBotChallenge({ eager: false });

  const [page, setPage] = useState(null);
  const [state, setState] = useState('loading');
  const [older, setOlder] = useState({ rows: [], next: undefined });
  const [editing, setEditing] = useState(false);
  const [stars, setStars] = useState(0);
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState('');
  // Where the refusal happened and what it said, drawn under that button.
  const [problem, setProblem] = useState(null);
  const [said, setSaid] = useState('');
  const [removing, setRemoving] = useState(false);
  const [reporting, setReporting] = useState(null);
  const [detail, setDetail] = useState('');
  const [reported, setReported] = useState([]);
  const trap = useRef(null);
  const root = useRef(null);
  // Read at the first render: the page's own tab code may rewrite the address
  // before the reviews have arrived.
  const [wanted] = useState(() => (
    typeof window !== 'undefined' && !!anchor && window.location.hash === `#${anchor}`));

  const url = reviewsUrl(kind, refId || '');

  const load = useCallback(async ({ quiet = false } = {}) => {
    if (!refId || viewer.loading) return;
    if (!quiet) setState('loading');
    const got = await reviewsCall(url, { token });
    if (got.ok) {
      setPage(got.body.data);
      setState('ready');
    } else if (got.status === 404) {
      // A draft, a closed module: there is nothing to review here.
      setState('gone');
    } else if (!quiet) {
      setState('failed');
    }
  }, [refId, viewer.loading, url, token]);

  useEffect(() => {
    setPage(null);
    setOlder({ rows: [], next: undefined });
    setEditing(false);
    load();
  }, [load]);
  useAutoRefresh(() => load({ quiet: true }), [url], { enabled: state === 'ready' });

  useEffect(() => {
    if (wanted && state === 'ready') root.current?.scrollIntoView({ block: 'start' });
  }, [wanted, state]);

  const told = useRef(onSummary);
  useEffect(() => { told.current = onSummary; });
  const average = page?.summary.average;
  const count = page?.summary.count;
  useEffect(() => {
    if (count !== undefined) told.current?.({ average, count });
  }, [average, count]);

  if (!refId || state === 'gone') return null;

  const frame = (inner) => (
    <section id={anchor || undefined} ref={root} className={`${styles.section} ${className}`}>
      <h2 className={styles.title}>{title || tt('reviews.title', 'Reviews')}</h2>
      {inner}
    </section>
  );

  if (state === 'failed') {
    return frame(
      <div className={styles.block}>
        <p className={styles.note} role="alert">{tt('reviews.loadFailed', 'The reviews could not be loaded.')}</p>
        <button type="button" className={styles.quiet} onClick={() => load()}>
          {tt('reviews.retry', 'Try again')}
        </button>
      </div>,
    );
  }
  if (!page) {
    return frame(
      <div className={styles.skeleton} role="status" aria-label={tt('reviews.loading', 'Loading reviews')} />,
    );
  }

  const { summary, may, mine } = page;
  const seen = new Set();
  const rows = [...page.reviews, ...older.rows].filter((r) => (
    seen.has(r.token) ? false : seen.add(r.token)));
  const next = older.next === undefined ? page.next : older.next;
  const why = may.code ? refusal(tt, may, kind) : may.message;
  const opens = may.code === 'NOT_YET' && may.data?.starts_at
    ? tt('reviews.opens', 'It starts {when}.').replace('{when}', formatWithZone(may.data.starts_at))
    : '';

  const fail = (at, text) => setProblem({ at, text });
  const trouble = (at) => (problem?.at === at
    ? <p className={styles.problem} role="alert">{problem.text}</p> : null);

  const settle = (body, done) => {
    setPage(body.data);
    setOlder({ rows: [], next: undefined });
    setEditing(false);
    setRemoving(false);
    setStars(0);
    setWords('');
    setSaid(done);
  };

  const post = async (event) => {
    event.preventDefault();
    if (!stars) {
      fail('form', tt('reviews.pickStars', 'Pick from one to five stars first.'));
      return;
    }
    const done = mine
      ? tt('reviews.changed', 'Your review is changed.')
      : tt('reviews.thanks', 'Thank you.');
    setBusy('post');
    setProblem(null);
    setSaid('');
    const challenge = await take();
    const got = await reviewsCall(url, {
      token,
      method: 'POST',
      body: { stars, words: words.trim(), challenge, website: trap.current?.value || '' },
    });
    setBusy('');
    if (got.ok) settle(got.body, done);
    else fail('form', refusal(tt, got.body, kind));
  };

  const remove = async () => {
    setBusy('remove');
    setProblem(null);
    setSaid('');
    const got = await reviewsCall(url, { token, method: 'DELETE' });
    setBusy('');
    if (got.ok) settle(got.body, tt('reviews.gone', 'Your review is gone.'));
    else fail('mine', refusal(tt, got.body, kind));
  };

  const showMore = async () => {
    setBusy('more');
    setProblem(null);
    const got = await reviewsCall(`${url}?after=${encodeURIComponent(next)}`, { token });
    setBusy('');
    if (got.ok) {
      setOlder((o) => ({ rows: [...o.rows, ...got.body.data.reviews], next: got.body.data.next }));
    } else {
      fail('more', refusal(tt, got.body, kind));
    }
  };

  const report = async (reviewToken) => {
    setBusy('report');
    setProblem(null);
    const got = await reviewsCall(reportUrl(reviewToken), {
      token, method: 'POST', body: { reason: 'other', detail: detail.trim() },
    });
    setBusy('');
    if (!got.ok) {
      fail(reviewToken, refusal(tt, got.body, kind));
      return;
    }
    setReported((all) => [...all, reviewToken]);
    setReporting(null);
    setDetail('');
  };

  const body = (r) => (
    <>
      <div className={styles.head}>
        <Stars value={r.stars} />
        <span className={styles.meta}>
          {formatDate(r.date)}
          {r.edited ? ` · ${tt('reviews.edited', 'edited')}` : ''}
          {r.verified ? ` · ${tt(`reviews.verified.${r.verified_code}`, r.verified)}` : ''}
        </span>
      </div>
      {r.words ? <p className={styles.words}>{r.words}</p> : null}
    </>
  );

  const form = may.ok && (!mine || editing) ? (
    <form className={styles.block} onSubmit={post} onFocus={prime}>
      <BotTrap inputRef={trap} />
      <h3 className={styles.sub}>
        {mine ? tt('reviews.changeTitle', 'Change your review') : tt('reviews.writeTitle', 'Leave a review')}
      </h3>
      <Stars value={stars} onChange={(n) => { prime(); setStars(n); setProblem(null); }} disabled={!!busy} />
      <label className={styles.label}>
        {tt('reviews.words', 'In your own words, if you like')}
        <textarea className={styles.input} rows={3} maxLength={WORDS_MAX} value={words}
                  onChange={(e) => setWords(e.target.value)} />
      </label>
      <div className={styles.actions}>
        <button type="submit" className={styles.primary} disabled={!!busy}>
          {busy === 'post' ? tt('reviews.posting', 'Posting') : tt('reviews.post', 'Post')}
        </button>
        {mine ? (
          <button type="button" className={styles.quiet} onClick={() => { setEditing(false); setProblem(null); }}>
            {tt('reviews.cancel', 'Cancel')}
          </button>
        ) : null}
      </div>
      {trouble('form')}
    </form>
  ) : null;

  return frame(
    <>
      {summary.count > 0 ? (
        <div className={styles.summary}>
          <div className={styles.score}>
            <span className={styles.average}>
              {formatNumber(summary.average, { minimumFractionDigits: 1, maximumFractionDigits: 1 })}
            </span>
            <Stars value={summary.average} />
            <span className={styles.meta}>
              {summary.count === 1
                ? tt('reviews.countOne', '1 review')
                : tt('reviews.count', '{n} reviews').replace('{n}', formatNumber(summary.count))}
            </span>
          </div>
          <ul className={styles.spread}>
            {Object.keys(summary.stars).sort((a, b) => b - a).map((n) => (
              <li key={n} className={styles.bar}
                  aria-label={tt('reviews.spread', '{n} of 5: {count}')
                    .replace('{n}', n).replace('{count}', formatNumber(summary.stars[n]))}>
                <span aria-hidden="true">{n}</span>
                <span className={styles.track} aria-hidden="true">
                  <span className={styles.fill}
                        style={{ width: `${(summary.stars[n] / summary.count) * 100}%` }} />
                </span>
                <span aria-hidden="true">{formatNumber(summary.stars[n])}</span>
              </li>
            ))}
          </ul>
        </div>
      ) : (
        <div className={styles.block}>
          <p className={styles.sub}>{tt('reviews.none', 'No reviews yet')}</p>
          {!mine ? <p className={styles.note}>{why}{opens ? ` ${opens}` : ''}</p> : null}
        </div>
      )}

      {said ? <p className={styles.note} role="status">{said}</p> : null}

      {mine && !editing ? (
        <div className={styles.block}>
          <h3 className={styles.sub}>{tt('reviews.yours', 'Your review')}</h3>
          {body(mine)}
          {mine.hidden ? (
            <p className={styles.note}>{tt('reviews.hidden', 'A moderator has hidden your review.')}</p>
          ) : (
            <div className={styles.actions}>
              {may.ok ? (
                <button type="button" className={styles.quiet} disabled={!!busy}
                        onClick={() => {
                          setStars(mine.stars); setWords(mine.words || '');
                          setEditing(true); setRemoving(false); setSaid('');
                        }}>
                  {tt('reviews.change', 'Change')}
                </button>
              ) : null}
              <button type="button" className={styles.quiet} disabled={!!busy}
                      onClick={() => (removing ? remove() : setRemoving(true))}>
                {removing ? tt('reviews.removeSure', 'Yes, remove it') : tt('reviews.remove', 'Remove')}
              </button>
              {removing ? (
                <button type="button" className={styles.quiet} onClick={() => setRemoving(false)}>
                  {tt('reviews.keep', 'Keep it')}
                </button>
              ) : null}
            </div>
          )}
          {trouble('mine')}
        </div>
      ) : null}

      {!viewer.loading && !viewer.signedIn ? (
        <NeedsAccount action={tt('reviews.action', 'leave a review')}
                      returnTo={typeof window !== 'undefined' && anchor
                        ? `${window.location.pathname}${window.location.search}#${anchor}` : undefined}>
          {null}
        </NeedsAccount>
      ) : form}

      {/* The reason, when there are reviews above to say it under. */}
      {summary.count > 0 && !may.ok && !mine && viewer.signedIn
        ? <p className={styles.note}>{why}{opens ? ` ${opens}` : ''}</p> : null}

      {rows.length ? (
        <ul className={styles.list}>
          {rows.map((r) => (
            <li key={r.token} className={styles.block}>
              <UserChip user={{ ...r.author, full_name: r.author.name }} size={32} />
              {body(r)}
              {viewer.signedIn && r.author.username !== viewer.username ? (
                reported.includes(r.token) ? (
                  <p className={styles.note} role="status">{tt('reviews.reported', 'Reported. Somebody will look at it.')}</p>
                ) : reporting === r.token ? (
                  <div className={styles.reportBox}>
                    <label className={styles.label}>
                      {tt('reviews.reportWhy', 'What is wrong with it?')}
                      <textarea className={styles.input} rows={2} maxLength={2000} value={detail}
                                onChange={(e) => setDetail(e.target.value)} />
                    </label>
                    <div className={styles.actions}>
                      <button type="button" className={styles.primary} disabled={!!busy || !detail.trim()}
                              onClick={() => report(r.token)}>
                        {tt('reviews.reportSend', 'Send report')}
                      </button>
                      <button type="button" className={styles.quiet} onClick={() => setReporting(null)}>
                        {tt('reviews.cancel', 'Cancel')}
                      </button>
                    </div>
                  </div>
                ) : (
                  <button type="button" className={styles.link}
                          onClick={() => { setReporting(r.token); setDetail(''); setProblem(null); }}>
                    {tt('reviews.report', 'Report')}
                  </button>
                )
              ) : null}
              {trouble(r.token)}
            </li>
          ))}
        </ul>
      ) : null}

      {trouble('more')}
      {next ? (
        <button type="button" className={styles.quiet} disabled={busy === 'more'} onClick={showMore}>
          {busy === 'more' ? tt('reviews.loadingMore', 'Loading') : tt('reviews.more', 'Show more')}
        </button>
      ) : null}
    </>,
  );
}
