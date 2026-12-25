'use client';

// Turning the wizard's stored formData into the rows the Review step shows.
//
// Kept apart from the four components that render it for one reason: the same
// four rows are read by the tournament wizard and the event wizard, and the
// two had already drifted into separate hardcoded copies of an invented
// tournament. One reader means one answer.
//
// Every value here is formatted, never invented. A field the organiser left
// empty renders as a dash and reads as "you did not set this", which is the
// whole purpose of a review step; filling it with a plausible default would
// tell somebody their tournament is configured when it is not.

import { formatLabel } from '@/lib/formatLabel';
import { formatNumber } from '@/lib/datetime';
import { placesText } from '@/lib/slots';
import {
  ACCESS_NAMES, VISIBILITY_NAMES, accessKind, placesOf, playType, prizeType,
  takesPlayers, takesTeams, toCoins,
} from '@/lib/tournamentChoices';

const DASH = '-';

/** A date and time the way somebody wrote it, read back in their locale. */
export const showDateTime = (value, locale = 'en') => {
  if (!value) return DASH;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleString(locale, {
    day: 'numeric', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
};

export const showDate = (value, locale = 'en') => {
  if (!value) return DASH;
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short', year: 'numeric' });
};

export const show = (value) => {
  if (value === 0) return '0';
  if (value === undefined || value === null || String(value).trim() === '') return DASH;
  return String(value);
};

/** A stored choice like `single_elimination` said in words. */
const label = (t, prefix, value, fallbacks = {}) => {
  if (!value) return DASH;
  const key = String(value).toLowerCase().replace(/[\s-]+/g, '_');
  return t(`${prefix}.${key}`, fallbacks[key] || String(value));
};

// The one format list, so the review names gsl, the aggregate tie and the
// ladder rather than printing their keys.
export const bracketLabel = (t, value) => formatLabel(t, value, DASH);

const named = (t, list, value) => {
  const row = list.find(([v]) => v === value);
  return row ? t(row[1], row[2]) : show(value);
};

export const accessLabel = (t, value) => named(t, ACCESS_NAMES, accessKind(value));

export const typeLabel = (t, value) => label(t, 'review.type', playType(value), {
  online: 'Online',
  physical: 'In person',
  hybrid: 'Both online and in person',
});

export const visibilityLabel = (t, value) => named(t, VISIBILITY_NAMES, value || 'public');

export const entryLabel = (t, value) => label(t, 'review.entry', value, {
  free: 'Free',
  paid: 'Paid',
});

export const prizeTypeLabel = (t, value) => label(t, 'review.prizeType', value, {
  distributed: 'Distributed across places',
  winner_takes_all: 'Winner takes all',
  no_prize: 'No prize',
});

/** "50 VENT COINS", or a dash. The unit is never dropped. */
export const showCoins = (t, value) => {
  if (value === undefined || value === null || String(value).trim() === '') return DASH;
  const n = Number(value);
  if (Number.isNaN(n)) return String(value);
  return t('review.coinsAmount', '{n} VENT COINS').replace('{n}', formatNumber(n));
};

/** The place a prize is for: 1st, 2nd, 3rd, then 4th and up. */
export const placeLabel = (t, position) => {
  const n = Number(position);
  if (Number.isNaN(n)) return show(position);
  if (n === 1) return t('review.place.1', '1st place (winner)');
  if (n === 2) return t('review.place.2', '2nd place');
  if (n === 3) return t('review.place.3', '3rd place');
  // 21, 22, 23, 31 and on do not end in "th".
  if (n > 20 && [1, 2, 3].includes(n % 10)) return t('review.placeN', 'Place {n}').replace('{n}', n);
  return t('review.place.n', '{n}th place').replace('{n}', n);
};

// Only what applies to what was chosen gets a row.
export const basicInfoRows = (t, d = {}, locale = 'en') => {
  const type = playType(d.tournament_type);
  const venue = type === 'physical' || type === 'hybrid';
  const online = type === 'online' || type === 'hybrid';
  return [
    [t('review.row.type', 'Tournament type'), typeLabel(t, d.tournament_type)],
    [t('review.row.start', 'Starts'), showDateTime(d.start_date_and_time, locale)],
    [t('review.row.end', 'Ends'), showDateTime(d.end_date_and_time, locale)],
    venue && [t('review.row.venue', 'Venue'), show(d.tournament_location)],
    online && [t('review.row.link', 'Link to play on'), show(d.virtual_link)],
    [t('review.row.visibility', 'Who can see it'), visibilityLabel(t, d.tournament_visibility)],
    [t('review.row.entryType', 'Entry'), entryLabel(t, d.entry_type)],
    d.entry_type === 'Paid' && [t('review.row.entryFee', 'Entry fee'), showCoins(t, d.entry_fee)],
    [t('review.row.regOpens', 'Registration opens'), showDate(d.reg_start_date_and_time, locale)],
    [t('review.row.regCloses', 'Registration closes'), showDate(d.reg_end_date_and_time, locale)],
  ].filter(Boolean);
};

export const formatRows = (t, d = {}) => [
  [t('review.row.format', 'Format'), bracketLabel(t, d.bracket_type)],
  [t('review.row.access', 'Who may enter'), accessLabel(t, d.tournament_access)],
  takesTeams(d.tournament_access) && [t('review.row.teamSize', 'Players per team'), show(d.team_size)],
  takesPlayers(d.tournament_access)
    && [t('tChoice.fewestToStart', 'Fewest needed to start'), show(d.min_number_of_participants)],
  [t('tChoice.places', 'Places'), placesText(t, placesOf(d))],
].filter(Boolean);

const SIGNS = { NGN: '\u20a6', USD: '$' };

/** A typed prize in the currency it was typed in, with the coins it pays. */
export const showPrize = (t, value, currency, rates) => {
  if (value === undefined || value === null || String(value).trim() === '') return DASH;
  const coins = showCoins(t, toCoins(value, currency, rates));
  return SIGNS[currency] ? `${SIGNS[currency]}${formatNumber(Number(value))} (${coins})` : coins;
};

export const prizeRows = (t, d = {}, rates) => {
  const type = prizeType(d.prize_distribution_type);
  const currency = d.prize_currency || 'VC';
  const rows = [[t('review.row.prizeType', 'Prize'), prizeTypeLabel(t, type)]];

  if (type === 'winner_takes_all') {
    rows.push([placeLabel(t, 1), showPrize(t, d.winner_prize, currency, rates)]);
    return rows;
  }
  if (type === 'distributed') {
    const places = Array.isArray(d.prize_distribution) ? d.prize_distribution : [];
    const sorted = [...places].sort((a, b) => Number(a.position) - Number(b.position));
    sorted.forEach((p) => rows.push(
      [placeLabel(t, p.position), showPrize(t, p.amount ?? p.prize, currency, rates)]));
  }
  return rows;
};

export default basicInfoRows;
