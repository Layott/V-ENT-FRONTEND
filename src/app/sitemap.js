import { LOCALES, absolute } from '@/lib/seo';

// The sitemap is generated from what is actually live, not hand-maintained.
//
// A hand-written list goes stale the first week and then quietly lies: it keeps
// offering tournaments that finished in March and never mentions the one that
// opened this morning. This asks the API and builds the list each time it is
// revalidated.
//
// Only public things go in. Wallets, settings, admin and anything behind a
// login are excluded here as well as being noindex, because a sitemap is a
// positive claim that a URL is worth crawling.

const API = process.env.NEXT_PUBLIC_API_URL || '';

export const revalidate = 3600;   // an hour; content here does not change by the minute

async function readList(path) {
  if (!API) return [];
  try {
    const res = await fetch(`${API}${path}`, { next: { revalidate } });
    if (!res.ok) return [];
    const body = await res.json();
    if (body?.status !== 'success') return [];
    const data = body.data ?? {};
    if (Array.isArray(data)) return data;
    // The list endpoints return grouped shapes ({featured, new, by_game}) as
    // often as flat ones, so flatten whatever arrays are present and de-dupe.
    const out = [];
    const seen = new Set();
    for (const value of Object.values(data)) {
      if (!Array.isArray(value)) continue;
      for (const item of value) {
        const key = item?.slug || item?.id || item?.tournament_id || item?.event_id || item?.username;
        if (key && !seen.has(key)) { seen.add(key); out.push(item); }
      }
    }
    return out;
  } catch {
    return [];
  }
}

/** Whether crowd games are switched on: their pages are listed only then. */
async function crowdGamesOpen() {
  try {
    const res = await fetch(`${API}/auth/platform/modules/`, { next: { revalidate } });
    return Boolean((await res.json())?.data?.feature_flags?.crowd_games_enabled);
  } catch {
    return false;
  }
}

// One row per language.
//
// A page that exists in three languages is three addresses, and a sitemap that
// names only the English one leaves the other two to be found by luck. Each row
// also carries the full alternates set, which is what tells a search engine the
// three are the same page rather than three thin duplicates.
const entry = (path, { changeFrequency = 'weekly', priority = 0.5, lastModified } = {}) => {
  const withLocale = (p, code) => (code === 'en'
    ? p
    : (p === '/' ? `/${code}` : `/${code}${p}`));
  const alternates = {
    languages: Object.fromEntries(
      LOCALES.map((l) => [l.hreflang, absolute(withLocale(path, l.code))]),
    ),
  };
  return LOCALES.map((l) => ({
    url: absolute(withLocale(path, l.code)),
    lastModified: lastModified ? new Date(lastModified) : new Date(),
    changeFrequency,
    // The English page is the one to rank first when everything else is equal.
    priority: l.code === 'en' ? priority : Math.max(0.1, priority - 0.1),
    alternates,
  }));
};

export default async function sitemap() {
  // Pages that exist regardless of content.
  const staticPages = [
    entry('/', { changeFrequency: 'daily', priority: 1 }),
    entry('/tournaments', { changeFrequency: 'hourly', priority: 0.9 }),
    entry('/events', { changeFrequency: 'hourly', priority: 0.9 }),
    entry('/teams', { changeFrequency: 'daily', priority: 0.8 }),
    entry('/organizations', { changeFrequency: 'daily', priority: 0.7 }),
    entry('/community', { changeFrequency: 'hourly', priority: 0.7 }),
    entry('/rankings', { changeFrequency: 'daily', priority: 0.6 }),
    // Seasons of tournaments ranked as one competition (P5).
    entry('/circuits', { changeFrequency: 'daily', priority: 0.6 }),
    // Modules that are announced but not open yet. They are listed because
    // each one says plainly what it will be and when, and somebody searching
    // for "V-ENT shop" should reach that rather than nothing at all. Low
    // priority: they are promises, not content.
    // The anime module is BUILT and closed. Its public pages are listed
    // because each says plainly what it is, and somebody searching for
    // "V-ENT manga" should reach that rather than nothing. The reader and the
    // rooms are NOT listed: a chapter is the paid thing and a room is a
    // private address that doubles as its own invitation.
    entry('/anime', { changeFrequency: 'weekly', priority: 0.4 }),
    entry('/anime/manga', { changeFrequency: 'daily', priority: 0.5 }),
    entry('/anime/battles', { changeFrequency: 'weekly', priority: 0.4 }),
    entry('/anime/rooms', { changeFrequency: 'daily', priority: 0.3 }),
    entry('/marketplace', { changeFrequency: 'monthly', priority: 0.3 }),
    entry('/shop', { changeFrequency: 'monthly', priority: 0.3 }),
    entry('/wager', { changeFrequency: 'monthly', priority: 0.2 }),
    // Not /partners: that is somebody's own partner area (apply, waiting,
    // keys) and serves noindex, so listing it told Google two opposite things
    // (check-search, 16 October 2026). The API reference below is the page
    // an integrator searches for.
    // What V-ENT costs, and where to say what is wrong. Both are things
    // somebody searches for by name before they commit to a platform.
    entry('/pricing', { changeFrequency: 'monthly', priority: 0.6 }),
    // What premium costs and what it switches on. Public for the same reason
    // /pricing is: the person deciding whether to pay is the whole audience,
    // and a price behind a sign-in wall reaches none of them.
    entry('/premium', { changeFrequency: 'weekly', priority: 0.6 }),
    // What opens next, in order (inbox 421): the answer to "what is V-ENT
    // building", which people and models ask by name.
    entry('/roadmap', { changeFrequency: 'monthly', priority: 0.5 }),
    // How every tournament format works, each with its explainer (inbox
    // 476): what somebody looks up by name before choosing one.
    entry('/formats', { changeFrequency: 'monthly', priority: 0.5 }),
    // The ready overlays (inbox 725): searched for by what they show, "free
    // score bar overlay", "tournament bracket overlay for OBS".
    entry('/overlays', { changeFrequency: 'weekly', priority: 0.6 }),
    entry('/feedback', { changeFrequency: 'monthly', priority: 0.3 }),
    // The API reference is how an integrator finds V-ENT at all, so it is worth
    // more in search than the application form it points at.
    entry('/partners/docs', { changeFrequency: 'monthly', priority: 0.5 }),
    // The guide for game studios, which a studio searches for by name.
    entry('/partners/docs/studios', { changeFrequency: 'monthly', priority: 0.5 }),
    entry('/login', { changeFrequency: 'yearly', priority: 0.3 }),
    entry('/signup', { changeFrequency: 'yearly', priority: 0.4 }),
    entry('/privacy-policy', { changeFrequency: 'yearly', priority: 0.2 }),
    entry('/terms', { changeFrequency: 'yearly', priority: 0.2 }),
  ];
  // Games people watching a stream play on their phones (inbox 764).
  if (await crowdGamesOpen()) {
    staticPages.push(entry('/crowd-games', { changeFrequency: 'weekly', priority: 0.6 }),
      entry('/play', { changeFrequency: 'monthly', priority: 0.5 }));
  }

  const [tournaments, events, teams, clubs, organizations, plans, profiles, series, battles, circuits, leagues, threads, posts, overlays] = await Promise.all([
    readList('/tournament/get-all-tournaments/'),
    readList('/event/get-all-events/'),
    readList('/team/get-all-teams/'),
    readList('/club/list/'),
    readList('/organization/list/'),
    readList('/billing/plans/public/'),
    // Every profile whose owner left "show in search" on and anybody may
    // view (inbox 460). The most linkable page the platform has, and the
    // sitemap named none of them.
    readList('/users/indexable/'),
    // The anime module answers nothing while it is closed, so these lists are
    // empty until it opens and then fill on their own.
    readList('/anime/series/'),
    readList('/anime/battles/'),
    // Published circuits only: the list endpoint answers nothing else
    // to a caller with no session (P5).
    readList('/circuits/'),
    // Published leagues of division circuits (P5d), the same way.
    readList('/circuits/leagues/'),
    // The newest page of each only (the list endpoints take no page past the
    // first 10), so these name the newest threads and posts. Older ones are
    // reached through the forum and through links, and found from there.
    readList('/thread/list/'),
    readList('/post/list/'),
    // Every ready overlay has a page of its own.
    readList('/tournament/overlay-library/'),
  ]);

  const tournamentPages = tournaments
    .filter((t) => t?.slug && !t.is_draft)
    .map((t) => entry(`/tournaments/${t.slug}`, {
      changeFrequency: 'daily',
      priority: 0.8,
      lastModified: t.updated_at || t.start_date_and_time || t.start_date,
    }));

  const eventPages = events
    .filter((e) => e?.slug && e.is_active !== false)
    .map((e) => entry(`/events/${e.slug}`, {
      changeFrequency: 'daily',
      priority: 0.8,
      lastModified: e.last_updated || e.event_date,
    }));

  // The run of show, where an organiser has published one. Its own address
  // rather than a fragment of the event page, because it is a document people
  // search for by name ("rivalry series run of show") and share on its own.
  // Only `public` sheets carry the flag; a link only one is unlisted by
  // definition and must never reach a sitemap.
  const runOfShowPages = [
    ...tournaments
      .filter((t) => t?.slug && !t.is_draft && t.has_run_of_show)
      .map((t) => entry(`/tournaments/${t.slug}/run-of-show`, {
        changeFrequency: 'daily',
        priority: 0.5,
      })),
    ...events
      .filter((e) => e?.slug && e.is_active !== false && e.has_run_of_show)
      .map((e) => entry(`/events/${e.slug}/run-of-show`, {
        changeFrequency: 'daily',
        priority: 0.5,
      })),
  ];

  // Every open stall, at its named address. A stall is a page people search
  // for by the trader's name, and it was reachable only through a query
  // string that canonicalised every stall to one URL (18 September 2026).
  // One request per listed event, capped. An event with stalls also gets its
  // stalls page, the one people open to see what is on sale there.
  const stallPages = (await Promise.all(
    events
      .filter((e) => e?.slug && e.is_active !== false)
      .slice(0, 60)
      .map(async (e) => {
        const got = (await readList(`/event/${encodeURIComponent(e.slug)}/vendors/`))
          .filter((v) => v?.slug);
        if (!got.length) return [];
        return [
          entry(`/events/${e.slug}/stalls`, { changeFrequency: 'daily', priority: 0.5 }),
          ...got.map((v) => entry(`/events/${e.slug}/stall/${v.slug}`, {
            changeFrequency: 'daily',
            priority: 0.5,
          })),
        ];
      }),
  )).flat();

  const teamPages = teams
    .filter((t) => t?.slug)
    .map((t) => entry(`/teams/${t.slug}`, { changeFrequency: 'weekly', priority: 0.6 }));

  // Clubs are withdrawn (CEO, 7 September 2026), so there is nothing at
  // /community/club to find. Listing a route that 404s is worse than listing
  // nothing.
  const clubPages = [];

  // A circuit's ranking changes every time one of its tournaments finishes.
  const circuitPages = circuits
    .filter((c) => c?.slug && c.is_published !== false)
    .map((c) => entry(`/circuits/${c.slug}`, { changeFrequency: 'daily', priority: 0.6 }));
  const leaguePages = leagues
    .filter((l) => l?.slug && l.is_published !== false)
    .map((l) => entry(`/circuits/leagues/${l.slug}`, { changeFrequency: 'daily', priority: 0.6 }));

  const orgPages = organizations
    .filter((o) => o?.slug)
    .map((o) => entry(`/organizations/${o.slug}`, {
      changeFrequency: 'weekly',
      priority: 0.6,
    }));

  // A membership an organiser sells. Public and worth finding: somebody
  // deciding whether to join is exactly the reader a search result reaches,
  // and the endpoint only ever returns plans that are actually public.
  const planPages = plans
    .filter((p) => p?.slug)
    .map((p) => entry(`/plans/${p.slug}`, {
      changeFrequency: 'weekly',
      priority: 0.5,
      lastModified: p.updated_at,
    }));

  const profilePages = profiles
    .filter((p) => p?.username)
    .map((p) => entry(`/u/${p.username}`, {
      changeFrequency: 'weekly',
      priority: 0.5,
      lastModified: p.updated_at,
    }));

  const seriesPages = series
    .filter((m) => m?.slug)
    .map((m) => entry(`/anime/manga/${m.slug}`, { changeFrequency: 'weekly', priority: 0.4 }));

  const battlePages = battles
    .filter((b) => b?.slug)
    .map((b) => entry(`/anime/battles/${b.slug}`, { changeFrequency: 'weekly', priority: 0.3 }));

  // Forum threads and feed posts are public content and are what people share,
  // so the newest of each are listed. Each carries its own slug.
  const threadPages = threads
    .filter((t) => t?.slug)
    .map((t) => entry(`/community/thread/${t.slug}`, {
      changeFrequency: 'daily',
      priority: 0.5,
      lastModified: t.last_activity_at || t.created_at,
    }));

  const postPages = posts
    .filter((p) => p?.slug)
    .map((p) => entry(`/community/post/${p.slug}`, {
      changeFrequency: 'weekly',
      priority: 0.4,
      lastModified: p.created_at,
    }));

  const overlayPages = overlays
    .filter((f) => f?.slug && f.says)
    .map((f) => entry(`/overlays/${f.slug}`, { changeFrequency: 'monthly', priority: 0.4 }));

  // entry() returns one row per language, so the lists arrive nested.
  return [...staticPages, ...tournamentPages, ...eventPages, ...runOfShowPages,
          ...stallPages, ...teamPages, ...clubPages, ...orgPages, ...threadPages, ...postPages, ...circuitPages, ...leaguePages, ...planPages,
          ...profilePages, ...seriesPages, ...battlePages, ...overlayPages].flat();
}
