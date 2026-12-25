// What to press now on the row of a saved stage, and what waits under "More".
// Pure (scripts/test-stage-planner.mjs). The server refuses anything this gets
// wrong; this decides only what is worth offering.

import { isDrawn, UNDECIDED } from './model.js';

/**
 * ctx: { rows, lines, can: {place, structure}, finished (tournament), field
 * (confirmed entrants, null unknown), minimum (the format's fewest) }.
 */
export const pressNow = (row, ctx) => {
  const { rows, lines, can, finished, field = null, minimum = 0 } = ctx;
  const ins = lines.filter(l => l.target === row.id);
  const outs = lines.filter(l => l.source === row.id);
  const fed = ins.length === 0 || ins.every(l => l.fired_at);
  const drawn = isDrawn(row);
  const undecided = row.format === UNDECIDED;
  const complete = row.status === 'complete';
  const nextDrawn = outs.map(l => rows.find(r => r.id === l.target)).filter(r => r && isDrawn(r));

  // The state, as a word key.
  let state = 'ready';
  if (complete) state = outs.length ? 'closed' : 'decided';
  else if (row.status === 'running' || drawn) state = row.finished ? 'allIn' : 'playing';
  else if (!fed) state = 'waits';
  else if (undecided) state = 'undecided';

  const primary = [];
  const more = [];
  let blocked = null;

  if (row.swiss_rounds?.pair_next && can.place && !finished) {
    primary.push({ kind: 'pairNext', round: row.swiss_rounds.pair_next });
  }
  if (!drawn && fed && !undecided && !finished && can.place) {
    // Only the first stage is filled from the entrants themselves (K72).
    const short = ins.length === 0 && field !== null && minimum > field;
    primary.push({ kind: 'draw', off: short });
    if (short) blocked = { have: field, need: minimum };
  }
  if (drawn && !complete && row.finished && outs.length && can.place && !finished) {
    primary.push({ kind: 'seeThrough' });
  }
  if (row.can_finish && can.place && !primary.length) primary.push({ kind: 'finish' });
  if (complete && can.place) {
    outs.filter(l => l.fire === 'manual' && !l.fired_at && l.id)
      .forEach(line => primary.push({ kind: 'send', line }));
  }

  // A knockout fed by links can be drawn early, seats waiting for places (P1d),
  // only while a stage before it has not finished (N35).
  if (!drawn && !fed && !undecided && !finished && can.place
      && ['single_elimination', 'double_elimination'].includes(row.format)
      && (row.placement || 'cross') === 'cross'
      && ins.some(l => !rows.find(r => r.id === l.source)?.finished)) {
    more.push({ kind: 'drawEarly' });
  }

  // A stage finished by mistake opens again, even the one that ended the
  // tournament: the server says when it can (`can_reopen`).
  const reopen = drawn && !nextDrawn.length && can.place && (row.can_reopen ?? (complete && !finished && outs.length > 0));

  let held = null;
  if (drawn && !finished) {
    if (!nextDrawn.length) {
      if (!complete && can.structure) more.push({ kind: 'format' });
      if (!complete && can.place) more.push({ kind: 'undo' });
    } else if (can.place || can.structure) {
      // Why nothing can be changed here (K29).
      held = nextDrawn[0];
    }
  }
  if (reopen) more.push({ kind: 'reopen' });
  return { state, primary, more, blocked, held };
};

/**
 * What a stage that is not drawn is waiting for, read from the links that feed
 * it (never from its position in the list): several stages, or one that either
 * still has to close or has closed and waits for the press.
 */
export const waitsOn = (row, rows, lines) => {
  const ins = lines.filter(l => l.target === row.id && !l.fired_at);
  const all = lines.filter(l => l.target === row.id);
  if (!ins.length) return null;
  if (new Set(all.map(l => l.source)).size > 1) return { kind: 'all' };
  const source = rows.find(r => r.id === ins[0].source);
  if (!source) return null;
  if (!ins.some(l => l.fire === 'manual')) return { kind: 'close', source };
  return { kind: source.status === 'complete' ? 'press' : 'closePress', source };
};

/** The stage being played or waiting to be: where the eye should land. */
export const currentStage = rows => rows.find(r => r.status === 'running')
  || rows.find(r => r.status !== 'complete') || null;
