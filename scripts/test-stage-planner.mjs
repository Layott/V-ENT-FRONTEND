// The stage planner's pure parts (inbox 720, package B5).
//
//   node scripts/test-stage-planner.mjs
//
// The body test holds what stages/set/ is sent to what the screen sent before
// the planner was folded (24 December 2026): the fixture was made by running
// that day's savePlan code over the plan in it.

import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  blankRow, defaultSettings, draftFromRows, newLine, ownName, planBody,
} from '../src/components/tournament-manage/stages/model.js';
import { planChanges } from '../src/components/tournament-manage/stages/changes.js';
import {
  dropStage, formatChoices, groupChoices, groupCount, isPlainLine, linkTargets, mayTrade, plainChain, throughChoices,
  tradeStages, usesOf,
} from '../src/components/tournament-manage/stages/options.js';
import {
  decidingStage, ffaPlan, fitShapes, groupPlan, gslPlan, shapePlan, sizesNeeded, stageFields, stageMatches, swissCut,
} from '../src/components/tournament-manage/stages/shapes.js';
import { currentStage, pressNow, waitsOn } from '../src/components/tournament-manage/stages/press.js';

let failures = 0;
const test = (name, fn) => {
  try {
    fn();
    console.log(`  ok   ${name}`);
  } catch (err) {
    failures += 1;
    console.log(`  FAIL ${name}\n       ${err.message}`);
  }
};

test('the stage that decides the winner is the top half, not the last row', () => {
  const rows = [{ id: 1 }, { id: 2 }, { id: 3 }];
  const split = [{ source: 1, target: 2, place_from: 1 }, { source: 1, target: 3, place_from: 4 }];
  assert.equal(decidingStage(rows, split), 2);
  assert.equal(decidingStage(rows, [...split].reverse()), 2);
  assert.equal(decidingStage(rows, [{ source: 1, target: 2, place_from: 1 }, { source: 2, target: 3, place_from: 1 }]), 3);
  // Two pools into one final; two pools with no final; one stage alone.
  assert.equal(decidingStage(rows, [{ source: 1, target: 3, place_from: 1 }, { source: 2, target: 3, place_from: 1 }]), 3);
  assert.equal(decidingStage(rows, []), null);
  assert.equal(decidingStage([{ id: 1 }], []), null);
});

test('the body sent to stages/set/ is what the screen sent before', () => {
  const was = JSON.parse(fs.readFileSync(new URL('./fixtures/stage-plan-body.json', import.meta.url)));
  assert.equal(JSON.stringify(planBody(was.draft, was.draftLines, v => `ISO(${v})`)), JSON.stringify(was.sent));
});

test('links follow a stage that is moved or removed', () => {
  const stages = [['a', 8], ['b', 4], ['c', 0]].map(([key, advances]) => ({ key, advances }));
  const lines = [newLine('1', 'a', 'b', 8), newLine('2', 'b', 'c', 4)];
  const says = p => p.lines.map(l => `${l.source}>${l.target}:${l.place_to}`).join(' ');
  const up = tradeStages(stages, lines, 1, 0);
  assert.equal(up.stages.map(r => r.key + r.advances).join(' '), 'b8 a4 c0');
  assert.equal(says(up), 'b>a:8 a>c:4');
  assert.equal(says(tradeStages(stages, lines, 1, 2)), 'a>c:8 c>b:4');
  assert.equal(says(dropStage(stages, lines, 0)), 'b>c:4');
  assert.equal(says(dropStage(stages, lines, 1)), 'a>c:8');
  assert.equal(says(dropStage(stages, lines, 2)), 'a>b:8');
  assert.equal(mayTrade(stages, lines, 0, -1), false);
  assert.equal(mayTrade([{ key: 'a', drawn: true }, stages[1]], [], 1, 0), false);
  const fork = [newLine('1', 'a', 'b', 2), newLine('2', 'a', 'c', 2)];
  assert.equal(mayTrade(stages, fork, 0, 1), false);
  assert.equal(mayTrade(stages, fork, 1, 2), true);
});

test('a blank row and a link are what they were', () => {
  assert.equal(blankRow('new-1', 'round_robin', {}).advances, 2);
  assert.equal(blankRow('new-1', 'single_elimination', {}).advances, 0);
  assert.equal(defaultSettings('battle_royale', { maps: 6 }).maps, 6);
  assert.equal(newLine('k', 'a', 'b', 4).place_to, 4);
});

const keys = field => fitShapes(field).map(s => s.key).join(',');

test('shapes that fit a field', () => {
  assert.equal(keys(16), 'groups,swiss,gsl,split');
  assert.deepEqual(groupPlan(16), { groups: 4, low: 4, high: 4, cut: 8 });
  assert.deepEqual(groupPlan(14), { groups: 4, low: 3, high: 4, cut: 8 });
  assert.equal(groupPlan(5), null);
  assert.equal(groupPlan(100).groups, 32);
  assert.equal(swissCut(7), null);
  assert.equal(swissCut(16), 8);
  assert.equal(gslPlan(12), null);
  assert.deepEqual(gslPlan(8), { groups: 2, cut: 4 });
  assert.equal(keys(4), '');
  assert.equal(keys(6), 'groups,split');
  assert.equal(keys(0), '');
});

test('a battle royale is offered lobbies only, and only past one lobby', () => {
  assert.deepEqual(fitShapes(48, { br: true, lobby: 12 }).map(s => s.key), ['ffa']);
  assert.equal(ffaPlan(12, 12), null);
  assert.equal(fitShapes(10, { br: true, lobby: 12 }).length, 0);
});

// The server's numbers: a table is n(n-1)/2 a leg, a knockout n-1.
const shapeOf = (format, n, legs) => (format.includes('elimination') ? n - 1 : (n * (n - 1) / 2) * legs);

test('match counts of the mockup: 31, 39, 27, 176', () => {
  const plan = (first, firstExtra, advances) => {
    const stages = [{ key: 'a', format: first, settings: {}, ...firstExtra },
                    { key: 'b', format: 'single_elimination', settings: {} }];
    const lines = [newLine('k', 'a', 'b', advances)];
    const sizes = stageFields(stages, lines, 16, 'key');
    return stages.reduce((sum, s, i) => sum + stageMatches(s, sizes[i], shapeOf), 0);
  };
  assert.equal(plan('round_robin', { groups: 4 }, 2), 31);
  assert.equal(plan('swiss', {}, 8), 39);
  assert.equal(plan('gsl', {}, 2), 27);
  const split = [{ key: 'a', format: 'round_robin', settings: { legs: 1 } },
                 { key: 'b', format: 'round_robin', settings: { legs: 1 } },
                 { key: 'c', format: 'round_robin', settings: { legs: 1 } }];
  const lines = [newLine('k', 'a', 'b', 8), { ...newLine('j', 'a', 'c', 16), place_from: 9 }];
  const sizes = stageFields(split, lines, 16, 'key');
  assert.deepEqual(sizes, [16, 8, 8]);
  assert.equal(split.reduce((sum, s, i) => sum + stageMatches(s, sizes[i], shapeOf), 0), 176);
  assert.deepEqual(sizesNeeded(split, sizes), ['16:1', '8:1']);
});

test('each shape builds the plan its count is read from', () => {
  const totals = fitShapes(16).map(shape => {
    const plan = shapePlan(shape);
    const stages = plan.stages.map((s, i) => ({ ...s, key: i }));
    const lines = plan.links.map(l => ({ ...newLine('k', l.source, l.target, l.place_to), place_from: l.place_from }));
    const sizes = stageFields(stages, lines, 16, 'key');
    return stages.reduce((sum, s, i) => sum + stageMatches(s, sizes[i], shapeOf), 0);
  });
  assert.deepEqual(totals, [31, 39, 27, 176]);
  assert.equal(shapePlan({ key: 'ffa' }), null);
});

test('the top of each lobby is counted once per lobby', () => {
  const br = (key, extra) => ({ key, format: 'battle_royale', settings: { lobby_size: 12, ...extra } });
  const stages = [br('a', { advance_by: 'lobby' }), br('b', { advance_by: 'lobby' }), br('c', {})];
  const lines = [newLine('k', 'a', 'b', 4), newLine('j', 'b', 'c', 6)];
  assert.deepEqual(stageFields(stages, lines, 48, 'key'), [48, 16, 12]);
});

test('a count that depends on play is not said', () => {
  assert.equal(stageMatches({ format: 'battle_royale' }, 48, shapeOf), null);
  assert.equal(stageMatches({ format: 'undecided' }, 8, shapeOf), null);
  assert.equal(stageMatches({ format: 'single_elimination', settings: { third_place: true } }, 8, shapeOf), 8);
});

const catalogue = [
  { key: 'round_robin', uses: ['legs', 'seeding', 'best_of', 'table_points'], can_feed_into: ['single_elimination', 'round_robin'] },
  { key: 'single_elimination', uses: ['third_place', 'every_place', 'final_length', 'legs', 'seeding', 'best_of'], can_feed_into: [] },
  { key: 'aggregate_2v2', uses: ['legs'], can_feed_into: [] },
  { key: 'swiss', uses: ['best_of'], can_feed_into: ['single_elimination'] },
];

test('only what the format uses, narrowed by its own switches', () => {
  const se = { format: 'single_elimination', settings: { every_place: true } };
  assert.equal(usesOf(catalogue, se).has('third_place'), false);
  assert.equal(usesOf(catalogue, { ...se, settings: { threshold: 2 } }).has('final_length'), false);
  assert.equal(usesOf(catalogue, { ...se, settings: {} }, { field: 3 }).has('third_place'), false);
  assert.equal(usesOf(catalogue, { ...se, settings: {} }, { fed: true }).has('seeding'), false);
});

test('choices that can be saved', () => {
  assert.deepEqual(formatChoices(catalogue, { format: 'single_elimination' }, [{ format: 'round_robin' }]).map(f => f.key),
    ['round_robin', 'single_elimination']);
  assert.deepEqual(groupChoices({ format: 'round_robin', groups: 0 }, 8), [0, 2, 3, 4]);
  assert.deepEqual(groupChoices({ format: 'swiss' }, 8), []);
  assert.deepEqual(throughChoices({ format: 'round_robin', groups: 4 }, 16, 2), [1, 2, 3, 4]);
  assert.deepEqual(throughChoices({ format: 'swiss' }, 16, 8), [1, 2, 4, 8, 16]);
  assert.deepEqual(throughChoices({ format: 'gsl' }, 16, 9), [2]);
  assert.equal(groupCount({ format: 'bracket_groups', groups: 0, settings: { group_size: 4 } }, 10), 3);
  const draft = [{ key: 'a', format: 'swiss' }, { key: 'b', format: 'round_robin' }, { key: 'c', format: 'single_elimination' }];
  assert.deepEqual(linkTargets(catalogue, draft, 0).map(r => r.key), ['c']);
  assert.deepEqual(linkTargets(catalogue, draft, 2), []);
});

test('a chain reads as a list; a branch gets the map', () => {
  const stages = [{ key: 'a' }, { key: 'b' }, { key: 'c' }];
  assert.equal(plainChain(stages, [newLine('1', 'a', 'b'), newLine('2', 'b', 'c')], 'key'), true);
  assert.equal(plainChain(stages, [newLine('1', 'a', 'b'), newLine('2', 'a', 'c')], 'key'), false);
  assert.equal(isPlainLine({ ...newLine('1', 'a', 'b'), carry_points: true }, 0, 1), false);
});

const can = { place: true, structure: true };
const kinds = list => list.map(a => a.kind).join(',');
const S = (id, extra = {}) => ({ id, format: 'round_robin', status: 'pending', finished: false, ...extra });
const L = (source, target, extra = {}) => ({ id: source * 10 + target, source, target, fire: 'after_preview', fired_at: null, ...extra });

test('what to press on an undrawn plan', () => {
  const rows = [S(1), S(2, { format: 'single_elimination' })];
  const ctx = { rows, lines: [L(1, 2)], can, finished: false, field: 16, minimum: 3 };
  assert.equal(kinds(pressNow(rows[0], ctx).primary), 'draw');
  assert.equal(pressNow(rows[0], ctx).primary[0].off, false);
  assert.equal(pressNow(rows[1], ctx).state, 'waits');
  assert.equal(kinds(pressNow(rows[1], ctx).primary), '');
  assert.equal(kinds(pressNow(rows[1], ctx).more), 'drawEarly');
  assert.equal(pressNow(rows[0], { ...ctx, field: 2 }).primary[0].off, true);
  assert.deepEqual(pressNow(rows[0], { ...ctx, field: 0 }).blocked, { have: 0, need: 3 });
});

test('every match in: see who goes through, and no placeholders any more', () => {
  const rows = [S(1, { status: 'running', drawn_at: 'x', finished: true }), S(2, { format: 'single_elimination' })];
  const ctx = { rows, lines: [L(1, 2)], can, finished: false };
  assert.equal(kinds(pressNow(rows[0], ctx).primary), 'seeThrough');
  assert.equal(pressNow(rows[0], ctx).state, 'allIn');
  assert.equal(kinds(pressNow(rows[0], ctx).more), 'format,undo');
  assert.equal(kinds(pressNow(rows[1], ctx).more), '');
  assert.equal(currentStage(rows).id, 1);
});

test('closed, with the next drawn: nothing to change here, and it says why', () => {
  const rows = [S(1, { status: 'complete', drawn_at: 'x' }), S(2, { status: 'running', drawn_at: 'x' })];
  const now = pressNow(rows[0], { rows, lines: [L(1, 2, { fired_at: 'x' })], can, finished: false });
  assert.equal(kinds(now.more), '');
  assert.equal(now.held.id, 2);
});

test('closed with a link that waits for a press', () => {
  const rows = [S(1, { status: 'complete', drawn_at: 'x' }), S(2)];
  const now = pressNow(rows[0], { rows, lines: [L(1, 2, { fire: 'manual' })], can, finished: false });
  assert.equal(kinds(now.primary), 'send');
  assert.equal(kinds(now.more), 'reopen');
});

test('a deleted Swiss round is drawn from the row', () => {
  const rows = [S(1, { format: 'swiss', status: 'running', drawn_at: 'x', swiss_rounds: { pair_next: 3 } })];
  const now = pressNow(rows[0], { rows, lines: [], can, finished: false });
  assert.deepEqual(now.primary, [{ kind: 'pairNext', round: 3 }]);
});

test('a finished tournament offers nothing', () => {
  const rows = [S(1, { status: 'complete', drawn_at: 'x' })];
  const now = pressNow(rows[0], { rows, lines: [], can, finished: true });
  assert.equal(now.state, 'decided');
  assert.equal(now.primary.length + now.more.length, 0);
});

test('the stage that ended the tournament can be opened again when the server says so', () => {
  const rows = [S(1, { status: 'complete', drawn_at: 'x', can_reopen: true })];
  const kinds = who => pressNow(rows[0], { rows, lines: [], can: who, finished: true }).more.map(a => a.kind);
  assert.deepEqual(kinds(can), ['reopen']);
  assert.deepEqual(kinds({}), []);
});

test('nobody without the permission is offered it', () => {
  const rows = [S(1)];
  const now = pressNow(rows[0], { rows, lines: [], can: {}, finished: false, field: 8, minimum: 3 });
  assert.equal(now.primary.length + now.more.length, 0);
});

test("a stage stored with a format's own name has no name", () => {
  for (const label of ['Double elimination', 'Single elimination', 'Battle royale points', '']) {
    assert.equal(ownName(label), '', label);
  }
  assert.equal(ownName('Knockout'), 'Knockout');
  const [row] = draftFromRows([{ id: 1, format: 'single_elimination', label: 'Double elimination' }], {}, v => v);
  assert.equal(row.label, '');
});

test('a waiting stage names what feeds it, not the stage before it in the list', () => {
  const rows = [S(1, { status: 'complete' }), S(2), S(3)];
  const lines = [L(1, 2, { fire: 'manual', fired_at: 'x' }), L(1, 3, { fire: 'manual' })];
  assert.deepEqual(waitsOn(rows[2], rows, lines), { kind: 'press', source: rows[0] });
  assert.equal(waitsOn(rows[1], rows, lines), null);
  assert.equal(waitsOn(rows[2], [S(1), S(2), S(3)], lines).kind, 'closePress');
  assert.equal(waitsOn(rows[1], rows, [L(1, 2)]).kind, 'close');
  assert.equal(waitsOn(rows[2], rows, [L(1, 3), L(2, 3)]).kind, 'all');
});

test('what somebody else changed in the plan', () => {
  const was = [{ id: 1, format: 'round_robin', label: 'Groups', advances: 2, settings: { best_of: 1, legs: 1 } },
    { id: 2, format: 'single_elimination', label: '', settings: {} }];
  const link = L(1, 2, { place_from: 1, place_to: 2 });
  assert.deepEqual(planChanges(was, [link], structuredClone(was), [{ ...link }]), []);
  // Key order and empty values are not a change.
  assert.deepEqual(planChanges(was, [], [{ ...was[0], settings: { legs: 1, best_of: 1 }, rules: {} }, was[1]], []), []);
  const now = [{ ...was[0], label: 'Pools', settings: { best_of: 3, legs: 1 } }, { id: 9, format: 'swiss' }];
  const found = planChanges(was, [link], now, [{ ...link, place_to: 4 }]);
  assert.deepEqual(found.map(c => c.kind), ['changed', 'added', 'removed', 'links']);
  assert.deepEqual(found[0].fields, ['label', 'best_of']);
});

console.log(failures ? `${failures} failed` : 'all passed');
process.exit(failures ? 1 : 0);
