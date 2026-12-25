'use client';

// Who goes through, listed in the row of the stage that is closing.

import { LuArrowDown, LuArrowUp } from 'react-icons/lu';
import { lobbyLabel } from '../br/BRStandings';
import { plural } from '@/lib/plural';
import { titleOf } from '@/lib/formatDecision';
import { useT } from '@/i18n/LanguageProvider';
import PlacePairs from './PlacePairs';
import styles from '../stages-panel.module.css';

const PLACES = [['stages.winnerWord', 'Winner'], ['stages.secondWord', 'Second'], ['stages.thirdWord', 'Third']];

export default function Closing({ closing, busy, problem, onMove, onPick, onConfirm, onCancel }) {
  const tt = useT();
  const nextName = closing.next ? titleOf(tt, closing.next) : '';
  const fill = text => text.replace('{stage}', () => titleOf(tt, closing.row)).replace(/\{next\}/g, () => nextName);
  const letter = n => String.fromCharCode(64 + Number(n || 1));

  const from = entry => {
    if (entry.lobby_rank) {
      return `${lobbyLabel(tt, { name: entry.lobby_name, number: entry.lobby })}, ${tt('br.placeN', 'Place {n}').replace('{n}', entry.lobby_rank)}`;
    }
    const word = PLACES[entry.rank - 1];
    const place = word ? tt(word[0], word[1]) : tt('br.placeN', 'Place {n}').replace('{n}', entry.rank);
    if (entry.group) {
      return `${place}, ${tt('bracket.groupN', 'Group {g}').replace('{g}', letter(entry.group))}`;
    }
    return entry.rank ? place : '';
  };

  const item = (entry, i, moves) => (
    <li key={entry.registration_id} className={styles.throughRow}>
      <span className={styles.throughName}>
        <b>
          {entry.name}
          {entry.handle && entry.handle !== entry.name ? ` @${entry.handle}` : ''}
        </b>
        <small>
          {from(entry)}
          {Number(entry.carry) > 0
            ? `, ${plural(tt, entry.carry, 'stages.startsOnOne', 'starts on {n} point', 'stages.startsOnMany', 'starts on {n} points').replace('{n}', entry.carry)}`
            : ''}
        </small>
      </span>
      {moves && (
        <span className={styles.moves}>
          <button type="button" className={styles.iconBtn} disabled={busy || i === 0}
                  aria-label={`${tt('rules.moveUp', 'Move up')}: ${entry.name}`} onClick={() => onMove(i, -1)}>
            <LuArrowUp aria-hidden="true" />
          </button>
          <button type="button" className={styles.iconBtn} disabled={busy || i === closing.through.length - 1}
                  aria-label={`${tt('rules.moveDown', 'Move down')}: ${entry.name}`} onClick={() => onMove(i, 1)}>
            <LuArrowDown aria-hidden="true" />
          </button>
        </span>
      )}
    </li>
  );

  const picked = closing.picked == null ? null
    : closing.through.find(r => r.registration_id === closing.picked);

  // A link that waits for the press, into a stage placed by hand (inbox 705),
  // opens this same list: who it sends, and the matches they would make.
  const several = closing.perLine && !closing.line && !closing.manualOnly && !closing.seatsWaiting;
  const sending = several
    ? closing.lines.filter(l => l.fire !== 'manual').reduce((n, l) => n + l.rows.length, 0) : closing.through.length;
  const hint = several
    ? tt('stages.confirmHintSeveral', 'The table decides who goes where. The stages below are drawn in the same press.')
    : closing.line
    ? (closing.pairs
      ? tt('stages.byHand.hintPairs', 'This is the first round {target} will be drawn with. Press a name, then another, to swap the two players. Nothing is drawn until you send.')
      : tt('stages.byHand.hintList', 'They go to {target} in this order. Move anybody up or down, then send them. Nothing is drawn until you send.')
    ).replace(/\{target\}/g, '{next}')
    : closing.manualOnly
    ? tt('stages.confirmHintManual', 'Closing {stage} fixes its final table. Nobody goes to {next} until you press send on the link.')
    : closing.seatsWaiting
      ? tt('stages.confirmHintSeats', 'These go through to {next}, as the stage’s own table has them. Move anybody up or down within their group if a place needs correcting. {next} is already drawn, so each one takes the seat waiting for their group and place.')
      : closing.pairs
        ? tt('stages.confirmHintByHand', 'These go through to {next}, which is drawn with the first round below in the same press. Press a name, then another, to swap the two players.')
      : closing.next?.placement === 'random'
        ? tt('stages.confirmHintRandom', 'These go through to {next}. {next} places them at random when it is drawn, in the same press, so the order here does not decide who meets whom.')
        : tt('stages.confirmHint2', 'These go through to {next}, in this seed order, as the stage’s own table has them. Move anybody up or down if you need to, then send them through. {next} is drawn in the same press.');

  return (
    <div className={styles.confirm}>
      <p className={styles.confirmTitle}>
        {closing.line
          ? tt('stages.byHand.title', 'Place the players for {target}').replace('{target}', () => nextName)
          : several ? tt('stages.goingSeveral', 'Where everybody goes next')
            : fill(tt('stages.goingTo', 'Going through to {next}'))}
      </p>
      {!closing.finished ? (
        <p className={styles.problem}>
          {tt('stages.notFinished', '{n} matches in this stage are still to be decided. Record them first.')
            .replace('{n}', closing.open)}
        </p>
      ) : (
        <>
          <p className={styles.note}>{fill(hint)}</p>
          {closing.perLine ? closing.lines.map(l => (
            <div key={l.id}>
              <p className={styles.stageLine}>
                {tt('stages.lines.toTarget', 'To {target}').replace('{target}', () => l.target_label)}
                {l.fire === 'manual' ? ` ${tt('stages.lines.waitsForPress', 'Waits for you to press send.')}` : ''}
              </p>
              <ol className={styles.through}>{l.rows.map((entry, i) => item(entry, i, false))}</ol>
            </div>
          )) : closing.pairs ? (
            <>
              <PlacePairs tt={tt} pairs={closing.pairs} picked={closing.picked ?? null} busy={busy}
                          movable={new Set(closing.through.map(r => r.registration_id))} onPick={onPick} />
              {picked && (
                <p className={styles.note} role="status">
                  {tt('stages.byHand.pickedHint', 'Now press the player {name} swaps with.')
                    .replace('{name}', () => picked.name)}
                </p>
              )}
            </>
          ) : (
            <ol className={styles.through}>{closing.through.map((entry, i) => item(entry, i, true))}</ol>
          )}
          {(closing.next?.direct_entrants_named || []).length > 0 && (
            <p className={styles.note}>
              {tt('stages.joiningToo', 'Also joining {next}, invited straight in: {names}.')
                .replace('{next}', () => nextName)
                .replace('{names}', () => closing.next.direct_entrants_named.map(e => e.name).join(', '))}
            </p>
          )}
        </>
      )}
      {problem && <p className={styles.problem} role="alert">{problem}</p>}
      <div className={styles.barActions}>
        {closing.finished && (
          <button type="button" className={styles.save} disabled={busy || (!closing.through.length && !closing.manualOnly)}
                  onClick={() => onConfirm(Boolean(closing.disputes))}>
            {closing.disputes ? tt('stages.advanceAnyway', 'Advance anyway')
              : closing.manualOnly ? tt('stages.closeOnly', 'Close the stage')
                : tt('stages.sendN', 'Send these {n} through').replace('{n}', sending)}
          </button>
        )}
        <button type="button" className={styles.quiet} disabled={busy} onClick={onCancel}>
          {tt('ui.cancel.0f8e', 'Cancel')}
        </button>
      </div>
    </div>
  );
}
