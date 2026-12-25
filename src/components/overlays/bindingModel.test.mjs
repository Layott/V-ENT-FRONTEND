// The wiring screen's pure rules (inbox 719). Run:
//   node src/components/overlays/bindingModel.test.mjs

import assert from 'node:assert/strict';
import {
  buildBindings, wiringFromSaved, sameBindings, readingOrder, notOnPage,
  elementHint, secondsToMs, groupSlug, matchesSearch, keysToAsk, openSuggestions, markedField,
  enterKey, overlayAddress, scriptedLinks,
  openParts, connectParts, undoParts, nothingDrawn,
  stillConnected,
} from './bindingModel.js';

let passed = 0;
const test = (name, run) => {
  try { run(); passed += 1; } catch (err) {
    console.error(`FAIL ${name}\n${err.message}`);
    process.exitCode = 1;
  }
};

const saved = [
  { selector: '#a', kind: 'text', field: 'match.home.name', delay_ms: 250 },
  { selector: '#pic', kind: 'src', field: 'match.home.logo', delay_ms: 0, fit: 'cover', position: 'top' },
  {
    selector: '#list', kind: 'repeat', field: 'standings', delay_ms: 0, limit: 8,
    row_fields: [
      { selector: 'span', kind: 'text', field: 'name' },
      { selector: 'img', kind: 'src', field: 'logo', fit: 'contain' },
      { selector: 'b', kind: 'show', field: 'won' },
    ],
  },
];

test('a saved wiring comes back exactly, whatever the page lists', () => {
  const wiring = wiringFromSaved(saved);
  assert.deepEqual(buildBindings(wiring, []), saved);
  assert.ok(sameBindings(buildBindings(wiring, [{ selector: '#list' }, { selector: '#a' }]), saved));
});

test('the list order does not make a wiring unsaved, a change does', () => {
  const wiring = wiringFromSaved(saved);
  wiring['#a'] = { ...wiring['#a'], field: 'match.away.name' };
  assert.equal(sameBindings(buildBindings(wiring, []), saved), false);
});

test('bindings follow the order of the list', () => {
  const out = buildBindings(wiringFromSaved(saved), [{ selector: '#list' }, { selector: '#pic' }]);
  assert.deepEqual(out.map(b => b.selector), ['#list', '#pic', '#a']);
});

test('an element with no field is not a binding', () => {
  assert.deepEqual(buildBindings({ '#a': { kind: 'text', field: '' } }, []), []);
});

test('a row part set to nothing is left out, a list with no limit takes its rows', () => {
  const out = buildBindings({
    '#l': { kind: 'repeat', field: 'standings', rows: { span: '', em: 'name' }, rowKinds: { span: 'text', em: 'text' } },
  }, [{ selector: '#l', rows: 6 }]);
  assert.deepEqual(out[0].row_fields, [{ selector: 'em', kind: 'text', field: 'name' }]);
  assert.equal(out[0].limit, 6);
});

test('reading order is top to bottom then left to right, unplaced last', () => {
  const list = [
    { selector: 'c', rect: [500, 100, 10, 10] },
    { selector: 'z', rect: [0, 0, 0, 0] },
    { selector: 'b', rect: [20, 100, 10, 10] },
    { selector: 'a', rect: [900, 10, 10, 10] },
  ];
  assert.deepEqual(readingOrder(list).map(e => e.selector), ['a', 'b', 'c', 'z']);
});

test('wired but missing from the page', () => {
  assert.deepEqual(notOnPage(wiringFromSaved(saved), [{ selector: '#a' }]), ['#pic', '#list']);
});

test('the hint that tells two boxes apart', () => {
  assert.equal(elementHint({ id: 'hn', classes: 'x y', selector: '#hn' }), 'hn');
  assert.equal(elementHint({ classes: 'name big', selector: 'div > span' }), 'name');
  assert.equal(elementHint({ classes: ['score'], selector: 'div' }), 'score');
  assert.equal(elementHint({ selector: '#board > span:nth-of-type(2)' }), 'span:nth-of-type(2)');
});

test('seconds in steps of a tenth, stored in milliseconds, clamped', () => {
  assert.equal(secondsToMs('1.5'), 1500);
  assert.equal(secondsToMs('0.25'), 300);
  assert.equal(secondsToMs(''), 0);
  assert.equal(secondsToMs('-1'), 0);
  assert.equal(secondsToMs('99'), 10000);
});

test('a group name makes a key', () => {
  assert.equal(groupSlug('The match this link shows'), 'theMatchThisLinkShows');
  assert.equal(groupSlug('Champion and MVP'), 'championAndMvp');
});

test('every word searched for has to be there, in any case', () => {
  assert.ok(matchesSearch(['Home score', 'Clock', '3'], 'SCORE home'));
  assert.equal(matchesSearch(['Home score'], 'away'), false);
  assert.ok(matchesSearch(['Home score'], '  '));
});

test('values are asked for every field, and the first row of a wired list', () => {
  const keys = keysToAsk(
    [{ key: 'match.home.name' }, { key: 'standings' }],
    { '#l': { kind: 'repeat', field: 'standings' }, '#x': { kind: 'text', field: 'match.home.name' } },
    { standings: ['name', 'won'] },
  );
  // Row values first: the page only reads the first 500 names it is asked for.
  assert.deepEqual(keys, ['standings.0.name', 'standings.0.won', 'match.home.name', 'standings']);
});

test('Enter on a search that found nothing chooses nothing', () => {
  assert.equal(enterKey([{ key: '' }], 0, 'scroe'), null);
});

test('Enter chooses the line the keyboard is on', () => {
  const flat = [{ key: '' }, { key: 'match.home.score' }];
  assert.equal(enterKey(flat, 1, 'score'), 'match.home.score');
  assert.equal(enterKey(flat, 0, 'score'), '');
  assert.equal(enterKey([{ key: '' }], 0, '  '), '');
});

test('what the page sends that is not an element is left out', () => {
  const list = [null, 'x', 7, {}, { selector: 5 }, { selector: 'a', rect: [1, 1, 1, 1] }];
  assert.deepEqual(readingOrder(list).map(e => e.selector), ['a']);
});

test('a suggestion is offered only where it fits and nothing is connected', () => {
  const elements = [
    { selector: '#a', kind: 'text' }, { selector: '#b', kind: 'text' },
    { selector: '#p', kind: 'src' },
  ];
  const fields = [
    { key: 'match.home.name', kind: 'text', label: 'Home name' },
    { key: 'match.home.logo', kind: 'picture', label: 'Home picture' },
  ];
  const out = openSuggestions([
    { selector: '#a', field: 'match.home.name' },
    { selector: '#b', field: 'match.home.name' },
    { selector: '#p', field: 'match.home.name' },
    { selector: '#gone', field: 'match.home.name' },
    { selector: '#p', field: 'nothing.known' },
  ], elements, fields, { '#b': { field: 'match.home.name' } });
  assert.deepEqual(out, [{ selector: '#a', field: 'match.home.name', kind: 'text', label: 'Home name' }]);
});

test('a piece the file marks itself is never offered a guess, and says its field', () => {
  const elements = [{ selector: '#a', kind: 'text' }, { selector: '#b', kind: 'text' }];
  const fields = [{ key: 'match.clock', label: 'Clock', kind: 'text' }];
  const guesses = [{ selector: '#a', field: 'match.clock' }, { selector: '#b', field: 'match.clock' }];
  const out = openSuggestions(guesses, elements, fields, {}, (selector) => selector === '#a');
  assert.deepEqual(out.map((s) => s.selector), ['#b']);
  const node = (marks) => ({ closest: () => (marks ? { getAttribute: (n) => marks[n] ?? null } : null) });
  const page = { querySelector: (s) => ({ '#a': node({ 'data-vent': 'tournament.starts_time' }),
    '#l': node({ 'data-vent-src': 'tournament.logo' }), '#b': node(null) }[s] || null) };
  assert.equal(markedField(page, '#a'), 'tournament.starts_time');
  assert.equal(markedField(page, '#l'), 'tournament.logo');
  assert.equal(markedField(page, '#b'), '');
  assert.equal(markedField(null, '#a'), '');
});

test('the wiring address belongs to the kind that owns the overlay', () => {
  assert.equal(overlayAddress('http://api', 'event', 'wiring-con', 7), 'http://api/event/wiring-con/overlays/7');
  assert.equal(overlayAddress('http://api', 'tournament', 'cup', 7), 'http://api/tournament/cup/overlays/7');
});

test('match control and the on air picker exist for a tournament only', () => {
  assert.deepEqual(scriptedLinks('event', 'wiring-con'), []);
  assert.deepEqual(scriptedLinks('tournament', 'cup').map(l => l.href), [
    '/tournaments/cup/manage?tab=match-control', '/tournaments/cup/manage?tab=production',
  ]);
});

const list = {
  selector: '#l', kind: 'repeat', rows: 4,
  row_fields: [
    { selector: '.a', kind: 'text' }, { selector: '.b', kind: 'text' },
    { selector: '.c', kind: 'src' }, { selector: '.d', kind: 'text' },
  ],
};
const found = { '.a': 'name', '.b': 'won', '.c': 'logo', '.gone': 'lost' };

test('the parts still to connect leave the connected ones alone', () => {
  const wired = { kind: 'repeat', field: 'standings', rows: { '.b': 'played' } };
  assert.deepEqual(openParts(list, wired, found), { '.a': 'name', '.c': 'logo' });
  // A field another part already shows is not offered again.
  assert.deepEqual(openParts(list, { ...wired, rows: { '.d': 'name' } }, found), { '.b': 'won', '.c': 'logo' });
  assert.deepEqual(openParts(list, wired, undefined), {});
});

test('the count drops a column changed by hand after the press', () => {
  const added = { '.a': 'place', '.c': 'name' };
  assert.equal(stillConnected({ rows: { '.a': 'place', '.c': 'name' } }, added), 2);
  assert.equal(stillConnected({ rows: { '.a': 'tag' } }, added), 0);
  assert.equal(stillConnected(undefined, undefined), 0);
});

test('Use them fills only the unconnected, Undo puts it back', () => {
  const wired = { kind: 'repeat', field: 'standings', rows: { '.b': 'played' }, rowKinds: { '.b': 'text' } };
  const used = connectParts(list, wired, found);
  assert.deepEqual(used.patch.rows, { '.a': 'name', '.b': 'played', '.c': 'logo' });
  assert.deepEqual(used.patch.rowKinds, { '.a': 'text', '.b': 'text', '.c': 'src' });
  assert.deepEqual(used.added, { '.a': 'name', '.c': 'logo' });
  assert.deepEqual(undoParts({ ...wired, ...used.patch }, used.added).rows, { '.b': 'played' });
});

test('Undo leaves a part that was changed afterwards', () => {
  const used = connectParts(list, { kind: 'repeat', field: 'standings' }, found);
  const changed = { ...used.patch, rows: { ...used.patch.rows, '.a': 'tag' } };
  assert.deepEqual(undoParts(changed, used.added).rows, { '.a': 'tag' });
});

test('own words are saved with their binding, read back, and make it unsaved', () => {
  const saved_ = [{ selector: '#nm', kind: 'text', field: 'own.words', delay_ms: 0, words: 'Ada' }];
  const wiring = wiringFromSaved(saved_);
  assert.deepEqual(buildBindings(wiring), saved_);
  wiring['#nm'] = { ...wiring['#nm'], words: 'Bola' };
  assert.equal(sameBindings(buildBindings(wiring), saved_), false);
  wiring['#nm'] = { ...wiring['#nm'], words: '' };
  assert.equal(buildBindings(wiring)[0].words, '');
  wiring['#nm'] = { ...wiring['#nm'], field: 'match.home.name', words: undefined };
  assert.equal('words' in buildBindings(wiring)[0], false);
});

test('a page with nothing visible is said to draw nothing', () => {
  assert.ok(nothingDrawn([{ empty: true, rect: [0, 0, 10, 10] }, { rect: [0, 0, 0, 0] }]));
  assert.equal(nothingDrawn([{ empty: true, rect: [0, 0, 10, 10] }, { rect: [1, 1, 200, 40] }]), false);
  // The list read from the file has no sizes, and no list says nothing.
  assert.equal(nothingDrawn([{ sample: 'x' }]), false);
  assert.equal(nothingDrawn([]), false);
});

if (!process.exitCode) console.log(`bindingModel: ${passed} cases passed`);
