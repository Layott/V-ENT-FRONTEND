// node src/components/overlays/lookModel.test.mjs
import assert from 'node:assert/strict';
import {
  setPiece, setSwap, setKit, addPiece, setAdded, removeAdded, looksForSave, adoptSaved, stable,
  splitWords, letterCount, lettersIn, runs, setPart, removePart, stopsOf, paintFrom, setStop, addStop,
  removeStop, kitForPage, fontsForPage, sourceOfColour, sourceOfFont, resetLook, isUntouched,
  nextKey, changedKitKeys, kitStyle, hexOf, moveBy,
} from './lookModel.js';

/* What is sent in a save */
let looks = setPiece({}, '.name', { colour: '#aabbcc', size: 40 });
assert.deepEqual(looks, { pieces: { '.name': { colour: '#aabbcc', size: 40 } } });
looks = setPiece(looks, '.name', { size: '' });
assert.deepEqual(looks.pieces['.name'], { colour: '#aabbcc' });
looks = setPiece(looks, '.name', { colour: null });
assert.deepEqual(looks, {}, 'a piece with nothing changed is not sent');
assert.deepEqual(setPiece({}, '.a', { hidden: false, parts: [], swap: {} }), {});
assert.deepEqual(setPiece({}, '.a', { dx: 0, dy: 0 }), {}, 'not moved is not a change');
assert.deepEqual(setPiece({}, '.a', { dx: 4 }), { pieces: { '.a': { dx: 4 } } });
assert.equal(isUntouched({}), true);
assert.equal(isUntouched({ pieces: { '.a': { dx: 1 } } }), false);

assert.deepEqual(looksForSave({ pieces: {}, swap: { colours: {} }, kit: {}, added: [], stray: 1 }), {});

/* Swaps: the page's and one piece's own */
let s = setSwap({}, 'colours', '#FF0000', '#00ff00');
assert.deepEqual(s, { swap: { colours: { '#ff0000': '#00ff00' } } });
assert.deepEqual(setSwap(s, 'colours', '#ff0000', ''), {});
s = setSwap({}, 'fonts', 'Vent Clash', 'barlow', '.h');
assert.deepEqual(s, { pieces: { '.h': { swap: { fonts: { 'vent clash': 'barlow' } } } } });
assert.deepEqual(setSwap(s, 'fonts', 'vent clash', null, '.h'), {});

assert.deepEqual(setKit({}, 'primary', '#111111'), { kit: { primary: '#111111' } });
assert.deepEqual(setKit({ kit: { primary: '#111111' } }, 'primary', ''), {});

/* Added pieces: a temporary id the server replaces */
const one = addPiece({}, { kind: 'picture', name: 'Player image', box: [10, 20, 300, 400] });
assert.match(one.id, /^a9\d{5}$/);
assert.equal(one.looks.added[0].over, true);
const two = addPiece(one.looks, { kind: 'words', name: 'Words', box: [0, 0, 400, 80], words: 'Hi' });
assert.notEqual(two.id, one.id);
let grouped = setAdded(two.looks, two.id, { group: `[data-vent-added="${one.id}"]` });
grouped = setPiece(grouped, `[data-vent-added="${one.id}"]`, { colour: '#ffffff' });
const wiring = { [`[data-vent-added="${one.id}"]`]: { kind: 'src', field: 'player.img' }, '.x': { kind: 'text', field: 'a' } };
const gone = removeAdded(grouped, wiring, one.id);
assert.equal(gone.looks.added.length, 1);
assert.equal(gone.looks.added[0].group, undefined, 'nothing follows a removed piece');
assert.equal(gone.looks.pieces, undefined);
assert.deepEqual(Object.keys(gone.wiring), ['.x'], 'its wiring goes with it');

// The server numbers new pieces; the wiring and every reference follow.
const sent = looksForSave(grouped);
const saved = {
  added: [{ ...sent.added[0], id: 'a1' }, { ...sent.added[1], id: 'a2', group: '[data-vent-added="a1"]' }],
  pieces: { '[data-vent-added="a1"]': { colour: '#FFFFFF' } },
};
const adopted = adoptSaved(sent, saved, wiring);
assert.deepEqual(adopted.ids, { [one.id]: 'a1', [two.id]: 'a2' });
assert.deepEqual(Object.keys(adopted.wiring).sort(), ['.x', '[data-vent-added="a1"]']);
assert.equal(adopted.rename(grouped).added[1].group, '[data-vent-added="a1"]');
assert.ok(adopted.rename(grouped).pieces['[data-vent-added="a1"]']);

assert.equal(stable({ b: 1, a: [{ d: 2, c: 1 }] }), stable({ a: [{ c: 1, d: 2 }], b: 1 }));

/* Words inside a sentence */
assert.deepEqual(splitWords('  KANO   UNITED '), ['KANO', 'UNITED']);
assert.equal(letterCount('A B'), 2, 'spaces are not letters');
assert.equal(letterCount('e\u0301ko\u0323\u0301'), 3, 'a tone mark stays with its letter');
assert.deepEqual(lettersIn('KANO UNITED', 5, 11), { by: 'letters', from: 4, to: 9 });
assert.deepEqual(lettersIn('KANO UNITED', 0, 6), { by: 'letters', from: 0, to: 4 });
assert.equal(lettersIn('KANO UNITED', 4, 5), null, 'only a space is nothing');
assert.equal(lettersIn('abc', 2, 2), null);
assert.deepEqual(runs([3, 0, 1]), [[0, 1], [3, 3]]);

let parts = setPart([], { by: 'words', from: -1, to: -1 }, { colour: '#FFD700' });
assert.equal(parts.length, 1);
parts = setPart(parts, { by: 'words', from: -1, to: -1 }, { italic: true });
assert.deepEqual(parts, [{ at: { by: 'words', from: -1, to: -1 }, colour: '#FFD700', italic: true }]);
parts = setPart(parts, { by: 'words', from: -1, to: -1 }, { italic: false, colour: '' });
assert.deepEqual(parts, [], 'a part that changes nothing is dropped');
parts = setPart(setPart([], { by: 'text', is: 'UNITED' }, { size: 90 }), { by: 'words', from: 0, to: 0 }, { size: 50 });
assert.equal(removePart(parts, { by: 'text', is: 'UNITED' }).length, 1);

/* Several colours with stops */
assert.deepEqual(stopsOf('#FF0000'), [['#FF0000', 0]]);
const grad = paintFrom('#FF0000', '#0000FF');
assert.deepEqual(grad, { kind: 'linear', angle: 90, stops: [['#FF0000', 0], ['#0000FF', 100]] });
assert.deepEqual(setStop(grad, 1, { at: 60 }).stops[1], ['#0000FF', 60]);
assert.deepEqual(setStop(grad, 0, { colour: 'kit:primary' }).stops[0], ['kit:primary', 0]);
assert.equal(addStop(grad).stops.length, 3);
assert.deepEqual(addStop(grad).stops.map((x) => x[1]), [0, 50, 100], 'the colour before makes room');
assert.deepEqual(addStop(setStop(grad, 1, { at: 60 })).stops.map((x) => x[1]), [0, 60, 100]);
let six = grad;
for (let i = 0; i < 9; i += 1) six = addStop(six);
assert.equal(six.stops.length, 11, 'the limit is the server\'s, not repeated here');
assert.equal(removeStop(grad, 0), '#0000FF', 'one colour left is a plain colour');

/* What the page is given */
assert.deepEqual(kitForPage({ colours: [], fonts: [], logos: { logo: '7' } }, { logo: 'http://x/a.png' }).logos,
  { logo: 'http://x/a.png' });
assert.deepEqual(
  fontsForPage([{ key: 'clash', family: 'VentFaceClash', url: 'u1', label: 'Clash' }],
    [{ id: 3, kind: 'font', url: 'u3' }, { id: 4, kind: 'image', url: 'u4' }]),
  [{ key: 'clash', family: 'VentFaceClash', url: 'u1' }, { key: 'asset:3', family: 'VentAsset3', url: 'u3' }],
);

/* Where a colour or a font comes from */
const kit = {
  colours: [{ key: 'primary', name: 'Main colour', value: '#ED1C24' }, { key: 'text', name: 'Text colour', value: '' }],
  fonts: [{ key: 'font_primary', name: 'Headlines', value: 'barlow' }], logos: {},
};
assert.deepEqual(sourceOfColour('#FF0000', {}, kit), { from: 'design', value: '#FF0000' });
assert.deepEqual(sourceOfColour('#FF0000', { swap: { colours: { '#ff0000': '#000000' } } }, kit), { from: 'overlay', value: '#000000' });
assert.deepEqual(sourceOfColour('kit:primary', {}, kit), { from: 'kit', value: '#ED1C24', key: 'primary', name: 'Main colour' });
assert.deepEqual(sourceOfColour('kit:text', {}, kit), { from: 'design', value: '', key: 'text', name: 'Text colour' });
assert.deepEqual(sourceOfColour('kit:primary', { kit: { primary: '#222222' } }, kit), { from: 'overlay', value: '#222222', key: 'primary', name: 'Main colour' });
assert.deepEqual(sourceOfFont('kit:font_primary', {}, kit), { from: 'kit', value: 'barlow', key: 'font_primary', name: 'Headlines' });
assert.deepEqual(sourceOfFont('Vent Clash', { swap: { fonts: { 'vent clash': 'pixel' } } }, kit), { from: 'overlay', value: 'pixel' });
assert.deepEqual(sourceOfFont('Vent Clash', {}, kit), { from: 'design', value: '' });
assert.equal(hexOf('kit:primary', {}, kit), '#ED1C24');
assert.equal(hexOf('#123456', {}, kit), '#123456');

/* Back to the original look */
const reset = resetLook(grouped, wiring);
assert.deepEqual(reset.looks, {});
assert.deepEqual(Object.keys(reset.wiring), ['.x']);

/* Moving by arrows */
assert.deepEqual(moveBy({ pieces: { '.a': { dx: 5 } } }, '.a', -5, 10).pieces['.a'], { dy: 10 });
assert.equal(moveBy({}, '.a', 9999, 0).pieces['.a'].dx, 4000);

/* The kit */
assert.equal(nextKey([{ key: 'primary' }, { key: 'colour_4' }], 'colour', 4), 'colour_5');
assert.equal(nextKey([{ key: 'font_primary' }], 'font', 3), 'font_3');
const after = { ...kit, colours: [{ key: 'primary', name: 'Main colour', value: '#000000' }, kit.colours[1]] };
assert.deepEqual(changedKitKeys(kit, after), ['primary']);
assert.deepEqual(changedKitKeys(kit, kit), []);
assert.deepEqual(kitStyle({ ...kit, logos: { logo: 'none', logo_secondary: '' } }),
  { primary: '#ED1C24', font_primary: 'barlow', logo: 'none' });

console.log('look model: every claim holds');
