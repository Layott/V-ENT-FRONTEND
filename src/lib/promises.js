// What a page may promise beside its buy button (inbox 723, owner rule R93).
//
// Every promise is here, and each one names the setting or the job that keeps
// it on the server. No setting, no sentence. Pure and import free, so
// scripts/check-promises.mjs can prove both directions with plain node.
// The sentences themselves are in components/ladder/words.js.

const OVER = ['cancelled', 'completed', 'ended'];
const over = (record) => OVER.includes(record?.status) || record?.is_active === false;

const say = (key, values = {}) => ({ key, values });

/**
 * @param event  the event as view-event gives it
 * @param tiers  its ticket types as the page holds them (`is_free`, `price`,
 *               `price_local`)
 */
export function eventPromises(event, tiers = [], { ended = false } = {}) {
  if (!event || ended || over(event)) return [];
  const paid = tiers.some((t) => !t.is_free && (Number(t.price) > 0 || Number(t.price_local) > 0));
  // vent_event/refunds.py `refund_event`: every cancel path calls it.
  return paid ? [say('eventCalledOff')] : [];
}

export function tournamentPromises(tournament) {
  if (!tournament || over(tournament)) return [];
  // No fee is taken from somebody whose event ticket is the entry.
  const paid = tournament.entry_fee === 'Paid' && Number(tournament.entry_fee_price) > 0
    && !tournament.entry_covered_by_ticket && !tournament.entry_needs_ticket;
  if (!paid) return [];
  const out = [
    // The organiser's cancel and the admin's both call `refund_entry`.
    say('tournamentCalledOff'),
  ];
  // vent_tournament/views_access.py: a declined paid entry gets it all back.
  if (tournament.approve_registrations) out.push(say('tournamentDeclined'));
  // vent_tournament/views_checkin.py: refunded only when the organiser set
  // both, and `keep_refund_promise` stops them taking it back once paid.
  const options = tournament.options || {};
  if (Number(options.check_in_minutes) > 0 && options.forfeit_without_check_in
      && options.refund_no_shows) {
    out.push(say('tournamentNoShow'));
  }
  return out;
}

/** The stall's own refund rule (`Vendor.refund_policy`, read by `shop.refund_refusal`). */
export function stallPromises(stall) {
  if (!stall || (stall.status && !['approved', 'live'].includes(stall.status))) return [];
  const key = {
    none: 'stallNoRefund',
    until_event_start: 'stallUntilStart',
    until_collected: 'stallUntilCollected',
  }[stall.refund_policy];
  return key ? [say(key)] : [];
}

/** vent_marketplace/holds.py: hold, refund (also the buyer's cancel), dispute. */
export function listingPromises(listing) {
  if (!listing || listing.status !== 'active' || !(Number(listing.price) > 0)) return [];
  return [say('listingHeld'), say('listingCallOff'), say('listingDispute')];
}

export function membershipPromises(plan) {
  if (!plan || plan.status !== 'public') return [];
  // vent_billing/lifecycle.py `cancel`: access runs to the end of the period.
  if (plan.is_free) return [say('memberLeaveFree')];
  const out = [say('memberCancel')];
  if (Number(plan.trial_days) > 0) out.push(say('memberTrial', { days: Number(plan.trial_days) }));
  return out;
}

/** vent_auth/premium_sale.py `buy` takes once; `expire_premium` ends it. */
export function premiumPromises(offer) {
  return offer?.on_sale ? [say('premiumOnce')] : [];
}
