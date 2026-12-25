'use client';

// Placing the ones coming through by hand (inbox 705). CEO, 11 December 2026,
// on the Challengers Cup's stage editor: "For how the ones coming are placed,
// can't we make it that manual placement is an option?"
//
// The knockout's first round as the server would draw it (the pairs come from
// the server, seated by the same function that draws them), each name a
// button. Press one name, then another, and the two trade places, in the
// matches shown and in the order sent. Only the people this link sends can
// move: anybody seeded straight in keeps their seat.

import styles from '../stages-panel.module.css';

// Two people trade places in `items` (rows, or the two sides of one match),
// matched by registration id. Each is looked up in `pool`, so a trade across
// two matches brings the other one in from the other pair.
export const tradePlaces = (items, a, b, pool = items) => {
  const id = x => x?.registration_id;
  const first = pool.find(x => id(x) === a);
  const second = pool.find(x => id(x) === b);
  if (!first || !second) return items;
  return items.map(x => (id(x) === a ? second : id(x) === b ? first : x));
};

// The press itself, on a state of { through, pairs, picked }: the first name
// pressed is picked, pressing it again lets go, the second trades with it in
// the order sent and in the matches shown, so the two cannot disagree.
export const pickPlace = (prev, id) => {
  if (prev.picked == null) return { ...prev, picked: id };
  if (prev.picked === id) return { ...prev, picked: null };
  const a = prev.picked;
  const pool = (prev.pairs || []).flat();
  return {
    ...prev,
    picked: null,
    reordered: true,
    through: tradePlaces(prev.through, a, id),
    pairs: (prev.pairs || []).map(pair => tradePlaces(pair, a, id, pool)),
  };
};

export default function PlacePairs({ tt, pairs, movable, picked, busy, onPick }) {
  const pressable = id => movable.has(id);
  return (
    <ol className={styles.pairs}>
      {pairs.map((pair, i) => (
        <li key={i} className={styles.pairRow}>
          <span className={styles.pairLabel}>
            {tt('stages.byHand.matchN', 'Match {n}').replace('{n}', i + 1)}
          </span>
          <span className={styles.pairSides}>
            {pair.map((side, s) => (
              <span key={s} className={styles.pairSide}>
                {s === 1 && <span className={styles.pairVs}>{tt('stages.byHand.vs', 'v')}</span>}
                {side
                  ? (
                    <button type="button"
                            className={`${styles.chip} ${styles.pairName} ${picked === side.registration_id ? styles.chipOn : ''}`}
                            aria-pressed={picked === side.registration_id}
                            disabled={busy || !pressable(side.registration_id)}
                            onClick={() => onPick(side.registration_id)}>
                      {side.name || '-'}
                    </button>
                  )
                  : <span className={styles.pairBye}>{tt('stages.byHand.bye', 'Bye')}</span>}
              </span>
            ))}
          </span>
        </li>
      ))}
    </ol>
  );
}
