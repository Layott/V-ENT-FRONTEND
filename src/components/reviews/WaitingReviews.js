'use client';

// What this person used and has not reviewed yet: the door they find without
// looking for it (inbox 721). The server decides what is on the list, so this
// never guesses from a status. Nothing at all when there is nothing to review.

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useT } from '@/i18n/LanguageProvider';
import { formatDate } from '@/lib/datetime';
import { useViewer } from '@/lib/gating';
import { mediaUrl } from '@/lib/mediaUrl';
import { reviewsCall, waitingUrl } from '@/lib/reviews';
import { useAutoRefresh } from '@/lib/useLiveData';
import styles from './waiting.module.css';

export default function WaitingReviews({ className = '' }) {
  const tt = useT();
  const viewer = useViewer();
  const token = viewer.signedIn ? viewer.token : null;
  const [rows, setRows] = useState([]);
  const [failed, setFailed] = useState(false);

  const load = useCallback(async () => {
    if (!token) return;
    const got = await reviewsCall(waitingUrl(), { token });
    if (got.ok) setRows(got.body.data.waiting || []);
    // A 404 is a server without this address yet, and nothing to say about it.
    // A list already on screen stays through a failed refresh.
    setFailed(!got.ok && got.status !== 404);
  }, [token]);

  useEffect(() => { load(); }, [load]);
  useAutoRefresh(load, [token], { enabled: !!token });

  if (!token || (!rows.length && !failed)) return null;

  return (
    <section className={`${styles.section} ${className}`}>
      <h2 className={styles.title}>{tt('reviews.waitingTitle', 'Waiting for your review')}</h2>
      {!rows.length ? (
        <div className={styles.row}>
          <p className={styles.note} role="alert">
            {tt('reviews.waitingFailed', 'What you can review could not be loaded.')}
          </p>
          <button type="button" className={styles.action} onClick={load}>
            {tt('reviews.retry', 'Try again')}
          </button>
        </div>
      ) : (
        <ul className={styles.list}>
          {rows.map((row) => (
            <li key={`${row.kind}:${row.ref}`}>
              <Link href={`${row.url}#reviews`} className={styles.row}>
                {row.image ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={mediaUrl(row.image)} alt="" className={styles.picture}
                       onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
                ) : null}
                <span className={styles.words}>
                  <span className={styles.name}>{row.title}</span>
                  {row.when ? <span className={styles.note}>{formatDate(row.when)}</span> : null}
                </span>
                <span className={styles.action}>{tt('reviews.leave', 'Leave a review')}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
