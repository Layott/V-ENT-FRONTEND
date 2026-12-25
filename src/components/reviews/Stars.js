'use client';

// The one drawing of a star, read and pressed (inbox 721). A chosen star is
// filled and an unchosen one is an outline, so the difference is a shape and
// not only a colour.

import { useRef } from 'react';
import { FaRegStar, FaStar, FaStarHalfAlt } from 'react-icons/fa';
import { useT } from '@/i18n/LanguageProvider';
import styles from './stars.module.css';

const PLACES = [1, 2, 3, 4, 5];

const shape = (place, value) => {
  if (value >= place - 0.25) return <FaStar aria-hidden="true" />;
  if (value >= place - 0.75) return <FaStarHalfAlt aria-hidden="true" />;
  return <FaRegStar aria-hidden="true" />;
};

/**
 * `<Stars value={4.3} />` shows. `<Stars value={n} onChange={setN} />` picks.
 * `single` draws one filled star, for a line that carries the number beside it.
 */
export default function Stars({ value = 0, onChange, disabled, single = false, label, className = '' }) {
  const tt = useT();
  const buttons = useRef([]);
  const ofFive = (n) => tt('reviews.ofFive', '{n} of 5').replace('{n}', n);

  if (!onChange) {
    if (single) {
      return <span className={`${styles.show} ${className}`}><FaStar aria-hidden="true" /></span>;
    }
    return (
      <span className={`${styles.show} ${className}`} role="img" aria-label={label || ofFive(value)}>
        {PLACES.map((n) => <span key={n}>{shape(n, value)}</span>)}
      </span>
    );
  }

  const move = (event, place) => {
    const step = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = ((place - 1 + step + 5) % 5) + 1;
    onChange(next);
    buttons.current[next]?.focus();
  };

  return (
    <div className={`${styles.pick} ${className}`} role="radiogroup"
         aria-label={label || tt('reviews.yourStars', 'Your rating')}>
      {PLACES.map((n) => (
        <button key={n} type="button" role="radio" className={styles.star}
                ref={(el) => { buttons.current[n] = el; }}
                aria-checked={value === n} aria-label={ofFive(n)}
                data-on={n <= value ? '' : undefined}
                tabIndex={(value || 1) === n ? 0 : -1}
                disabled={disabled}
                onClick={() => onChange(n)}
                onKeyDown={(e) => move(e, n)}>
          {n <= value ? <FaStar aria-hidden="true" /> : <FaRegStar aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}
