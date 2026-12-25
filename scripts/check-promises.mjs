// A page never promises what its record does not (inbox 723, owner rule R93).
//
//   node scripts/check-promises.mjs --self-test
//
// Both directions, per page: a set rule gives its sentence, a missing rule
// gives none. Also the sentence under the h1 (lib/whatYouGet.js), and that
// every key the two libraries can answer has a sentence in words.js.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  eventPromises, tournamentPromises, stallPromises, listingPromises,
  membershipPromises, premiumPromises,
} from '../src/lib/promises.js';
import * as gets from '../src/lib/whatYouGet.js';

const keys = (list) => list.map((p) => p.key);
let count = 0;
const is = (actual, expected, what) => { assert.deepEqual(actual, expected, what); count += 1; };

const paidTier = { is_free: false, price: 5, price_ngn: 5000, available: 10 };
const freeTier = { is_free: true, price: 0, available: 10 };
is(keys(eventPromises({ status: 'live' }, [paidTier])), ['eventCalledOff'], 'paid event');
is(keys(eventPromises({ status: 'live' }, [freeTier])), [], 'free event');
is(keys(eventPromises({ status: 'cancelled' }, [paidTier])), [], 'cancelled event');
is(keys(eventPromises({ status: 'live' }, [paidTier], { ended: true })), [], 'finished event');

const paid = { entry_fee: 'Paid', entry_fee_price: '5', options: {} };
is(keys(tournamentPromises(paid)), ['tournamentCalledOff'], 'paid entry, no other rule');
is(keys(tournamentPromises({ ...paid, approve_registrations: true })),
  ['tournamentCalledOff', 'tournamentDeclined'], 'approval');
const checkIn = { check_in_minutes: 30, forfeit_without_check_in: true, refund_no_shows: true };
is(keys(tournamentPromises({ ...paid, options: checkIn })),
  ['tournamentCalledOff', 'tournamentNoShow'], 'no show refund set');
for (const off of Object.keys(checkIn)) {
  is(keys(tournamentPromises({ ...paid, options: { ...checkIn, [off]: 0 } })),
    ['tournamentCalledOff'], `no show refund without ${off}`);
}
is(keys(tournamentPromises({ entry_fee: 'Free', entry_fee_price: '0', approve_registrations: true })), [], 'free entry');
is(keys(tournamentPromises({ ...paid, entry_covered_by_ticket: true })), [], 'ticket is the entry');
is(keys(tournamentPromises({ ...paid, status: 'completed' })), [], 'finished tournament');

is(keys(stallPromises({ status: 'approved', refund_policy: 'none' })), ['stallNoRefund']);
is(keys(stallPromises({ status: 'live', refund_policy: 'until_event_start' })), ['stallUntilStart']);
is(keys(stallPromises({ status: 'approved', refund_policy: 'until_collected' })), ['stallUntilCollected']);
is(keys(stallPromises({ status: 'approved' })), [], 'no refund rule, no sentence');
is(keys(stallPromises({ status: 'pending', refund_policy: 'none' })), [], 'stall not open');

is(keys(listingPromises({ status: 'active', price: 4 })), ['listingHeld', 'listingCallOff', 'listingDispute']);
is(keys(listingPromises({ status: 'sold', price: 4 })), []);
is(keys(listingPromises({ status: 'active', price: 0 })), []);

is(keys(membershipPromises({ status: 'public' })), ['memberCancel']);
is(membershipPromises({ status: 'public', trial_days: 7 })[1], { key: 'memberTrial', values: { days: 7 } });
is(keys(membershipPromises({ status: 'public', is_free: true, trial_days: 7 })), ['memberLeaveFree']);
is(keys(membershipPromises({ status: 'draft' })), []);
is(keys(premiumPromises({ on_sale: true })), ['premiumOnce']);
is(keys(premiumPromises({ on_sale: false })), []);

const two = { start_date: '2027-06-05T10:00:00', end_date: '2027-06-06T18:00:00', venue_name: 'Landmark Centre', location: 'Lagos' };
is(gets.eventGets(two).key, 'eventDaysAt');
is(gets.eventGets(two).values.n, 2);
is(gets.eventGets(two).values.place, 'Landmark Centre, Lagos');
is(gets.eventGets({ ...two, event_type: 'virtual' }).key, 'eventDaysOnline');
is(gets.eventGets({ start_date: two.start_date }).key, 'eventOneDay');
is(gets.eventGets({ venue_name: 'Landmark Centre' }), null, 'no date, no sentence');
const prize = [{ position: 1, prize: '200', currency: 'VC' }];
is(gets.tournamentGets({ max_participants: 16, tournament_access: 'individual', prize_distribution: prize }).key, 'tournamentPlayersPrize');
is(gets.tournamentGets({ max_participants: 16, tournament_access: 'team' }).key, 'tournamentTeams');
is(gets.tournamentGets({ prize_distribution: prize }).key, 'tournamentPrize');
is(gets.tournamentGets({}), null);
is(gets.tournamentGets({ status: 'cancelled', prize_distribution: prize }), null, 'a cancelled cup gives nothing');
is(gets.eventGets({ ...two, status: 'cancelled' }), null, 'a cancelled event gives nothing');
is(gets.firstPlace({ prize_distribution: [{ position: 2, prize: '5' }] }), null);
is(gets.stallGets({ products: [] }), null);
is(gets.stallGets({ products: [1], booth: 'A4' }).key, 'stallOneAt');
is(gets.listingGets({ kind: 'sale', quantity: 3, location: 'Lagos', seller: { username: 'ada' } }).key, 'listingSaleWhere');
is(gets.listingGets({}), null);
is(gets.membershipGets({ seller: { name: 'Gemini' }, benefits: [{ key: 'a' }], implied_benefits: ['a', 'b'] }).values.n, 2);
is(gets.premiumGets({ features: [] }), null);
is(gets.yearAgainstMonths(5, 50), { yearly: 50, months: 60 });
is(gets.yearAgainstMonths(5, 60), null, 'a year that is not cheaper is not a comparison');
is(gets.yearAgainstMonths(5, 0), null);
// An early bird that has ended: 8000 now, 3000 on the list. The price asked is the one charged.
const tiers = [{ price_local: 5000, available: 1 }, { price_local: 8000, price_ngn: 3000, available: 1 }, { price_local: 3000, available: 0 }];
is(gets.cheapestTier(tiers).tier.price_local, 5000, 'neither a sold out price nor an old one is offered');
is(gets.cheapestTier(tiers).several, true);

// Every key has words, or a set rule would draw an empty line.
const words = readFileSync(new URL('../src/components/ladder/words.js', import.meta.url), 'utf8');
const source = ['promises', 'whatYouGet']
  .map((f) => readFileSync(new URL(`../src/lib/${f}.js`, import.meta.url), 'utf8')).join('\n');
const spoken = [...source.matchAll(/say\('(\w+)'|: '(stall\w+)'|key: '(\w+)'/g)].map((m) => m[1] || m[2] || m[3]);
assert.ok(spoken.length > 15, 'the key reader found too few keys');
for (const key of spoken) is(words.includes(`case '${key}':`), true, `no words for ${key}`);

console.log(`check-promises: ${count} assertions passed`);

// The keys built from parts, which the pattern above cannot read.
const built = [
  ...['OneDay', 'Days'].flatMap((s) => [`event${s}At`, `event${s}Online`, `event${s}`]),
  ...['Players', 'Teams', 'Entrants'].flatMap((w) => [`tournament${w}Prize`, `tournament${w}`]),
  'tournamentPrize', 'tournamentPlain', 'stallAt', 'stallOneAt', 'stall', 'stallOne',
  'listingSale', 'listingSaleWhere', 'listingOffer', 'listingOfferWhere',
  'member', 'memberOne', 'memberMany', 'premium', 'premiumOne',
];
for (const key of built) assert.ok(words.includes(`case '${key}':`), `no words for ${key}`);
console.log(`check-promises: ${built.length} built keys have words`);
