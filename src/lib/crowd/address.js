// The addresses a crowd game show is reached at. One place, so the QR code, the
// words under it and the link a host copies can never differ.

// Written here as in lib/share.js: lib/seo.js runs on the server only.
const SITE_URL = 'https://v-ent.co';

/** What somebody types who cannot scan. The code follows it. */
export const SHORT_PLAY = `${SITE_URL.replace(/^https?:\/\/(www\.)?/, '')}/play`;

const origin = () => (typeof window === 'undefined' ? SITE_URL : window.location.origin);
export const playUrl = (slug) => `${origin()}/play/${encodeURIComponent(slug)}`;
export const screenUrl = (slug) => `${playUrl(slug)}/screen`;
export const sponsorUrl = (slug) => `${playUrl(slug)}/sponsor`;
