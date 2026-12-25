// Everything a screen needs to know about where reviews live (inbox 721, R90).
//
// The server's Reviews model owns who may write, the average and the count.
// Nothing here works any of that out again: these are the addresses, one fetch
// helper, the words for a refusal, and the structured data built from what the
// server answered. Stars are drawn by `components/reviews/Stars.js` and only
// there.

import { apiMessage } from '@/lib/apiMessage';

const API = process.env.NEXT_PUBLIC_API_URL || '';

/** The path, for a server component that fetches through `fetchForMetadata`. */
export const reviewsPath = (kind, ref) =>
  `/reviews/${encodeURIComponent(kind)}/${encodeURIComponent(ref)}/`;

export const reviewsUrl = (kind, ref) => `${API}${reviewsPath(kind, ref)}`;
export const waitingUrl = () => `${API}/reviews/waiting/`;
export const reportUrl = (token) => `${API}/reviews/${encodeURIComponent(token)}/report/`;
export const moderateUrl = (token) => `${API}/reviews/${encodeURIComponent(token)}/moderate/`;

/** One request. Never throws: a dead network is `{ok: false, status: 0}`. */
export async function reviewsCall(url, { token, method = 'GET', body } = {}) {
  try {
    const headers = {};
    if (token) headers.Authorization = `Bearer ${token}`;
    if (body) headers['Content-Type'] = 'application/json';
    const res = await fetch(url, {
      method, headers, cache: 'no-store', body: body ? JSON.stringify(body) : undefined,
    });
    const json = await res.json().catch(() => null);
    return { ok: res.ok && json?.status === 'success', status: res.status, body: json };
  } catch {
    return { ok: false, status: 0, body: null };
  }
}

// The refusals that say why this person may not review this thing.
const MAY_CODES = ['NOT_YET', 'NOT_ATTENDED', 'NOT_ENTERED', 'NOT_BOUGHT', 'NOT_PAID', 'REVIEW_CANCELLED'];

/**
 * The sentence for a refusal.
 *
 * The server's codes for "you may not yet" are words other modules use too
 * (`NOT_ENTERED` is already a sentence about lineups), and the sentence depends
 * on what is being reviewed. So those codes are looked up per kind, and an
 * untranslated one falls through to the server's own sentence. Every other code
 * (rate limit, bot check) keeps the sentence the site already has for it.
 */
export const refusal = (tt, body, kind) => apiMessage(
  tt,
  MAY_CODES.includes(body?.code)
    ? { status: 'error', code: `REVIEW_WHY_${kind}_${body.code}`, message: body.message, data: body.data }
    : body,
  'reviews.failed',
  'That did not work. Try again in a moment.',
);

/** What a page hands to `ReviewsSection` as `onSummary`, so the score it shows
 *  elsewhere moves with a new review. `setter` holds the record. */
export const keepRating = (setter) => (rating) => setter((record) => (
  !record || (record.rating?.average === rating.average && record.rating?.count === rating.count)
    ? record : { ...record, rating }));

const rating = (value) => ({ '@type': 'Rating', ratingValue: value, bestRating: 5, worstRating: 1 });

/** `aggregateRating` and up to five `review` entries, or nothing at all when
 *  there is no real review. `page` is the `data` of a signed-out GET. */
export function reviewLd(page) {
  const summary = page?.summary;
  if (!summary || !(summary.count > 0)) return {};
  return {
    aggregateRating: {
      '@type': 'AggregateRating',
      ratingValue: summary.average,
      reviewCount: summary.count,
      bestRating: 5,
      worstRating: 1,
    },
    review: (page.reviews || []).slice(0, 5).map((r) => ({
      '@type': 'Review',
      author: { '@type': 'Person', name: r.author?.username },
      datePublished: r.date,
      reviewBody: r.words || undefined,
      reviewRating: rating(r.stars),
    })),
  };
}

/** The block a page already has, with its reviews on it. A page with no block
 *  stays without one. */
export const withReviews = (ld, page) => (ld ? { ...ld, ...reviewLd(page) } : ld);
