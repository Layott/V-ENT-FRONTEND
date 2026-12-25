'use client';

// A stage of the saved plan: one row, with what to press now on it, and the
// rarer presses under one quiet "More".

import { useState } from 'react';
import Link from 'next/link';
import { formatLabel } from '@/lib/formatLabel';
import {
  decidedSentence, decideSentence, isUndecided, statusSentence, titleOf,
} from '@/lib/formatDecision';
import { formatWithZone } from '@/lib/datetime';
import { plural } from '@/lib/plural';
import { useT } from '@/i18n/LanguageProvider';
import Closing from './Closing';
import Acting from './Acting';
import { PLACE_WORDS, playedAs, rowLine } from './words';
import styles from '../stages-panel.module.css';

/** The organiser's pick for an undecided stage (P4c). */
const PickFormat = ({ row, catalogue, busy, onSettle }) => {
  const tt = useT();
  const state = row.format_decision || {};
  const offered = (state.options || []).map(o => o.key);
  const pool = offered.length ? offered : catalogue.map(f => f.key).filter(k => k !== 'custom_bracket');
  const [choice, setChoice] = useState('');
  return (
    <div className={styles.pick}>
      {state.proposed && (
        <button type="button" className={styles.save} disabled={busy} onClick={() => onSettle(row, '')}>
          {tt('stages.acceptBand', 'Accept {format}').replace('{format}', formatLabel(tt, state.proposed, ''))}
        </button>
      )}
      <label className={styles.field}>
        <span className={styles.fieldLabel}>{tt('stages.pickFormat', 'Or pick the format')}</span>
        <select className={styles.select} value={choice} disabled={busy} onChange={e => setChoice(e.target.value)}>
          <option value="">{tt('stages.pickNone', 'Choose a format')}</option>
          {pool.map(key => <option key={key} value={key}>{formatLabel(tt, key, '')}</option>)}
        </select>
      </label>
      <button type="button" className={styles.ghost} disabled={busy || !choice} onClick={() => onSettle(row, choice)}>
        {tt('stages.pickGo', 'Set this format')}
      </button>
    </div>
  );
};

const STATE_WORDS = {
  playing: ['stages.statePlaying', 'Being played', 'running'],
  allIn: ['stages.stateAllIn', 'Every match is in', 'running'],
  closed: ['stages.stateFinished', 'Finished', 'done'],
  decided: ['stages.stateFinished', 'Finished', 'done'],
  undecided: ['stages.stateUndecided', 'Format not chosen yet', 'waiting'],
};

export default function SavedRow({ row, index, single, now, info, catalogue, canShape, busy, message,
  open, onToggle, asking, finishing, closing, acting, handlers }) {
  const tt = useT();
  const { field, matches, teams, waits, ends, labelOf, fed } = info;
  const word = STATE_WORDS[now.state];
  const named = (key, english) => tt(key, english).replace('{stage}', () => titleOf(tt, waits.source || {}));
  const waiting = now.state !== 'waits' || !waits ? ''
    : waits.kind === 'all' ? tt('stages.lines.waitsForAll', 'Drawn when every stage that feeds it has sent its people.')
      : waits.kind === 'press' ? named('stages.waitsForSend', 'Drawn when you press send on {stage}.')
        : waits.kind === 'closePress' ? named('stages.waitsForCloseSend', 'Drawn when {stage} closes and you press send.')
          : named('stages.waitsForClose', 'Drawn when {stage} closes.');
  const moreOpen = open;
  const advanced = (row.advanced || []).length;
  const sent = now.state === 'closed'
    ? (advanced === 0 && now.primary.some(a => a.kind === 'send')
      ? tt('stages.closedSendWaiting', 'Closed. Nobody has gone through yet: press send when you are ready.')
      : plural(tt, advanced, 'stages.wentOne', '{n} went through.', 'stages.wentMany', '{n} went through.').replace('{n}', advanced))
    : '';
  const own = [
    // Its own dates only: a ladder that was finished has an end of its own and
    // still starts with the tournament.
    row.starts_at ? formatWithZone(row.starts_at)
      : row.ends_at && row.status !== 'complete'
        ? tt('stages.until', 'Until {when}').replace('{when}', () => formatWithZone(row.ends_at)) : null,
    row.where?.is_its_own
      ? (row.where.location || tt(`stages.place.${row.where.place_type}`, PLACE_WORDS[row.where.place_type] || ''))
      : null,
  ].filter(Boolean).join(', ');
  const invited = (row.direct_entrants_named || []).map(e => e.name).filter(Boolean);
  const line = isUndecided(row) ? decideSentence(tt, row.settings)
    : sent || rowLine(tt, row, { field, matches, teams, decides: info.decides });
  const needsPick = canShape && isUndecided(row) && (row.format_decision?.needs_organiser
    || row.format_decision?.proposed || row.format_decision?.decide_by === 'organiser');

  const button = action => {
    if (action.kind === 'draw') {
      return (
        <button key="draw" data-press="draw" type="button" className={styles.save} disabled={busy || action.off}
                aria-expanded={asking} onClick={() => handlers.ask(row)}>
          {tt('stages.drawNow', 'Draw this stage')}
        </button>
      );
    }
    if (action.kind === 'pairNext') {
      return (
        <button key="pair" data-press="pairNext" type="button" className={styles.save} disabled={busy}
                onClick={() => handlers.draw(row, false, action.round)}>
          {tt('stages.drawRound', 'Draw round {n}').replace('{n}', action.round)}
        </button>
      );
    }
    if (action.kind === 'seeThrough') {
      return (
        <button key="see" data-press="send" type="button" className={styles.save} disabled={busy}
                aria-expanded={Boolean(closing)} onClick={() => handlers.seeThrough(row)}>
          {tt('stages.seeThrough', 'See who goes through')}
        </button>
      );
    }
    if (action.kind === 'finish') {
      return (
        <button key="finish" data-press="finish" type="button" className={styles.save} disabled={busy} aria-expanded={finishing}
                onClick={() => handlers.askFinish(row)}>
          {tt('stages.finishStage', 'Finish this stage')}
        </button>
      );
    }
    return (
      <button key={`send-${action.line.id}`} data-press="send" type="button" className={styles.save} disabled={busy}
              onClick={() => handlers.send(row, action.line)}>
        {tt('stages.lines.sendNow', 'Send to {target} now').replace('{target}', () => labelOf(action.line.target))}
      </button>
    );
  };

  const hasMore = now.more.length > 0 || now.held || row.drawn_at || invited.length > 0;

  return (
    <li className={styles.stage} data-stage-index={index} data-stage-id={row.id}>
      <div className={styles.stageRow}>
        {!single && <span className={styles.order}>{index + 1}</span>}
        <div className={styles.stageText}>
          <span className={styles.stageName}>{titleOf(tt, row)}</span>
          {line && <span className={styles.stageLine}>{line}</span>}
          {fed && !isUndecided(row) && row.placement === 'random' && (
            <span className={styles.stageLine}>{tt('stages.placeRandomLine', 'The ones coming through are placed at random.')}</span>
          )}
          {fed && !isUndecided(row) && row.placement === 'manual' && (
            <span className={styles.stageLine}>{tt('stages.placeManualLine', 'You place the ones coming through by hand before they are sent.')}</span>
          )}
          {own && <span className={styles.stageLine}>{own}</span>}
          {isUndecided(row) && statusSentence(tt, row.format_decision) && (
            <span className={styles.stageLine}>{statusSentence(tt, row.format_decision)}</span>
          )}
          {waiting && <span className={styles.waiting}>{waiting}</span>}
          {now.blocked && (
            <span className={styles.waiting}>
              {tt('stages.tooFew', '{n} more needed before it can be drawn.').replace('{n}', now.blocked.need - now.blocked.have)}
            </span>
          )}
          {message && (
            <span className={message.bad ? styles.problem : styles.said} role={message.bad ? 'alert' : 'status'}>
              {message.text}
            </span>
          )}
        </div>
        <div className={styles.acts}>
          {word && <span className={styles[word[2]]}>{tt(word[0], word[1])}</span>}
          {now.primary.map(button)}
          {hasMore && (
            <button type="button" className={styles.quiet} aria-expanded={moreOpen} onClick={onToggle}>
              {moreOpen ? tt('stages.close', 'Close') : tt('stages.more', 'More')}
            </button>
          )}
        </div>
      </div>

      {message?.code === 'CHECK_IN_OPEN' && (
        <div className={styles.barActions}>
          <button type="button" className={styles.save} disabled={busy} data-press="draw-everyone"
                  onClick={() => handlers.draw(row, false, null, true)}>
            {busy ? tt('stages.drawing', 'Drawing…') : tt('draw.everyone', 'Draw with everyone')}
          </button>
          <Link className={styles.quiet} href={`/tournaments/${handlers.tournamentRef}`}>
            {tt('draw.closeCheckIn', 'Close check-in first')}
          </Link>
        </div>
      )}

      {needsPick && <PickFormat row={row} catalogue={catalogue} busy={busy} onSettle={handlers.settle} />}

      {asking && (
        <div className={styles.confirm}>
          <p className={styles.confirmTitle}>
            {tt('stages.drawAsk', 'Draw {stage}?').replace('{stage}', () => titleOf(tt, row))}
          </p>
          <p className={styles.note}>
            {row.format === 'challenge_ladder'
              ? tt('stages.drawAskLadder', 'The ladder opens and the players are told. Its matches are the challenges they make. You can undo this while no result is in.')
              : tt('stages.drawAskText', 'The matches are made and the players are told. You can undo the draw while no result is in.')}
          </p>
          <div className={styles.barActions}>
            <button type="button" className={styles.save} disabled={busy} onClick={() => handlers.draw(row)}>
              {busy ? tt('stages.drawing', 'Drawing…') : tt('stages.drawNow', 'Draw this stage')}
            </button>
            <button type="button" className={styles.quiet} disabled={busy} onClick={() => handlers.ask(null)}>
              {tt('ui.cancel.0f8e', 'Cancel')}
            </button>
          </div>
        </div>
      )}

      {finishing && (
        <div className={styles.confirm}>
          <p className={styles.confirmTitle}>
            {tt('stages.finishAsk', 'Finish {stage}?').replace('{stage}', () => titleOf(tt, row))}
          </p>
          <p className={styles.note}>
            {[row.format === 'challenge_ladder'
              ? tt('stages.finishLadderText', 'The ladder closes. No more challenges can be made, and the places stand as they are now.')
              : tt('stages.finishTableText', 'The table stands as it is now, and this stage is over.'),
            ends.onward ? tt('stages.finishOnwardText', 'Who goes through comes from these places.') : '',
            ends.tournament ? tt('stages.finishEndsText', 'This also ends the tournament, with these places.') : '',
            ].filter(Boolean).join(' ')}
          </p>
          <div className={styles.barActions}>
            <button type="button" className={styles.save} disabled={busy} onClick={() => handlers.finish(row)}>
              {tt('stages.finishStage', 'Finish this stage')}
            </button>
            <button type="button" className={styles.quiet} disabled={busy} onClick={() => handlers.askFinish(null)}>
              {tt('ui.cancel.0f8e', 'Cancel')}
            </button>
          </div>
        </div>
      )}

      {closing && <Closing closing={closing.state} busy={busy} problem={closing.problem}
                           onMove={handlers.moveThrough} onPick={handlers.pickThrough} onConfirm={handlers.confirmClose} onCancel={handlers.cancel} />}

      {moreOpen && (
        <div className={styles.openBody}>
          {!isUndecided(row) && playedAs(tt, row) && (
            <p className={styles.stageLine}>{playedAs(tt, row).replace(/^./, c => c.toUpperCase())}.</p>
          )}
          {row.format_decision?.by && !isUndecided(row) && (
            <p className={styles.stageLine}>{decidedSentence(tt, row.format_decision)}</p>
          )}
          {invited.length > 0 && (
            <p className={styles.stageLine}>{tt('stages.invitedIn', 'Straight in: {names}').replace('{names}', () => invited.join(', '))}</p>
          )}
          {now.held && (
            <p className={styles.note}>
              {tt('stages.heldByNext', '{stage} is already drawn from this one. Undo that draw first to change this stage.')
                .replace('{stage}', () => titleOf(tt, now.held))}
            </p>
          )}
          {now.more.length > 0 && !acting && (
            <div className={styles.barActions}>
              {now.more.map(action => {
                if (action.kind === 'drawEarly') {
                  return (
                    <button key="early" type="button" className={styles.quiet} disabled={busy}
                            onClick={() => handlers.draw(row, true)}>
                      {tt('stages.drawEarly', 'Draw it now with placeholders')}
                    </button>
                  );
                }
                const words = {
                  format: tt('stages.changeFormat', 'Change the format'),
                  undo: tt('stages.undoDraw', 'Undo the draw'),
                  reopen: tt('stages.reopen', 'Open it again'),
                }[action.kind];
                return (
                  <button key={action.kind} type="button" className={styles.quiet} disabled={busy}
                          onClick={() => handlers.act(row, action.kind, index)}>
                    {words}
                  </button>
                );
              })}
            </div>
          )}
          {acting && (
            <Acting tournamentRef={handlers.tournamentRef} {...acting} busy={busy} catalogue={catalogue} onChange={handlers.changeActing}
                    onGo={handlers.goActing} onCancel={handlers.cancel} />
          )}
        </div>
      )}
    </li>
  );
}
