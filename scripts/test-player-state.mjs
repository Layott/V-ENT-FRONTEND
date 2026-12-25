// The one box at the top of a tournament page, per state (inbox 720, B4b).
//
//   node scripts/test-player-state.mjs
import assert from 'node:assert/strict';
import { nextMatch, playerState, podium, reportFrom } from '../src/lib/playerState.js';

let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log(`  ok   ${name}`); }
  catch (err) { failures += 1; console.log(`  FAIL ${name}\n       ${err.message}`); }
};

const entry = { registration_id: 1, status: 'confirmed' };
const side = id => (id ? { registration_id: id, name: `P${id}` } : null);
const m = (match_id, a, b, status = 'scheduled', extra = {}) => ({
  match_id, round_number: 1, match_number: match_id, participant_1: side(a), participant_2: side(b), status, ...extra,
});
const bracket = (matches, more = {}) => ({ bracket_type: 'single_elimination', rounds: [{ matches }], stages: [], standings: [], ...more });
const state = (matches, over = {}) => playerState({ status: 'live', entry, registered: true, bracket: bracket(matches), ...over }).kind;

test('a stranger has no box', () => assert.equal(playerState({ status: 'live', entry: null, registered: false }), null));
test('removed', () => assert.equal(playerState({ status: 'live', entry: null, registered: true }).kind, 'removed'));
test('in, not drawn', () => assert.equal(state([], { status: 'registration_open' }), 'in'));
test('waiting for approval', () => assert.equal(state([], { entry: { ...entry, status: 'pending' } }), 'approval'));
test('check in', () => assert.equal(state([], { actions: [{ action: 'check_in' }] }), 'check_in'));
test('play now', () => assert.equal(state([m(1, 1, 2)]), 'play'));
test('waiting for a named match', () => assert.equal(state([m(1, 1, 2, 'completed', { winner_registration_id: 1 }), m(2, 1, null)]), 'waiting'));
test('sent', () => assert.equal(state([m(1, 1, 2, 'pending_opponent_confirm')], { report: 'you' }), 'sent'));
test('to confirm', () => assert.equal(state([m(1, 1, 2, 'pending_opponent_confirm')], { report: 'them' }), 'confirm'));

// Who sent it comes from the match record, for every kind of person on each
// side. The captain (or lone player) acts; a club or squad member does not.
const detail = ({ viewerSide, acts, sentBy, byMe = false, serverSaysSide = true }) => ({
  your_side: viewerSide,
  your_slot: acts ? viewerSide : null,
  score_submissions: [{ confirmed: false, mine: byMe, ...(serverSaysSide ? { side: sentBy } : {}) }],
});
const WHO = [['player or captain', true], ['club member', false], ['squad member', false]];
for (const viewerSide of [1, 2]) {
  for (const [who, acts] of WHO) {
    for (const sentBy of [1, 2]) {
      const byMe = acts && sentBy === viewerSide;
      const from = byMe ? 'you' : sentBy === viewerSide ? 'your_side' : 'them';
      const kind = from === 'them' && acts ? 'confirm' : 'sent';
      test(`side ${viewerSide} ${who}, sent by side ${sentBy}: ${kind} (${from})`, () => {
        const report = reportFrom(detail({ viewerSide, acts, sentBy, byMe }));
        assert.equal(report, from);
        const got = playerState({ status: 'live', registered: true,
          entry: { registration_id: viewerSide, status: 'confirmed', you_act: acts },
          bracket: bracket([m(1, 1, 2, 'pending_opponent_confirm')]), report });
        assert.equal(got.kind, kind);
        if (kind === 'sent') assert.equal(got.from, from);
      });
    }
    test(`side ${viewerSide} ${who}, record silent about the side: never "you"`, () => {
      const report = reportFrom(detail({ viewerSide, acts, sentBy: 1, serverSaysSide: false }));
      assert.equal(report, acts ? 'them' : 'unknown');
    });
  }
}
test('no match record read: nobody is told they sent it', () => {
  const got = playerState({ status: 'live', entry, registered: true,
    bracket: bracket([m(1, 1, 2, 'pending_opponent_confirm')]) });
  assert.deepEqual([got.kind, got.from], ['sent', 'unknown']);
});
test('entry not accepted', () => assert.deepEqual(
  playerState({ status: 'live', entry: null, registered: false, ended: 'not_accepted' }),
  { kind: 'place_ended', why: 'not_accepted' }));
test('neither turned up, once over', () => assert.equal(playerState({ status: 'completed', entry, registered: true,
  bracket: bracket([m(1, 1, 2, 'bye', { forfeit_reason: 'both_no_show' })]) }).neither, true));
test('disputed', () => assert.equal(state([m(1, 1, 2, 'disputed')]), 'disputed'));
test('knocked out', () => {
  const got = playerState({ status: 'live', entry, registered: true,
    bracket: bracket([m(1, 1, 2, 'completed', { winner_registration_id: 2, loser_place: 5 })]) });
  assert.deepEqual([got.kind, got.place], ['out', 5]);
});
test('won', () => assert.equal(state([], { status: 'completed', bracket: bracket([], { standings: [{ registration_id: 1, rank: 1 }] }) }), 'won'));
test('placed', () => assert.equal(state([], { status: 'completed' }), 'finished'));
test('placed from the entry', () => assert.equal(playerState({ status: 'completed', entry, registered: true, place: 5 }).place, 5));
test('cancelled', () => assert.equal(state([], { status: 'cancelled' }), 'cancelled'));
test('table: waits for the next round', () => assert.equal(
  state([], { bracket: bracket([m(1, 1, 2, 'completed')], { bracket_type: 'swiss' }) }), 'next_round'));
test('out in the groups while the knockout plays', () => assert.equal(state([], {
  bracket: bracket([m(9, 3, 4)], { stage_id: 2, stages: [{ id: 1 }, { id: 2, drawn: true }] }),
  earlier: { standings: [{ registration_id: 1, rank: 3, status: 'eliminated' }] },
}), 'out'));

test('after a result the recorder goes where the winner goes', () => {
  const all = [m(1, 1, 2, 'completed', { winner_registration_id: 1 }), m(2, 3, 4), m(3, 1, 5)];
  assert.equal(nextMatch(all, all[0]).match_id, 3);
  assert.equal(nextMatch([all[0], all[1]], all[0]).match_id, 2);
  assert.equal(nextMatch(all, all[0], { regId: 1 }).match_id, 3);
});

test('the podium', () => {
  assert.equal(podium([]), null);
  const got = podium([1, 3, 3, 2].map(n => ({ final_position: n })));
  assert.equal(got.third.length, 2);
});

if (failures) process.exit(1);
