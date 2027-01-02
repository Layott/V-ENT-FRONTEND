// Every request a crowd game page makes (inbox 764 to 777). A phone is known by
// the secret it was given when it joined; a host by their session.
//
// The secret lets somebody play under one nickname in one show and nothing else:
// no account, no money, no personal data can be reached with it. It is kept on
// the phone so a reload does not lose the player's place.

const KEEP = 'vent-crowd:';
const API = process.env.NEXT_PUBLIC_API_URL;

/** What this phone holds for a show: null, or the secret. */
export function keptSecret(slug) {
  try { return window.localStorage.getItem(KEEP + slug) || null; } catch { return null; }
}

export function keepSecret(slug, secret) {
  try {
    if (secret) window.localStorage.setItem(KEEP + slug, secret);
    else window.localStorage.removeItem(KEEP + slug);
  } catch { /* A private window keeps nothing: the player stays in until they close it. */ }
}

/**
 * One call. Resolves to `data`, or to the whole body when the show has moved
 * (`{moved: '<new slug>'}`). Throws the error body, which `apiMessage` reads.
 *
 *   crowd('show/quiz-night/join/', { body: { name }, player, token })
 */
export async function crowd(path, { method, body, token, player, signal } = {}) {
  const form = typeof FormData !== 'undefined' && body instanceof FormData;
  const headers = {};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (player) headers['X-Crowd-Player'] = player;
  if (body && !form) headers['Content-Type'] = 'application/json';
  const res = await fetch(`${API}/crowd/${path}`, {
    method: method || (body ? 'POST' : 'GET'), headers, signal,
    body: body ? (form ? body : JSON.stringify(body)) : undefined, cache: 'no-store',
  });
  const got = await res.json().catch(() => ({}));
  if (got.status === 'moved') return { moved: got.data?.slug };
  if (!res.ok || got.status !== 'success') {
    throw Object.assign(new Error(got.code || `HTTP ${res.status}`), got, { http: res.status });
  }
  return got.data;
}

export const showPath = (slug, rest = '') => `show/${encodeURIComponent(slug)}/${rest}`;
