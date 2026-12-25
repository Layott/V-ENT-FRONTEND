// The sentences for lib/promises.js and lib/whatYouGet.js, in the reader's
// language. One place, so a promise reads the same on every page.

import { formatDate, formatDateRange, formatNumber } from '@/lib/datetime';
import { prizeRowText } from '@/lib/prize';

const fill = (text, values) => Object.entries(values)
  .reduce((out, [k, v]) => out.replace(`{${k}}`, () => String(v)), text);

export function sayPromise(tt, { key, values }) {
  switch (key) {
    case 'eventCalledOff':
      return tt('promise.eventCalledOff', 'If this event is cancelled, you get what you paid back: to your V-ENT wallet, or to your card if you bought without an account.');
    case 'tournamentCalledOff':
      return tt('promise.tournamentCalledOff', 'If the tournament is cancelled, your entry fee comes back to your wallet.');
    case 'tournamentDeclined':
      return tt('promise.tournamentDeclined', 'If the organiser turns your entry down, everything you paid comes back.');
    case 'tournamentNoShow':
      return tt('promise.tournamentNoShow', 'If you miss check-in and lose your place, your entry fee comes back.');
    case 'stallNoRefund':
      return tt('orders.refundNone', 'You cannot cancel a paid order here for a refund.');
    case 'stallUntilStart':
      return tt('orders.refundUntilStart', 'You can cancel for a refund until the event starts.');
    case 'stallUntilCollected':
      return tt('orders.refundUntilCollected', 'You can cancel for a refund until you collect it.');
    case 'listingHeld':
      return tt('promise.listingHeld', 'V-ENT holds your coins until you say it arrived.');
    case 'listingCallOff':
      return tt('promise.listingCallOff', 'Until then you can call it off and the coins come back to you.');
    case 'listingDispute':
      return tt('promise.listingDispute', 'If something is wrong, say so: the coins stay held while an admin decides.');
    case 'memberCancel':
      return tt('promise.memberCancel', 'Cancel whenever you like. You keep it until the end of the period you paid for.');
    case 'memberTrial':
      return fill(tt('promise.memberTrial', 'The first {days} days are free, and cancelling in them costs nothing.'), values);
    case 'memberLeaveFree':
      return tt('promise.memberLeaveFree', 'Nothing is taken from your wallet, and you can leave at any time.');
    case 'premiumOnce':
      return tt('promise.premiumOnce', 'Paid once for the time you pick. It does not renew on its own.');
    default:
      return '';
  }
}

/** The sentence under the h1, or '' when the record cannot make one. */
export function sayGets(tt, gets) {
  if (!gets) return '';
  const { key, values } = gets;
  const v = { ...values };
  if (v.n !== undefined) v.n = formatNumber(v.n);
  if (v.from) v.dates = formatDateRange(v.from, v.to);
  if (v.date) v.date = formatDate(v.date);
  if (v.first) v.prize = prizeRowText(v.first);
  if (v.from) v.date = formatDate(v.from);
  return fill(template(tt, key), v);
}

function template(tt, key) {
  switch (key) {
    case 'eventOneDayAt': return tt('gets.eventOneDayAt', 'One day at {place}, {date}.');
    case 'eventDaysAt': return tt('gets.eventDaysAt', '{n} days at {place}, {dates}.');
    case 'eventOneDayOnline': return tt('gets.eventOneDayOnline', 'One day online, {date}.');
    case 'eventDaysOnline': return tt('gets.eventDaysOnline', '{n} days online, {dates}.');
    case 'eventOneDay': return tt('gets.eventOneDay', 'One day, {date}.');
    case 'eventDays': return tt('gets.eventDays', '{n} days, {dates}.');
    case 'tournamentPlayersPrize': return tt('gets.playersPrize', '{n} players, one winner, {prize} for first place.');
    case 'tournamentTeamsPrize': return tt('gets.teamsPrize', '{n} teams, one winner, {prize} for first place.');
    case 'tournamentEntrantsPrize': return tt('gets.entrantsPrize', '{n} places, one winner, {prize} for first place.');
    case 'tournamentPlayers': return tt('gets.players', '{n} players, one winner.');
    case 'tournamentTeams': return tt('gets.teams', '{n} teams, one winner.');
    case 'tournamentEntrants': return tt('gets.entrants', '{n} places, one winner.');
    case 'tournamentPrize': return tt('gets.prize', 'One winner takes {prize}.');
    case 'tournamentPlain': return tt('gets.tournament', '{game} tournament, starting {date}.');
    case 'stallAt': return tt('gets.stallAt', '{n} things to order here and collect at stall {booth}.');
    case 'stallOneAt': return tt('gets.stallOneAt', 'One thing to order here and collect at stall {booth}.');
    case 'stall': return tt('gets.stall', '{n} things to order here and collect at the event.');
    case 'stallOne': return tt('gets.stallOne', 'One thing to order here and collect at the event.');
    case 'listingSale': return tt('gets.listingSale', '{n} left, sold by {seller}.');
    case 'listingSaleWhere': return tt('gets.listingSaleWhere', '{n} left, sold by {seller} in {where}.');
    case 'listingOffer': return tt('gets.listingOffer', 'Offered by {seller}.');
    case 'listingOfferWhere': return tt('gets.listingOfferWhere', 'Offered by {seller} in {where}.');
    case 'member': return tt('gets.member', 'Membership with {seller}.');
    case 'memberOne': return tt('gets.memberOne', 'Membership with {seller}, with one member benefit.');
    case 'memberMany': return tt('gets.memberMany', 'Membership with {seller}, with {n} member benefits.');
    case 'premium': return tt('gets.premium', 'Switches on {n} features that are off on a free account.');
    case 'premiumOne': return tt('gets.premiumOne', 'Switches on one feature that is off on a free account.');
    default: return '';
  }
}
