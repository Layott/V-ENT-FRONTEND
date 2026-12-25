'use client';

// The ready shapes for this field, each one line of plain words with its
// numbers, and the two ways out: an empty plan, or one format.

import { useT } from '@/i18n/LanguageProvider';
import { groupsWords, matchesOf } from './words';
import styles from '../stages-panel.module.css';

export const shapeWords = (tt, shape, field) => {
  const fill = (text, values) => Object.entries(values)
    .reduce((out, [key, value]) => out.replace(`{${key}}`, () => String(value)), text);
  if (shape.key === 'groups') {
    return {
      title: tt('stages.shapeGroups', '{groups}, then a knockout').replace('{groups}', groupsWords(tt, shape.groups, field)),
      text: tt('stages.shapeGroupsText', 'Everybody plays their group. The top 2 of each go into a knockout of {n}.').replace('{n}', shape.cut),
    };
  }
  if (shape.key === 'swiss') {
    return {
      title: tt('stages.shapeSwiss', 'Swiss, then a knockout'),
      text: fill(tt('stages.shapeSwissText', 'Everybody plays {r} rounds against somebody on the same score. The best {n} go through.'),
        { r: shape.rounds, n: shape.cut }),
    };
  }
  if (shape.key === 'gsl') {
    return {
      title: tt('stages.shapeGsl', 'GSL groups, then a knockout'),
      text: tt('stages.shapeGslText', '{groups}. Win twice and you are through, lose twice and you are out.')
        .replace('{groups}', groupsWords(tt, shape.groups, field)),
    };
  }
  if (shape.key === 'split') {
    return {
      title: tt('stages.shapeSplit', 'A league that splits in two'),
      text: tt('stages.shapeSplitText', 'Everybody plays everybody, then the top half and the bottom half play on.'),
    };
  }
  return {
    title: tt('stages.shapeFfa', 'Free for all lobbies'),
    text: fill(tt('stages.shapeFfaText', 'Lobbies of {l}, the top {t} of each go on until a final lobby.'),
      { l: shape.lobby, t: shape.through }),
  };
};

export default function ShapePicker({ shapes, field, places, teams, busy, onPick, onEmpty, onKeep }) {
  const tt = useT();
  const who = teams
    ? tt('stages.forTeams', 'Worked out for your {n} teams.')
    : places ? tt('stages.forPlaces', 'Worked out for your {n} places.')
      : tt('stages.forPlayers', 'Worked out for your {n} players.');
  return (
    <div className={styles.shapes}>
      <p className={styles.hint}>
        {shapes.length
          ? `${who.replace('{n}', field)} ${tt('stages.pickChange', 'You can change anything after you pick one.')}`
          : tt('stages.noShapes', 'No ready shape fits this field. Start from an empty plan.')}
      </p>
      {shapes.map(shape => {
        const words = shapeWords(tt, shape, field);
        return (
          <button key={shape.key} type="button" className={styles.shape} disabled={busy} onClick={() => onPick(shape)}>
            <b>{words.title}</b>
            <small>{words.text}</small>
            {shape.matches ? <em>{matchesOf(tt, shape.matches)}</em> : null}
          </button>
        );
      })}
      <div className={styles.barActions}>
        <button type="button" className={styles.quiet} disabled={busy} onClick={onEmpty}>
          {tt('stages.emptyPlan', 'Start from an empty plan')}
        </button>
        <button type="button" className={styles.quiet} disabled={busy} onClick={onKeep}>
          {tt('stages.keepOne', 'Keep one format')}
        </button>
      </div>
    </div>
  );
}
