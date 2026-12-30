'use client';

// Where a converted price comes from, said once beside the prices.
//
// CEO, 30 December 2026 (inbox 761): prices in other currencies follow the
// Central Bank of Nigeria's dollar, plus a margin set in the admin console. The
// CBN asks to be named wherever its figures are used, and a reader comparing
// "about $7" with the CBN's own page should not have to guess why it differs.
//
// Draws nothing until the CBN's rate is really the one in use.

import { useT } from '@/i18n/LanguageProvider';
import { useCurrency } from '@/lib/money';
import { formatDate } from '@/lib/datetime';

export default function RateSource({ className }) {
  const tt = useT();
  const { dollar } = useCurrency();
  if (dollar?.source !== 'cbn') return null;
  const words = dollar.has_margin
    ? tt('money.rateDayMargin', "Prices in other currencies are a guide, from the official dollar rate of {day} plus V-ENT's margin.")
    : tt('money.rateDay', 'Prices in other currencies are a guide, from the official dollar rate of {day}.');
  return <p className={className}>
      {words.replace('{day}', formatDate(dollar.day))}{' '}
      {tt('money.rateSource', 'Source: Central Bank of Nigeria (www.cbn.gov.ng)')}
    </p>;
}
