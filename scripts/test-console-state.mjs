// node scripts/test-console-state.mjs
import assert from 'node:assert/strict';
import {
  bracketPeople, drawBoxState, drawIsDue, entrantsNeeded, finalPlaces, firstRound, groupsToReopen,
  sortMatches, toRecord,
} from '../src/lib/consoleState.js';

let n = 0;
const test = (name, fn) => { fn(); n += 1; console.log(`ok  ${name}`); };
const m = (id, status, p1 = true, p2 = true, extra = {}) => ({
  id, status, round: 1, match_number: id, p1: p1 ? {} : null, p2: p2 ? {} : null, ...extra,
});

test('what can be played is on top, a problem first, finished apart', () => {
  const out = sortMatches([m(1, 'completed'), m(2, 'scheduled', true, false), m(3, 'scheduled'),
    m(4, 'disputed'), m(5, 'bye', true, false), m(6, 'in_progress')]);
  assert.deepEqual(out.ready.map(x => x.id), [4, 6, 3]);
  assert.deepEqual(out.waiting.map(x => x.id), [2]);
  assert.deepEqual(out.finished.map(x => x.id), [1, 5]);
});

test('play order goes by time, untimed last', () => {
  const out = sortMatches([m(1, 'scheduled'),
    m(2, 'scheduled', true, true, { scheduled_at: '2026-12-24T12:00:00Z' }),
    m(3, 'scheduled', true, true, { scheduled_at: '2026-12-24T11:00:00Z' })], true);
  assert.deepEqual(out.ready.map(x => x.id), [3, 2, 1]);
});

test('a dispute is not counted as a result to record', () => {
  assert.deepEqual(toRecord([m(1, 'disputed'), m(2, 'scheduled'), m(3, 'scheduled', false)]).map(x => x.id), [2]);
});

test('the draw box only where a one-format bracket is still to be drawn', () => {
  const base = { status: 'registration_open', drawn: false, staged: false, battleRoyale: false };
  assert.equal(drawBoxState(base), 'draw');
  assert.equal(drawBoxState({ ...base, status: 'draft' }), 'draft');
  for (const no of [{ drawn: true }, { staged: true }, { battleRoyale: true }, { status: 'cancelled' },
    { status: 'completed' }]) assert.equal(drawBoxState({ ...base, ...no }), null, JSON.stringify(no));
});

test('how many are missing', () => {
  assert.deepEqual(entrantsNeeded({ confirmed: 1, tournamentMin: 0, formatMin: 4 }), { need: 4, missing: 3 });
  assert.deepEqual(entrantsNeeded({ confirmed: 9, tournamentMin: 8, formatMin: 2 }), { need: 8, missing: 0 });
  assert.deepEqual(entrantsNeeded({ confirmed: 0 }), { need: 2, missing: 2 });
});

test('round one of a knockout', () => {
  assert.deepEqual(firstRound('single_elimination', 16), { matches: 8, byes: 0 });
  assert.deepEqual(firstRound('single_elimination', 5), { matches: 1, byes: 3 });
  assert.equal(firstRound('round_robin', 8), null);
});

test('the draw is due when full or closed, not before', () => {
  const base = { status: 'registration_open', drawn: false, confirmed: 4, capacity: 8, closesAt: '2030-01-01T00:00:00Z', now: 0 };
  assert.equal(drawIsDue(base), false);
  assert.equal(drawIsDue({ ...base, confirmed: 8 }), true);
  assert.equal(drawIsDue({ ...base, status: 'registration_closed' }), true);
  assert.equal(drawIsDue({ ...base, closesAt: '1969-01-01T00:00:00Z' }), true);
  assert.equal(drawIsDue({ ...base, confirmed: 8, drawn: true }), false);
  assert.equal(drawIsDue({ ...base, confirmed: 8, status: 'cancelled' }), false);
});

const side = id => ({ registration_id: id });
const game = (a, b, status) => ({ participant_1: side(a), participant_2: b ? side(b) : null, status });

test('who can be swapped, and who has something left to leave', () => {
  const out = bracketPeople([{ matches: [game(1, 2, 'completed'), game(3, 4, 'scheduled'), game(5, null, 'bye')] },
    { matches: [game(1, null, 'scheduled')] }]);
  assert.deepEqual(out.all.sort(), [1, 2, 3, 4, 5]);
  assert.deepEqual(out.swappable.sort(), [3, 4, 5]);
  assert.deepEqual(out.leaving.sort(), [1, 3, 4, 5]);
  assert.equal(bracketPeople([{ matches: [game(1, 2, 'completed')] }], { pairedByRound: true }).leaving.length, 2);
});

test('a group opens again only when it is finished and sent somebody', () => {
  const rounds = [{ group_number: 1, matches: [{ status: 'completed' }] },
    { group_number: 2, matches: [{ status: 'scheduled' }] }];
  assert.deepEqual(groupsToReopen(rounds, [], 7), []);
  assert.deepEqual(groupsToReopen(rounds, [{ source: 7, group: null, fired_at: 'x' }], 7), [1]);
  assert.deepEqual(groupsToReopen(rounds, [{ source: 7, group: 2, fired_at: 'x' }], 7), []);
  assert.deepEqual(groupsToReopen(rounds, [{ source: 8, group: null, fired_at: 'x' }], 7), []);
});

test('final places, best first', () => {
  assert.deepEqual(finalPlaces([{ final_position: 3, a: 1 }, { final_position: null }, { final_position: 1 }])
    .map(r => r.final_position), [1, 3]);
});

console.log(`${n} passed`);
