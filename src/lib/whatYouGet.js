// The one sentence under a page's h1, built from the record, and the numbers a
// price is measured against (inbox 723, owner rule R93).
//
// Only what the record holds. No slogan, no comparison with anything this site
// cannot show on the same page. Pure and import free: each function answers
// `{key, values}` (or null), and components/ladder/words.js writes it in the
// reader's language. scripts/check-promises.mjs proves both directions.

const at = (value) => {
  const d = value ? new Date(value) : null;
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

/** Calendar days an event runs over, on the reader's clock. 0 with no start. */
export function eventDays(event) {
  const from = at(event?.start_date);
  if (!from) return 0;
  const to = at(event?.end_date) || from;
  const a = new Date(from.getFullYear(), from.getMonth(), from.getDate());
  const b = new Date(to.getFullYear(), to.getMonth(), to.getDate());
  return Math.max(Math.round((b - a) / 86400000) + 1, 1);
}

export function eventPlace(event) {
  const venue = String(event?.venue_name || '').trim();
  const location = String(event?.location || '').trim();
  if (!venue) return location;
  if (!location || location.toLowerCase().includes(venue.toLowerCase())) return location || venue;
  return `${venue}, ${location}`;
}

export function eventGets(event) {
  const n = eventDays(event);
  if (!n || event.status === 'cancelled') return null;
  const values = { n, from: event.start_date, to: event.end_date || event.start_date };
  const span = n === 1 ? 'OneDay' : 'Days';
  if (event.event_type === 'virtual') return { key: `event${span}Online`, values };
  const place = eventPlace(event);
  return place
    ? { key: `event${span}At`, values: { ...values, place } }
    : { key: `event${span}`, values };
}

/** The first place row of a tournament's prize table, when it is worth anything. */
export function firstPlace(tournament) {
  const rows = tournament?.prize_distribution?.length
    ? tournament.prize_distribution : tournament?.prize_distributions;
  const row = (rows || []).find((r) => String(r.position) === '1');
  return row && (Number(row.prize) > 0 || Number(row.amount) > 0) ? row : null;
}

export function tournamentGets(tournament) {
  if (!tournament || tournament.status === 'cancelled') return null;
  const n = Number(tournament.max_participants) || 0;
  const first = firstPlace(tournament);
  const who = { team: 'Teams', individual: 'Players' }[tournament.tournament_access] || 'Entrants';
  if (n > 1 && first) return { key: `tournament${who}Prize`, values: { n, first } };
  if (n > 1) return { key: `tournament${who}`, values: { n } };
  if (first) return { key: 'tournamentPrize', values: { first } };
  const date = tournament.start_date || tournament.start_date_and_time;
  if (date && tournament.game) {
    return { key: 'tournamentPlain', values: { game: tournament.game, date } };
  }
  return null;
}

export function stallGets(stall) {
  const n = (stall?.products || []).length;
  if (!n) return null;
  const booth = stall.booth_number || stall.booth;
  const one = n === 1 ? 'One' : '';
  return booth ? { key: `stall${one}At`, values: { n, booth } } : { key: `stall${one}`, values: { n } };
}

export function listingGets(listing) {
  const seller = listing?.seller?.full_name || listing?.seller?.username;
  if (!seller) return null;
  const where = String(listing.location || '').trim();
  const stock = listing.kind === 'sale' && Number(listing.quantity) > 0;
  const key = `${stock ? 'listingSale' : 'listingOffer'}${where ? 'Where' : ''}`;
  return { key, values: { seller, where, n: Number(listing.quantity) || 0 } };
}

export function membershipGets(plan) {
  const seller = plan?.seller?.name;
  if (!seller) return null;
  const given = [...(plan.benefits || []), ...(plan.implied_benefits || [])
    .filter((k) => !(plan.benefits || []).some((b) => b.key === k))
    .map((key) => ({ key, value: 0 }))];
  const n = given.length;
  if (!n) return { key: 'member', values: { seller } };
  return { key: n === 1 ? 'memberOne' : 'memberMany', values: { seller, n } };
}

export function premiumGets(offer) {
  const n = (offer?.features || []).length;
  if (!n) return null;
  return { key: n === 1 ? 'premiumOne' : 'premium', values: { n } };
}

const onSale = (tiers) => (tiers || []).filter((t) => Number(t.available) > 0);
// What it costs now (`price_local`), never the list price an early bird left behind.
const amount = (t) => (t.is_free ? 0 : Number(t.price_local) || 0);

/** The cheapest ticket still on sale, and whether there are other prices. */
export function cheapestTier(tiers) {
  const open = onSale(tiers);
  if (!open.length) return null;
  const tier = open.reduce((low, t) => (amount(t) < amount(low) ? t : low));
  return { tier, several: open.some((t) => amount(t) !== amount(tier)) };
}

/** A year against twelve single months, only when the year really is less. */
export function yearAgainstMonths(monthly, yearly) {
  const m = Number(monthly) || 0;
  const y = Number(yearly) || 0;
  return m > 0 && y > 0 && y < m * 12 ? { yearly: y, months: m * 12 } : null;
}
