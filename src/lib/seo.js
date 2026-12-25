import { headers } from 'next/headers';
import { privateTitle } from './seoCopy.js';
import { recordCopy } from './seoRecordCopy.js';
import { eventCurrency, formatPrice, isForeign } from './eventMoney.js';

// Everything the site says about itself to a crawler or a link preview.
//
// Server-only. Every consumer is a layout, a [slug] route, sitemap.js or
// robots.js - all server components - which is what makes the `next/headers`
// import above legal.
//
// The problem this exists to fix: almost every page here is `'use client'` and
// loads its content in an effect. That means the HTML the server sends is an
// empty shell - no title beyond the site default, no description, no content.
// A person sees the page fill in a moment later; a crawler and a link preview
// see the shell and nothing else. Every tournament and event on the platform
// looked identical to Google.
//
// The fix is not to rewrite those pages as server components. It is to put a
// thin server component in front of each one that fetches the same record and
// returns real metadata, then renders the existing client component underneath.
// The server HTML gains a real title, description, canonical and preview card;
// the interactive page is untouched.

export const SITE = {
  url: 'https://v-ent.co',
  name: 'V-ENT',
  legalName: 'Vermillion Encore',
  // Said plainly, because a description that could describe any platform ranks
  // for nothing. This one names the thing, the place and what you do there.
  tagline: 'Esports tournaments, events and teams, built for Africa',
  description:
    'Run and enter esports tournaments, sell and scan event tickets, build a team and '
    + 'get paid in VENT COINS. Built in Nigeria for players across Africa.',
  twitter: '@ventgg',
  locale: 'en_NG',
};

export const LOCALES = [
  { code: 'en', hreflang: 'en', ogLocale: 'en_NG' },
  { code: 'fr', hreflang: 'fr', ogLocale: 'fr_FR' },
  { code: 'pt', hreflang: 'pt', ogLocale: 'pt_PT' },
];

/**
 * Which language this request is being served in.
 *
 * Set by middleware on a header, because a server component has no other way to
 * know: the prefix has already been rewritten away by the time the route runs.
 */
export async function currentLocale() {
  try {
    const value = (await headers()).get(LOCALE_HEADER);
    return LOCALE_CODES.includes(value) ? value : 'en';
  } catch {
    // headers() throws when called outside a request - during a static build,
    // for instance. English is the right answer there.
    return 'en';
  }
}

const API = process.env.NEXT_PUBLIC_API_URL || '';

const LOCALE_HEADER = 'x-vent-locale';
const LOCALE_CODES = LOCALES.map((l) => l.code);

/** `/tournaments/x` in `fr` is `/fr/tournaments/x`. English stays bare. */
const withLocale = (path, locale) => {
  const clean = path?.startsWith('/') ? path : `/${path || ''}`;
  if (!locale || locale === 'en') return clean;
  return clean === '/' ? `/${locale}` : `/${locale}${clean}`;
};

/** Absolute URL for a site-relative path. Crawlers need absolute. */
export const absolute = (path = '/') =>
  `${SITE.url}${path.startsWith('/') ? path : `/${path}`}`;

/**
 * Language alternates for one path.
 *
 * `/tournaments`, `/fr/tournaments` and `/pt/tournaments` are three real
 * addresses serving the same page in three languages, so each hreflang names
 * its own, and `x-default` names the English one.
 */
export const languageAlternates = (path = '/', locale = 'en') => {
  // Each hreflang points at that language's own address. Three alternates all
  // pointing at one URL - which is what this did before locale prefixes existed
  // - tells a search engine nothing, and the French and Portuguese pages would
  // never rank as French or Portuguese pages.
  const languages = Object.fromEntries(
    LOCALES.map((l) => [l.hreflang, absolute(withLocale(path, l.code))]),
  );
  return {
    // The canonical of a French page is the French URL, not the English one.
    // Pointing it at English would tell Google the French page is a duplicate
    // and should not be indexed at all.
    canonical: absolute(withLocale(path, locale)),
    languages: {
      ...languages,
      // English is what somebody gets when no language matches.
      'x-default': absolute(path),
    },
  };
};

/** Trim a description to something a search result will actually show. */
export const clamp = (text, max = 160) => {
  const clean = String(text || '')
    .replace(/<[^>]*>/g, ' ')       // rules and descriptions are rich text
    .replace(/\s+/g, ' ')
    .trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max - 1);
  const lastSpace = cut.lastIndexOf(' ');
  return `${(lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : cut).trim()}…`;
};

/**
 * The metadata object every page returns.
 *
 * `image` is whatever the record already has - a tournament banner, an event
 * poster, a team logo. A shared link showing the actual banner is the single
 * biggest difference between a link that gets clicked and one that does not.
 */
/**
 * The image card a scraper reads, built so every scraper can use it.
 *
 * The tags were right and the preview still came back with no picture when the
 * CEO pasted an event into WhatsApp. Three reasons, and this fixes all three:
 *
 * - The URL pointed at the media host. Every scraper then has to fetch from a
 *   second domain it has never been told about, with its own certificate and
 *   its own redirects. It now goes through this site, at `/api/og`.
 * - There were no dimensions. WhatsApp is documented as needing
 *   `og:image:width` and `og:image:height`, and renders a link with no picture
 *   when they are absent. There is one canonical card size, so they are known.
 * - An organiser's banner is whatever they uploaded, routinely several
 *   megabytes, and WhatsApp will not render an image much over 600KB. `/api/og`
 *   is the one place that can do anything about that.
 */
export function ogImage(image, alt) {
  const fallback = absolute('/images/og-default.png');
  let url = fallback;

  if (image) {
    const direct = image.startsWith('http') ? image : absolute(image);
    // Anything already on this site is served as it is; anything on the media
    // host goes through the proxy, which is the case that was broken.
    url = direct.startsWith(SITE.url)
      ? direct
      : `${SITE.url}/api/og?src=${encodeURIComponent(direct)}`;
  }

  return {
    url,
    secureUrl: url,
    // The card size every platform crops from. Stated rather than guessed at,
    // because a missing dimension is the difference between a picture and none.
    width: 1200,
    height: 630,
    // The type has to describe the bytes actually served, not the type we
    // would prefer. This was hardcoded to image/jpeg while the fallback card
    // is a PNG, so every page without its own banner - the home page and
    // /events among them, which are the two most pasted links on the site -
    // advertised a JPEG and served a PNG. A scraper that trusts the declared
    // type and finds another one is entitled to drop the image, and the
    // symptom is exactly the one reported: no picture, no error, nothing to
    // look at.
    type: imageType(url),
    alt: alt || SITE.name,
  };
}

/** The MIME type of what a URL actually serves.
 *
 * `/api/og` always re-encodes to JPEG, so anything going through the proxy is
 * a JPEG whatever the source was. Everything else is read off the extension,
 * which is the only thing available without fetching it. */
function imageType(url) {
  if (url.includes('/api/og')) return 'image/jpeg';
  const path = url.split('?')[0].toLowerCase();
  if (path.endsWith('.png')) return 'image/png';
  if (path.endsWith('.webp')) return 'image/webp';
  if (path.endsWith('.gif')) return 'image/gif';
  return 'image/jpeg';
}

export async function buildMetadata({
  title,
  description,
  path = '/',
  image,
  type = 'website',
  noindex = false,
  publishedTime,
  keywords,
  locale,
}) {
  const lang = locale || await currentLocale();
  const url = absolute(withLocale(path, lang));
  const desc = clamp(description || SITE.description);
  const images = [ogImage(image, title)];

  return {
    title,
    description: desc,
    keywords,
    alternates: languageAlternates(path, lang),
    robots: noindex
      ? { index: false, follow: false }
      : { index: true, follow: true, 'max-image-preview': 'large', 'max-snippet': -1 },
    openGraph: {
      title,
      description: desc,
      url,
      siteName: SITE.name,
      type,
      locale: (LOCALES.find((l) => l.code === lang) || LOCALES[0]).ogLocale,
      alternateLocale: LOCALES.filter((l) => l.code !== lang).map((l) => l.ogLocale),
      images,
      ...(publishedTime ? { publishedTime } : {}),
    },
    twitter: {
      card: 'summary_large_image',
      title,
      description: desc,
      images: images.map((i) => i.url),
      site: SITE.twitter,
    },
  };
}

/**
 * Metadata for a page that must never be indexed: wallets, settings, admin.
 * Takes a PRIVATE_TITLES key (src/lib/seoCopy.js), never an English title:
 * a literal here was every reader's title in every language (inbox 380).
 */
export async function privateMetadata(key) {
  const locale = await currentLocale();
  return buildMetadata({ title: privateTitle(key, locale), description: SITE.description, noindex: true, locale });
}

// ---------------------------------------------------------------------------
// Fetching a record for metadata
// ---------------------------------------------------------------------------

/**
 * Read one record on the server, for metadata only.
 *
 * Never throws: a metadata function that throws takes the whole page down, and
 * a missing description is worth far less than a working page. Revalidated
 * rather than cached forever so a rename shows up in search within the hour.
 */
export async function fetchForMetadata(path, { revalidate = 900 } = {}) {
  const got = await fetchRecordForMetadata(path, { revalidate });
  return got?.__failed ? null : got;
}

/**
 * What a record page gets when the API could not be asked.
 *
 * `fetchForMetadata` answers `null` for both "the record does not exist" and
 * "the request never came back", and every record route read `null` as the
 * first: an API outage described every event, tournament, team and player as
 * "not found" and marked the page noindex, which is how a search engine is
 * told to drop it. The client half of that fault is `check-spinner-forever`;
 * this is the server half.
 *
 * So a route that describes ONE record asks through this and gets `FAILED`
 * back for a request that failed, and describes the page as unavailable
 * rather than missing: a title from the address, no noindex, and the canonical
 * URL still in place. The record is still there; it is this answer that is
 * not. A 4xx stays `null`, because a 404 is the record's own word.
 */
export const FAILED = Object.freeze({ __failed: true });

export async function fetchRecordForMetadata(path, { revalidate = 900 } = {}) {
  if (!API) return null;
  try {
    const res = await fetch(`${API}${path}`, { next: { revalidate } });
    if (res.status >= 500) return FAILED;
    if (!res.ok) return null;
    const body = await res.json();
    // A renamed thing answers `moved`; the caller canonicalises to the new URL.
    if (body?.status === 'moved') return { __moved: body?.data?.url || null };
    if (body?.status !== 'success') return null;
    return body.data ?? null;
  } catch {
    return FAILED;
  }
}

/** A readable title from an address segment: `naija-free-fire-weekly-12`. */
export const titleFromSlug = (slug = '') =>
  String(slug).split(/[-_]+/).filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(' ');

/** Metadata for a record page whose record could not be fetched just now. */
export async function unavailableMetadata(slug, path) {
  const locale = await currentLocale();
  return buildMetadata({
    title: titleFromSlug(slug) || SITE.name,
    description: recordCopy(locale).t('unavailable.description'),
    path,
    locale,
  });
}

/** "Not found" or "moved", in the reader's language, never indexed. */
export async function missingMetadata(kind, path, { moved = false } = {}) {
  const locale = await currentLocale();
  const { t } = recordCopy(locale);
  const key = `${moved ? 'moved' : 'notFound'}.${kind}`;
  return buildMetadata({
    title: t(`${key}.title`),
    description: t(`${key}.description`),
    path,
    noindex: true,
    locale,
  });
}

// ---------------------------------------------------------------------------
// Describing one record
// ---------------------------------------------------------------------------
//
// These live here rather than inside the `[slug]` routes because a second
// address can point at the same record and has to describe it identically.
//
// The case that made this necessary: a shortened ticket link pasted into a chat
// previewed as "Short link - Opening a V-ENT link" with the house logo. An
// unfurler reads the address it is given; it does not always follow the
// redirect, and even when it does it may keep the first page's tags. So the
// short URL has to carry the destination's own title, description and picture,
// which means exactly one builder, used by both routes.

// The fallback descriptions below are written in the reader's language by
// recordCopy (src/lib/seoRecordCopy.js), dates included, on the venue's clock.
// They were English sentences until 30 September 2026 (inbox 380).

// The event payload's own names, with the names these builders were first
// written against kept as fallbacks. Until 18 September 2026 they read only
// `event_date`, `start_datetime`, `end_datetime` and `ticket_tiers`, none of
// which the API sends, so every event's JSON-LD started at the
// registration-open instant, ended never, and offered nothing. See
// scripts/check-ld-shape.mjs, which builds from the real payload shape.
const eventStart = (e) => e?.start_date || e?.start_datetime || e?.event_date || null;
const eventEnd = (e) => e?.end_date || e?.end_datetime || null;
const eventTiers = (e) => (Array.isArray(e?.ticket_types) ? e.ticket_types
  : Array.isArray(e?.ticket_tiers) ? e.ticket_tiers : []);
const tierLeft = (tier) => (tier.available ?? tier.quantity_remaining ?? 1);

/** Metadata for one event. `slug` is the address it was asked for. */
export async function eventMetadata(e, slug, { path } = {}) {
  if (e?.__failed) return unavailableMetadata(slug, path || `/events/${slug}`);
  if (!e) return missingMetadata('event', path || `/events/${slug}`);
  if (e.__moved) return missingMetadata('event', e.__moved, { moved: true });

  const locale = await currentLocale();
  const copy = recordCopy(locale);
  const when = copy.date(eventStart(e), e.timezone);
  const tiers = eventTiers(e);
  const cheapest = tiers.length
    ? Math.min(...tiers.map((t) => Number(t.price || 0)))
    : Number(e.entry_fee || 0);
  const kind = copy.t(`event.kind.${e.event_type === 'physical' || e.event_type === 'hybrid' ? e.event_type : 'virtual'}`);

  const description = clamp(
    e.desc || e.description
    || [
      when ? copy.t('event.on', { kind, date: when }) : copy.t('event.plain', { kind }),
      e.location ? `${e.location}.` : null,
      // In the currency the event is priced in (inbox 642): a Glasgow
      // night is "from GBP 10", never "from 10 naira".
      cheapest > 0
        ? (isForeign(eventCurrency(e))
          ? copy.t('event.fromMoney', { price: formatPrice(cheapest, eventCurrency(e), locale) })
          : copy.t('event.from', { price: copy.num(cheapest) }))
        : copy.t('event.free'),
    ].filter(Boolean).join(' '),
  );

  return buildMetadata({
    locale,
    title: e.name || e.title,
    description,
    // Always the record's own address, never the short one. A short link is a
    // second door to one page, and the canonical is what stops the two
    // competing in search.
    path: `/events/${e.slug || slug}`,
    image: e.banner || e.logo,
    type: 'article',
    keywords: [e.game?.game_title || e.game, 'gaming event', e.location, 'Nigeria']
      .filter(Boolean).join(', '),
    noindex: e.is_active === false,
  });
}

/** Metadata for one tournament. */
export async function tournamentMetadata(t, slug, { path } = {}) {
  if (t?.__failed) return unavailableMetadata(slug, path || `/tournaments/${slug}`);
  if (!t) return missingMetadata('tournament', path || `/tournaments/${slug}`);
  if (t.__moved) return missingMetadata('tournament', t.__moved, { moved: true });

  const locale = await currentLocale();
  const copy = recordCopy(locale);
  const prize = Number(t.prize_pool || 0);
  const when = copy.date(t.start_date_and_time, t.timezone);
  const opening = t.game
    ? (when ? copy.t('tournament.gameOn', { game: t.game, date: when }) : copy.t('tournament.game', { game: t.game }))
    : (when ? copy.t('tournament.on', { date: when }) : copy.t('tournament.plain'));

  // Written to be read in a search result, so it leads with what somebody is
  // deciding: the game, the date, what it pays, what it costs to enter.
  const description = clamp(
    t.tournament_description
    || [
      opening,
      prize > 0 ? copy.t('tournament.prize', { prize: copy.num(prize) }) : null,
      t.entry_fee === 'Paid'
        ? copy.t('tournament.entry', { price: copy.num(t.entry_fee_price || 0) })
        : copy.t('tournament.free'),
      t.max_participants
        ? copy.t('tournament.places', { taken: copy.num(t.current_participants || 0), max: copy.num(t.max_participants) })
        : null,
    ].filter(Boolean).join(' '),
  );

  return buildMetadata({
    locale,
    title: t.tournament_title,
    description,
    path: `/tournaments/${t.slug || slug}`,
    image: t.tournament_banner || t.tournament_logo,
    type: 'article',
    keywords: [t.game, t.game_mode, 'esports tournament', 'Nigeria', t.format_label]
      .filter(Boolean).join(', '),
    // A draft is not published, and a cancelled tournament should stop ranking.
    noindex: Boolean(t.is_draft) || t.status === 'cancelled',
  });
}

/**
 * A team payload with the API's own names first (`name`, `member_count`,
 * `logo`) and the older names kept as fallbacks. Until 30 September 2026 the
 * page read only `team_name`, which the API sends as null, so no team page had
 * a title in a search result or a link preview. scripts/check-ld-shape.mjs
 * builds this from a captured payload so it cannot drift again.
 */
export function normaliseTeam(data) {
  if (data?.__moved || data?.__failed) return data;
  const team = data?.team || data;
  if (!team) return team;
  return {
    ...team,
    team_name: team.name || team.team_name,
    number_of_members: team.member_count ?? team.number_of_members,
    team_logo: team.logo_url || team.logo || team.team_logo,
    team_banner: team.banner_url || team.banner || team.team_banner,
  };
}

/** Metadata for one team. `raw` is the API answer, normalised here. */
export async function teamMetadata(raw, slug) {
  const team = normaliseTeam(raw);
  if (team?.__failed) return unavailableMetadata(slug, `/teams/${slug}`);
  // Moved before missing, as for organisations: a moved answer has no name.
  if (team?.__moved) return missingMetadata('team', team.__moved, { moved: true });
  if (!team || !team.team_name) return missingMetadata('team', `/teams/${slug}`);

  const locale = await currentLocale();
  const { t, n } = recordCopy(locale);
  const game = team.game?.game_title || team.core_game?.game_title || team.game;
  const gameName = typeof game === 'string' ? game : null;
  const place = team.region || team.country;
  const description = clamp(
    team.description
    || [
      gameName ? t('team.withGame', { name: team.team_name, game: gameName }) : t('team.plain', { name: team.team_name }),
      team.number_of_members ? n('team.members', team.number_of_members) : null,
      place ? t('team.based', { place }) : null,
    ].filter(Boolean).join(' '),
  );

  return buildMetadata({
    locale,
    title: team.team_name,
    description,
    path: `/teams/${team.slug || slug}`,
    image: team.team_banner || team.team_logo,
    type: 'profile',
    keywords: [gameName, 'esports team', place, 'Nigeria'].filter(Boolean).join(', '),
  });
}

/** Metadata for one organisation's public profile. */
export async function orgMetadata(raw, slug) {
  const org = raw?.__moved || raw?.__failed ? raw : (raw?.organization || raw);
  if (org?.__failed) return unavailableMetadata(slug, `/organizations/${slug}`);
  // Moved before missing: a moved answer carries no name, so testing the name
  // first described every renamed organisation as gone, noindex.
  if (org?.__moved) return missingMetadata('organization', org.__moved, { moved: true });
  if (!org || !(org.name || org.org_name)) return missingMetadata('organization', `/organizations/${slug}`);

  const locale = await currentLocale();
  const { t, n } = recordCopy(locale);
  const name = org.name || org.org_name;
  const place = org.region || org.location;
  const description = clamp(
    org.bio || org.mission
    || [
      t('organization.plain', { name }),
      org.total_tournaments_hosted ? n('organization.tournaments', org.total_tournaments_hosted) : null,
      place ? t('team.based', { place }) : null,
    ].filter(Boolean).join(' '),
  );

  return buildMetadata({
    locale,
    title: name,
    description,
    path: `/organizations/${org.slug || slug}`,
    image: org.banner || org.logo || null,
    type: 'profile',
  });
}

/**
 * A post has no title of its own, so its opening words stand for one. Seventy
 * characters is what fits on one line of a search result.
 */
const postHeadline = (post) => clamp(post?.body, 70);

/**
 * Metadata for one forum thread. `raw` is the thread detail payload ({thread}).
 *
 * A thread is public content: it is what somebody searches for, and the forum
 * links to every one. So it is described from its own title and opening words
 * and indexed. The payload carries no deleted, hidden or private flag for a
 * thread, so there is nothing to noindex on; a removed thread answers 404 and
 * is described as missing.
 */
export async function threadMetadata(raw, slug) {
  const thread = raw?.__moved || raw?.__failed ? raw : (raw?.thread || raw);
  if (thread?.__failed) return unavailableMetadata(slug, `/community/thread/${slug}`);
  if (thread?.__moved) return missingMetadata('thread', thread.__moved, { moved: true });
  if (!thread?.title) return missingMetadata('thread', `/community/thread/${slug}`);

  const locale = await currentLocale();
  const { t } = recordCopy(locale);
  return buildMetadata({
    locale,
    title: thread.title,
    description: clamp(thread.body) || t('thread.plain', { title: thread.title }),
    path: `/community/thread/${thread.slug || slug}`,
    type: 'article',
    publishedTime: thread.created_at,
  });
}

/**
 * Metadata for one feed post. `raw` is the post detail payload ({post}). Like a
 * thread it is public content and indexed; a post with only a picture has no
 * words, so it is described by its author and the site.
 */
export async function postMetadata(raw, slug) {
  const post = raw?.__moved || raw?.__failed ? raw : (raw?.post || raw);
  if (post?.__failed) return unavailableMetadata(slug, `/community/post/${slug}`);
  if (post?.__moved) return missingMetadata('post', post.__moved, { moved: true });
  if (!post?.id) return missingMetadata('post', `/community/post/${slug}`);

  const locale = await currentLocale();
  const { t } = recordCopy(locale);
  const author = post.author?.full_name || post.author?.username;
  return buildMetadata({
    locale,
    title: postHeadline(post) || t('post.plain'),
    description: clamp(post.body) || t(author ? 'post.by' : 'post.plain', { author }),
    path: `/community/post/${post.slug || slug}`,
    image: post.image || null,
    type: 'article',
    publishedTime: post.created_at,
  });
}

/**
 * Metadata for one circuit (P5). `raw` is the circuit detail payload
 * ({circuit, tiers, tournaments, standings, adjustments}); `slug` the address
 * it was asked for. The description says what it is, its game, how many
 * tournaments count, and who leads, so a link preview and a model reading the
 * page both get the facts.
 */
export async function circuitMetadata(raw, slug) {
  if (raw?.__failed) return unavailableMetadata(slug, `/circuits/${slug}`);
  if (raw?.__moved) return missingMetadata('circuit', raw.__moved, { moved: true });
  const c = raw?.circuit;
  if (!c?.name) return missingMetadata('circuit', `/circuits/${slug}`);

  const locale = await currentLocale();
  const { t, n, num } = recordCopy(locale);
  const counted = (raw.tournaments || []).length;
  const leader = (raw.standings || [])[0];
  const description = clamp(
    c.description
    || [
      t('circuit.plain', { name: c.name }),
      c.game?.title ? t('circuit.game', { game: c.game.title }) : null,
      counted ? n('circuit.tournaments', counted) : null,
      leader?.entrant?.name ? t('circuit.leader', { name: leader.entrant.name, points: num(Number(leader.points)) }) : null,
    ].filter(Boolean).join(' '),
  );

  return buildMetadata({
    locale,
    title: c.name,
    description,
    path: `/circuits/${c.slug || slug}`,
    image: c.game?.logo || null,
  });
}

export async function leagueMetadata(raw, slug) {
  if (raw?.__failed) return unavailableMetadata(slug, `/circuits/leagues/${slug}`);
  if (raw?.__moved) return missingMetadata('league', raw.__moved, { moved: true });
  const l = raw?.league;
  if (!l?.name) return missingMetadata('league', `/circuits/leagues/${slug}`);

  const locale = await currentLocale();
  const { t, n } = recordCopy(locale);
  const count = (raw.divisions || []).length;
  const description = clamp(
    l.description
    || [
      t('league.plain', { name: l.name }),
      l.game?.title ? t('circuit.game', { game: l.game.title }) : null,
      count ? n('league.divisions', count) : null,
      count > 1 ? t('league.moves', { up: l.up, down: l.down }) : null,
    ].filter(Boolean).join(' '),
  );

  return buildMetadata({
    locale,
    title: l.name,
    description,
    path: `/circuits/leagues/${l.slug || slug}`,
    image: l.game?.logo || null,
  });
}

// ---------------------------------------------------------------------------
// Structured data
// ---------------------------------------------------------------------------
//
// JSON-LD rather than microdata, because it does not touch the markup and these
// pages are already dense. Each builder returns null when the record is missing
// the fields that type requires - invalid structured data is penalised, and an
// absent block costs nothing.

export function organizationLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: SITE.legalName,
    alternateName: SITE.name,
    url: SITE.url,
    // /images/vent-logo.png does not exist and never did, so the Organization
    // block has been pointing Google at a 404 for as long as it has existed.
    // A structured-data logo that cannot be fetched is dropped, which is why
    // no logo has ever shown beside V-ENT in a search result.
    logo: absolute('/images/logo_mark_red.png'),
    foundingDate: '2023',
    address: { '@type': 'PostalAddress', addressCountry: 'NG' },
    sameAs: [`https://twitter.com/${SITE.twitter.replace('@', '')}`],
  };
}

export function websiteLd() {
  return {
    '@context': 'https://schema.org',
    '@type': 'WebSite',
    name: SITE.name,
    url: SITE.url,
    inLanguage: LOCALES.map((l) => l.code),
    potentialAction: {
      '@type': 'SearchAction',
      target: { '@type': 'EntryPoint', urlTemplate: `${SITE.url}/search?q={search_term_string}` },
      'query-input': 'required name=search_term_string',
    },
  };
}

export function breadcrumbLd(trail) {
  const items = (trail || []).filter((c) => c && c.name);
  if (items.length < 2) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'BreadcrumbList',
    itemListElement: items.map((crumb, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: crumb.name,
      ...(crumb.path ? { item: absolute(crumb.path) } : {}),
    })),
  };
}

/** A tournament is a SportsEvent. Google understands that type; it has no
 *  concept of an esports bracket. */
export function tournamentLd(t, path) {
  if (!t?.tournament_title || !t?.start_date_and_time) return null;
  const prize = Number(t.prize_pool || 0);
  return {
    '@context': 'https://schema.org',
    '@type': 'SportsEvent',
    name: t.tournament_title,
    description: clamp(t.tournament_description, 300),
    url: absolute(path),
    startDate: t.start_date_and_time,
    ...(t.end_date_and_time ? { endDate: t.end_date_and_time } : {}),
    eventStatus:
      t.status === 'cancelled'
        ? 'https://schema.org/EventCancelled'
        : 'https://schema.org/EventScheduled',
    eventAttendanceMode:
      t.tournament_type === 'physical'
        ? 'https://schema.org/OfflineEventAttendanceMode'
        : t.tournament_type === 'hybrid'
          ? 'https://schema.org/MixedEventAttendanceMode'
          : 'https://schema.org/OnlineEventAttendanceMode',
    location:
      t.tournament_type === 'physical' && t.tournament_location
        ? { '@type': 'Place', name: t.tournament_location,
            address: { '@type': 'PostalAddress', addressLocality: t.tournament_location } }
        : { '@type': 'VirtualLocation', url: absolute(path) },
    ...(t.tournament_banner ? { image: [t.tournament_banner] } : {}),
    ...(t.tournament_creator?.username
      ? { organizer: { '@type': 'Person', name: t.tournament_creator.full_name
          || t.tournament_creator.username } }
      : {}),
    ...(prize > 0 ? { award: `${prize.toLocaleString()} VENT COINS prize pool` } : {}),
    offers: {
      '@type': 'Offer',
      url: absolute(path),
      price: t.entry_fee === 'Paid' ? Number(t.entry_fee_price || 0) : 0,
      priceCurrency: 'NGN',
      availability:
        t.status === 'cancelled' || t.status === 'completed'
          ? 'https://schema.org/SoldOut'
          : 'https://schema.org/InStock',
      validFrom: t.start_date_and_time,
    },
  };
}

/** The party games of an event (inbox 434) as sub-events, for a reader of the
 *  markup. Only a game with a time is one: schema.org's Event needs a start,
 *  and invalid structured data is worse than none. Names are the English ones,
 *  like the rest of the record's markup. */
export function gameSubEvents(games, e, path, names = {}) {
  if (!Array.isArray(games)) return [];
  return games
    .filter((g) => g && g.starts_at && g.status !== 'off')
    .map((g) => {
      const name = (g.catalogue_key && names[g.catalogue_key]) || g.custom?.name;
      if (!name) return null;
      return {
        '@type': 'Event',
        name,
        startDate: g.starts_at,
        url: absolute(`${path}?tab=games`),
        location: e?.location
          ? { '@type': 'Place', name: g.place ? `${g.place}, ${e.location}` : e.location,
              address: { '@type': 'PostalAddress', addressLocality: e.location,
                         ...(isForeign(eventCurrency(e)) ? {} : { addressCountry: 'NG' }) } }
          : { '@type': 'VirtualLocation', url: absolute(path) },
        ...(g.places ? { maximumAttendeeCapacity: g.places } : {}),
      };
    })
    .filter(Boolean);
}

export function eventLd(e, path, games = null, gameNames = {}) {
  const name = e?.name || e?.title;
  if (!name) return null;
  const start = eventStart(e) || e.reg_start_date;
  if (!start) return null;
  const tiers = eventTiers(e);
  const end = eventEnd(e);
  return {
    '@context': 'https://schema.org',
    '@type': 'Event',
    name,
    description: clamp(e.desc || e.description, 300),
    url: absolute(path),
    startDate: start,
    ...(end ? { endDate: end } : {}),
    // An adults-only event says so where a reader of the markup can see it.
    ...(Number(e.min_age) >= 18 ? { typicalAgeRange: '18-' } : {}),
    eventStatus: e.is_active === false
      ? 'https://schema.org/EventCancelled'
      : 'https://schema.org/EventScheduled',
    eventAttendanceMode:
      e.event_type === 'physical'
        ? 'https://schema.org/OfflineEventAttendanceMode'
        : e.event_type === 'hybrid'
          ? 'https://schema.org/MixedEventAttendanceMode'
          : 'https://schema.org/OnlineEventAttendanceMode',
    location: e.location
      ? { '@type': 'Place', name: e.location,
          address: { '@type': 'PostalAddress', addressLocality: e.location,
                     ...(isForeign(eventCurrency(e)) ? {} : { addressCountry: 'NG' }) } }
      : { '@type': 'VirtualLocation', url: e.event_link || absolute(path) },
    ...(e.banner ? { image: [e.banner] } : {}),
    ...(gameSubEvents(games, e, path, gameNames).length
      ? { subEvent: gameSubEvents(games, e, path, gameNames) } : {}),
    ...(e.creator?.username
      ? { organizer: { '@type': 'Person', name: e.creator.full_name || e.creator.username } }
      : {}),
    ...(tiers.length
      ? {
        offers: tiers.map((tier) => ({
          '@type': 'Offer',
          name: tier.name,
          price: Number(tier.price || 0),
          // What the tier is priced in (inbox 642): GBP for a Glasgow night.
          priceCurrency: tier.currency || eventCurrency(e),
          url: absolute(path),
          availability:
            tierLeft(tier) > 0
              ? 'https://schema.org/InStock'
              : 'https://schema.org/SoldOut',
        })),
      }
      : {}),
  };
}

export function teamLd(team, path) {
  const teamName = team?.name || team?.team_name;
  if (!teamName) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'SportsTeam',
    name: teamName,
    url: absolute(path),
    ...(team.description ? { description: clamp(team.description, 300) } : {}),
    ...(team.team_logo ? { logo: team.team_logo } : {}),
    ...(team.game?.game_title ? { sport: team.game.game_title } : {}),
    ...(team.number_of_members ? { numberOfEmployees: team.number_of_members } : {}),
  };
}

export function personLd(user, path) {
  if (!user?.username) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'ProfilePage',
    mainEntity: {
      '@type': 'Person',
      name: user.full_name || user.username,
      alternateName: user.username,
      url: absolute(path),
      ...(user.profile_picture ? { image: user.profile_picture } : {}),
      ...(user.description ? { description: clamp(user.description, 300) } : {}),
      ...(user.country ? { homeLocation: { '@type': 'Place', name: user.country } } : {}),
    },
  };
}

export function orgLd(org, path) {
  const orgName = org?.name || org?.org_name;
  if (!orgName) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'Organization',
    name: orgName,
    url: absolute(path),
    ...(org.bio ? { description: clamp(org.bio, 300) } : {}),
    ...(org.logo ? { logo: org.logo } : {}),
    ...(org.location || org.region
      ? { address: { '@type': 'PostalAddress', addressLocality: org.location || org.region } }
      : {}),
  };
}

/**
 * A circuit's ranking as an ItemList (P5): position, name and points, best
 * first, so the standings are readable as data and not only as a table.
 */
export function circuitLd(data, path) {
  const c = data?.circuit;
  if (!c?.name) return null;
  const rows = (data.standings || []).slice(0, 50);
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: c.name,
    url: absolute(path),
    ...(c.description ? { description: clamp(c.description, 300) } : {}),
    itemListOrder: 'https://schema.org/ItemListOrderDescending',
    numberOfItems: rows.length,
    itemListElement: rows.map((r) => {
      const profile = r.entrant?.type === 'team'
        ? (r.entrant?.slug ? `/teams/${r.entrant.slug}` : null)
        : (r.entrant?.handle ? `/u/${r.entrant.handle}` : null);
      return {
        '@type': 'ListItem',
        position: r.position,
        name: `${r.entrant?.name || ''} (${r.points} points)`.trim(),
        ...(profile ? { url: absolute(profile) } : {}),
      };
    }),
  };
}

/** A league (P5d): its divisions, top first, each a ranking of its own. */
export function leagueLd(data, path) {
  const l = data?.league;
  if (!l?.name) return null;
  const divisions = data.divisions || [];
  return {
    '@context': 'https://schema.org',
    '@type': 'ItemList',
    name: l.name,
    url: absolute(path),
    ...(l.description ? { description: clamp(l.description, 300) } : {}),
    itemListOrder: 'https://schema.org/ItemListOrderAscending',
    numberOfItems: divisions.length,
    itemListElement: divisions.map((d, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: d.season ? `${d.name}, ${d.season}` : d.name,
      url: absolute(`/circuits/${d.slug}`),
    })),
  };
}

// One InteractionCounter per count the payload really carries, so a count the
// payload does not send is left out of the markup rather than written as zero.
const counter = (type, count) => ({
  '@type': 'InteractionCounter',
  interactionType: `https://schema.org/${type}`,
  userInteractionCount: count,
});

/** A forum thread, from the fields the thread payload really carries. */
export function threadLd(thread, path) {
  if (!thread?.title) return null;
  const author = thread.author?.full_name || thread.author?.username;
  const stats = [
    thread.upvotes != null ? counter('LikeAction', thread.upvotes) : null,
    thread.reply_count != null ? counter('CommentAction', thread.reply_count) : null,
  ].filter(Boolean);
  return {
    '@context': 'https://schema.org',
    '@type': 'DiscussionForumPosting',
    headline: thread.title,
    url: absolute(path),
    ...(thread.body ? { articleBody: clamp(thread.body, 500) } : {}),
    ...(thread.created_at ? { datePublished: thread.created_at } : {}),
    ...(author ? { author: { '@type': 'Person', name: author } } : {}),
    ...(stats.length ? { interactionStatistic: stats } : {}),
  };
}

/** A feed post, from the fields the post payload really carries. */
export function postLd(post, path) {
  if (!post?.id) return null;
  const author = post.author?.full_name || post.author?.username;
  const headline = postHeadline(post);
  const stats = [
    post.like_count != null ? counter('LikeAction', post.like_count) : null,
    post.comment_count != null ? counter('CommentAction', post.comment_count) : null,
  ].filter(Boolean);
  return {
    '@context': 'https://schema.org',
    '@type': 'SocialMediaPosting',
    ...(headline ? { headline } : {}),
    url: absolute(path),
    ...(post.body ? { articleBody: clamp(post.body, 500) } : {}),
    ...(post.image ? { image: post.image } : {}),
    ...(post.created_at ? { datePublished: post.created_at } : {}),
    ...(author ? { author: { '@type': 'Person', name: author } } : {}),
    ...(stats.length ? { interactionStatistic: stats } : {}),
  };
}

export function faqLd(pairs) {
  const items = (pairs || []).filter((p) => p?.q && p?.a);
  if (!items.length) return null;
  return {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: items.map(({ q, a }) => ({
      '@type': 'Question',
      name: q,
      acceptedAnswer: { '@type': 'Answer', text: a },
    })),
  };
}
