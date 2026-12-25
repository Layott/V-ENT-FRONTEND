// node src/components/overlays/history.test.mjs
import assert from 'node:assert/strict';
import { start, commit, undo, mapHistory } from './history.js';

let h = start({ n: 0 });
assert.equal(h.past.length, 0);
assert.equal(undo(h), h, 'nothing to undo leaves it as it was');

h = commit(h, { n: 1 });
h = commit(h, { n: 2 });
assert.equal(undo(h).now.n, 1, 'one change at a time');
assert.equal(undo(undo(h)).now.n, 0);

assert.equal(commit(h, { n: 2 }), h, 'a change that changes nothing is not a step');

// Typing, dragging and a colour wheel are one change while they keep going.
let t = start({ words: '' });
t = commit(t, { words: 'a' }, 'words', 1000);
t = commit(t, { words: 'ab' }, 'words', 1500);
t = commit(t, { words: 'abc' }, 'words', 2200);
assert.equal(t.past.length, 1);
assert.equal(undo(t).now.words, '');
t = commit(t, { words: 'abcd' }, 'words', 5000);
assert.equal(t.past.length, 2, 'a pause starts a new step');
t = commit(t, { words: 'abcd!' }, 'other', 5100);
assert.equal(t.past.length, 3, 'another thing starts a new step');

// An undo ends the run, so the next change is its own step.
let u = commit(commit(start({ n: 0 }), { n: 1 }, 'x', 0), { n: 2 }, 'y', 10);
u = undo(u);
u = commit(u, { n: 3 }, 'x', 20);
assert.equal(undo(u).now.n, 1);

// Ids handed out by the server reach every step, not only the present one.
const m = mapHistory(commit(start({ id: 't' }), { id: 't', on: 1 }), (s) => ({ ...s, id: 'a1' }));
assert.equal(m.now.id, 'a1');
assert.equal(undo(m).now.id, 'a1');

let long = start({ n: 0 });
for (let i = 1; i <= 150; i += 1) long = commit(long, { n: i });
assert.equal(long.past.length, 100);

console.log('history: every claim holds');
