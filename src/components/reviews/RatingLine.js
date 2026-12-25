'use client';

// "4.6 (23)" on a card, a checkout and a seller. Nothing at all when nobody has
// reviewed it yet: an empty star row reads as a bad score.

import Link from 'next/link';
import Stars from './Stars';
import { useT } from '@/i18n/LanguageProvider';
import { formatNumber } from '@/lib/datetime';
import styles from './rating-line.module.css';

/**
 * @param rating  `{average, count}` as every record carries it
 * @param href    makes the line a link to the reviews (never inside a card that
 *                is already a link)
 * @param onPress the same, for reviews on another tab of this page
 */
export default function RatingLine({ rating, href, onPress, className = '' }) {
  const tt = useT();
  if (!rating || !(rating.count > 0)) return null;
  const average = formatNumber(rating.average, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const spoken = tt('reviews.lineLabel', '{average} of 5, from {count} reviews')
    .replace('{average}', average)
    .replace('{count}', formatNumber(rating.count));
  const inner = (
    <>
      <Stars single />
      <span aria-hidden="true">{average} ({formatNumber(rating.count)})</span>
      <span className={styles.spoken}>{spoken}</span>
    </>
  );
  if (href) {
    return <Link href={href} className={`${styles.line} ${styles.press} ${className}`}>{inner}</Link>;
  }
  if (onPress) {
    return (
      <button type="button" onClick={onPress} className={`${styles.line} ${styles.press} ${className}`}>
        {inner}
      </button>
    );
  }
  return <span className={`${styles.line} ${className}`}>{inner}</span>;
}
