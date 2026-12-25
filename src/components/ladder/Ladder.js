'use client';

// What surrounds a main button, on every page that takes money or a place
// (inbox 723, owner rule R93): the price, what it is measured against, the
// score, the worries a real job answers, then one button.

import Link from 'next/link';
import RatingLine from '@/components/reviews/RatingLine';
import { useT } from '@/i18n/LanguageProvider';
import { sayGets, sayPromise } from './words';
import styles from './ladder.module.css';

/** The one sentence under the h1. Nothing when the record cannot make one. */
export function Lead({ gets, className = '' }) {
  const tt = useT();
  const text = sayGets(tt, gets);
  return text ? <p className={`${styles.lead} ${className}`}>{text}</p> : null;
}

/** The worries, one sentence each. No ticks, no list dressing. */
export function Promises({ list }) {
  const tt = useT();
  if (!list?.length) return null;
  return (
    <div className={styles.promises}>
      {list.map((p) => <p key={p.key} className={styles.promise}>{sayPromise(tt, p)}</p>)}
    </div>
  );
}

/**
 * The one main button. The same element everywhere it repeats, so the phone
 * bar can tell whether one is on screen (`data-main-buy`).
 */
export function MainButton({ label, href, onPress, disabled, className = '' }) {
  const cls = `${styles.main} redBTN ${className}`;
  if (href) return <Link href={href} className={cls} data-main-buy="">{label}</Link>;
  return (
    <button type="button" className={cls} onClick={onPress} disabled={disabled} data-main-buy="">
      {label}
    </button>
  );
}

export default function BuyBox({ price, against, rating, onRating, ratingHref, promises, children, id }) {
  return (
    <div className={styles.box} id={id}>
      {price ? <p className={styles.price}>{price}</p> : null}
      {against ? <p className={styles.against}>{against}</p> : null}
      <RatingLine rating={rating} onPress={onRating} href={ratingHref} />
      <Promises list={promises} />
      {children}
    </div>
  );
}
