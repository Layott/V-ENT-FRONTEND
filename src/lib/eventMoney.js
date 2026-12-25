// An event's ticket prices, in the currency the event is priced in (inbox 642).
//
// CEO, 7 December 2026: "Next I'd build a GBP price on events - build this".
// An event priced in pounds keeps its prices in pounds and the buyer pays that
// exact amount by card. A naira event is exactly as before: naira, whole VENT
// COINS, wallet or card.
//
// The server owns the rules (vent_event/money.py): which currencies an event
// may use, the step and the minimum. This file only reads what it says and
// writes the amount the way a buyer expects to see it. Plain module, no hooks,
// so the server-rendered SEO code can use it as well as the pages.

import { formatNgn } from './currency.js';

export const NAIRA = 'NGN';

/** The currency code an event's prices are in. */
export function eventCurrency(event) {
  return String(event?.currency || NAIRA).toUpperCase();
}

/** True when the prices are in something other than naira. */
export function isForeign(code) {
  return String(code || NAIRA).toUpperCase() !== NAIRA;
}

/**
 * A price in `code`, written the way that currency is written: "£10.00",
 * "$12.50", "₦5,000". Naira keeps the site's own naira format.
 */
export function formatPrice(amount, code = NAIRA, locale) {
  const currency = String(code || NAIRA).toUpperCase();
  const n = Number(amount) || 0;
  if (currency === NAIRA) return formatNgn(n);
  try {
    return new Intl.NumberFormat(locale || 'en', { style: 'currency', currency }).format(n);
  } catch {
    return `${n.toFixed(2)} ${currency}`;
  }
}

/** The step a price input moves by: whole coins of naira, else the currency's own. */
export function priceStep(option, ngnPerCoin) {
  if (!option || option.code === NAIRA) return ngnPerCoin;
  return Number(option.step) || 0.01;
}

/**
 * What is wrong with `price` for an event priced in `option` (one row of
 * GET /event/price-currencies/), or '' when nothing is. The server refuses the
 * same things with the same codes; this says it beside the field first.
 * `words` carries the sentences, already through t(), so this file holds no copy.
 */
export function priceProblem(price, option, ngnPerCoin, words) {
  const n = Number(price);
  if (!Number.isFinite(n) || n < 0) return words.invalid;
  if (n === 0) return '';
  if (!option || option.code === NAIRA) {
    return n % ngnPerCoin === 0 ? '' : words.wholeCoins;
  }
  const step = Number(option.step) || 0.01;
  const scaled = n / step;
  if (Math.abs(scaled - Math.round(scaled)) > 1e-6) return words.precision;
  if (n < (Number(option.minimum) || 0)) return words.minimum;
  return '';
}

/** A tier's price as it is set, in the event's currency. */
export function tierLocalPrice(tier) {
  return Number(tier?.price_now_local ?? tier?.price_local ?? 0);
}

/** True when a tier costs nothing, whatever currency it is in. */
export function tierIsFree(tier) {
  if (typeof tier?.is_free === 'boolean') return tier.is_free;
  return tierLocalPrice(tier) <= 0 && Number(tier?.price_now_vc ?? tier?.price ?? 0) <= 0;
}
