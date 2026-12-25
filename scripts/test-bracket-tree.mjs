// Every match of a knockout sits level with the middle of the two that feed it,
// at any size of field, byes included (inbox 720, N17, N18).
//
//   node scripts/test-bracket-tree.mjs
import assert from 'node:assert/strict';
import { bracketLayout, lastRoundKind } from '../src/lib/bracketTree.js';

let failures = 0;
const test = (name, fn) => {
  try { fn(); console.log(`  ok   ${name}`); }
  catch (err) { failures += 1; console.log(`  FAIL ${name}\n       ${err.message}`); }
};

// A single elimination of `n`, the way the engine draws it: round 1 holds only
// the matches actually played, and a bye is a seed sitting in round 2.
function knockout(n) {
  let size = 2;
  while (size < n) size *= 2;
  let id = 0;
  const order = s => (s === 2 ? [1, 2] : order(s / 2).flatMap(a => [a, s + 1 - a]));
  let seats = order(size).map(seed => (seed <= n ? { kind: 'seed' } : null));
  const rounds = [];
  while (seats.length > 1) {
    const next = [];
    const matches = [];
    for (let i = 0; i < seats.length; i += 2) {
      const [a, b] = [seats[i], seats[i + 1]];
      if (a && b) {
        id += 1;
        matches.push({
          match_id: id,
          slots: [a, b].map((s, k) => (s.id
            ? { slot: k + 1, kind: 'winner', from: { match_id: s.id } }
            : { slot: k + 1, kind: 'seed' })),
        });
        next.push({ id });
      } else next.push(a || b);
    }
    rounds.push({ matches });
    seats = next;
  }
  return rounds;
}

for (const n of [2, 4, 5, 8, 13, 16, 27]) {
  test(`field of ${n}: centred on its feeders, nothing overlaps`, () => {
    const rounds = knockout(n);
    const out = bracketLayout(rounds, { height: 100, gap: 10 });
    const y = new Map(out.nodes.map(x => [x.match.match_id, x.y]));
    assert.equal(out.nodes.length, n - 1);
    for (const round of rounds) {
      for (const m of round.matches) {
        const from = m.slots.filter(s => s.from).map(s => y.get(s.from.match_id));
        if (from.length) assert.equal(y.get(m.match_id), from.reduce((a, b) => a + b, 0) / from.length);
      }
    }
    for (let c = 0; c < rounds.length; c += 1) {
      const col = out.nodes.filter(x => x.col === c).map(x => x.y).sort((a, b) => a - b);
      col.slice(1).forEach((v, i) => assert.ok(v - col[i] >= 100, `column ${c} overlaps`));
    }
    assert.equal(out.links.length, rounds.flatMap(r => r.matches).flatMap(m => m.slots).filter(s => s.from).length);
  });
}

test('no feeders named: pairs still meet in the middle', () => {
  const rounds = [{ matches: [{ match_id: 1 }, { match_id: 2 }] }, { matches: [{ match_id: 3 }] }];
  const out = bracketLayout(rounds, { height: 100, gap: 10 });
  assert.equal(out.nodes.find(n => n.match.match_id === 3).y, 55);
  assert.equal(out.links.length, 2);
});

test('the last round of each side of a double elimination is named a final', () => {
  assert.equal(lastRoundKind('double_elimination', 'winners', 2, 3), 'winners_final');
  assert.equal(lastRoundKind('double_elimination', 'losers', 3, 4), 'losers_final');
  assert.equal(lastRoundKind('double_elimination', 'winners', 1, 3), null);
  assert.equal(lastRoundKind('single_elimination', 'winners', 2, 3), null);
});

if (failures) process.exit(1);
