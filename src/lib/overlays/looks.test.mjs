// node src/lib/overlays/looks.test.mjs
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';
import {
  drawAdded, fontsNamed, fromKit, gradientLine, layoutWords, letterLooks, picture, picturesNamed,
  settingsFor, stretches, stretchOf, words,
} from './looks.js';

const tight = () => '0px';
// A canvas that measures every letter as half its size, and notes what is drawn.
function pen() {
  const drawn = [];
  const ctx = {
    drawn, font: '10px x', fillStyle: '', globalAlpha: 1, letterSpacing: '0px',
    measureText(t) { return { width: Array.from(t).length * parseFloat(this.font.replace('italic ', '')) / 2 }; },
    fillText(t, x, y) { drawn.push({ t, x, y, font: this.font, fill: this.fillStyle }); },
    fillRect(x, y, w, h) { drawn.push({ rect: [x, y, w, h], fill: this.fillStyle }); },
    getTransform: () => ({ a: 1, d: 1, e: 0, f: 0 }),
    createLinearGradient: () => ({ stops: [], addColorStop(at, c) { this.stops.push([at, c]); } }),
    save() {}, restore() {}, translate() {}, scale() {}, beginPath() {}, moveTo() {}, arcTo() {},
    closePath() {}, ellipse() {}, fill() { drawn.push({ filled: this.fillStyle }); }, clip() {},
    drawImage(...a) { drawn.push({ image: a.slice(1) }); },
  };
  return ctx;
}
const scene = (looks, extra = {}) => ({
  looks, kit: {}, lookFonts: {}, images: {}, boxes: [], state: {}, said: {}, family: 'base',
  fallback: { primary: '#EE1510' }, ...extra,
});
const base = { family: 'base', face: 'pixel', size: 100, maxW: 1000, align: 'center', x: 960, cap: 70, baseline: 500, ink: '#FFFFFF' };

/* Kit names and what wins */
assert.equal(fromKit('kit:primary', null, { primary: '#111111' }), '#111111');
assert.equal(fromKit('kit:primary', { kit: { primary: '#222222' } }, { primary: '#111111' }), '#222222');
assert.equal(fromKit('kit:colour_9', null, {}), '');
const fields = [{ key: 'ink', role: 'text', default: '#000001' }, { key: 'line', default: 'Hi' }];
assert.equal(settingsFor(fields, {}, {}, {}).ink, '#000001');
assert.equal(settingsFor(fields, {}, { text: '#000002' }, {}).ink, '#000002');
assert.equal(settingsFor(fields, { looks: { kit: { text: '#000003' } } }, { text: '#000002' }, {}).ink, '#000003');
assert.equal(settingsFor(fields, { ink: '#000004' }, { text: '#000002' }, {}).ink, '#000004', 'the graphic\'s own setting wins');
assert.equal(settingsFor(fields, { ink: 'kit:colour_4' }, {}, { colour_4: '#000005' }).ink, '#000005');
assert.equal(settingsFor(fields, { ink: 'kit:colour_4' }, { text: '#000002' }, {}).ink, '#000002', 'an empty kit entry says nothing');
assert.deepEqual(fontsNamed({ pieces: { '#a': { font: 'kit:font_primary', parts: [{ at: {}, font: 'barlow' }] } } }, { font_primary: 'clash' }).sort(), ['barlow', 'clash']);
assert.deepEqual(picturesNamed({ pieces: { '#logo': { picture: 'kit:logo' } }, added: [{ id: 'a1', kind: 'picture', picture: '7' }] }, { logo: '3' }), { 'added:a1': '7', logo: '3' });

/* Parts of a sentence */
const lastWord = letterLooks('NEW MATCH SOON', [{ at: { by: 'words', from: -1, to: -1 }, size: 50 }]);
assert.deepEqual(lastWord.map((l) => (l ? 1 : 0)).join(''), '00000000001111');
assert.equal(letterLooks('ab cd', [{ at: { by: 'letters', from: 1, to: 2 }, colour: 'x' }]).filter(Boolean).length, 2);
assert.equal(letterLooks('Big  Cup', [{ at: { by: 'text', is: 'big cup' }, colour: 'x' }]).filter(Boolean).length, 8);
assert.deepEqual(stretches('AB CD', [{ at: { by: 'words', from: 1, to: 1 }, size: 9 }]).map((s) => s.text), ['AB ', 'CD']);

/* Two sizes sit on one line, and shrink together to fit */
const two = { parts: [{ at: { by: 'words', from: 1, to: 1 }, size: 200 }] };
let set = layoutWords(pen(), scene({}), 'ab cd', two, base, tight);
assert.deepEqual(set.runs.map((r) => r.px), [100, 200]);
assert.equal(set.width, 3 * 50 + 2 * 100);
assert.equal(set.runs[1].x, set.runs[0].x + set.runs[0].width);
assert.equal(set.left, 960 - set.width / 2);
set = layoutWords(pen(), scene({}), 'ab cd', two, { ...base, maxW: 175 }, tight);
assert.equal(set.width, 175, 'too wide shrinks to the room');
assert.deepEqual(set.runs.map((r) => r.px), [50, 100]);
assert.equal(layoutWords(pen(), scene({}), 'ab', { align: 'left' }, base, tight).left, 960 - 500);
assert.equal(layoutWords(pen(), scene({}), 'ab', { align: 'right' }, base, tight).left, 960 + 500 - 100);
assert.deepEqual(gradientLine(90, { x: 0, y: 0, w: 100, h: 10 }).map(Math.round), [0, 5, 100, 5]);

/* A line nobody changed is left to the design */
let ctx = pen();
let r = scene({});
assert.equal(words(ctx, r, 'line1', 'Hello', base, { tight }), null);
assert.equal(ctx.drawn.length, 0);
assert.equal(r.boxes[0].selector, '#line1');
assert.deepEqual(r.said.line1, { text: 'Hello', size: 100 });
ctx = pen();
r = scene({ pieces: { '#line1': { hidden: true } } });
assert.equal(words(ctx, r, 'line1', 'Hello', base, { tight }), 0);
assert.equal(ctx.drawn.length, 0);
ctx = pen();
r = scene({ pieces: { '#line1': { colour: 'kit:primary', font: 'barlow' } } }, { kit: { primary: '#ABCDEF' }, lookFonts: { barlow: 'B' } });
words(ctx, r, 'line1', 'Hi', base, { tight });
assert.deepEqual(ctx.drawn.map((d) => [d.t, d.fill, d.font]), [['Hi', '#ABCDEF', '100px B']]);
ctx = pen();
words(ctx, scene({ pieces: { '#line1': { font: 'gone' } } }), 'line1', 'Hi', base, { tight });
assert.equal(ctx.drawn[0].font, '100px base', 'a typeface that did not load never leaves a blank');

/* A picture is never drawn above its own size */
const img = { naturalWidth: 100, naturalHeight: 50 };
assert.ok(stretchOf(img, 400, 400, 'contain') > 1);
ctx = pen();
picture(ctx, scene({ pieces: { '#logo': { fit: 'cover' } } }), 'logo', img, { x: 0, y: 0, w: 400, h: 400 }, 1, (put) => put(0, 0, 400, 400, 'center'));
assert.deepEqual(ctx.drawn[0].image, [150, 175, 100, 50]);

/* Added pieces: order, defaults, groups */
const added = [
  { id: 'a2', kind: 'words', box: [0, 0, 200, 100], order: 1, words: 'Yo' },
  { id: 'a1', kind: 'shape', shape: 'box', box: [10, 10, 20, 20], order: 0, group: '#line1' },
  { id: 'a3', kind: 'shape', box: [0, 0, 5, 5], over: false },
];
ctx = pen();
r = scene({ added }, { state: { '#line1': { alpha: 0.5, ox: 0, oy: 4, hidden: false } } });
drawAdded(ctx, r, true, 1, tight);
assert.equal(ctx.drawn[0].filled, '#EE1510', 'a shape with no fill takes the kit primary, or the graphics\' red');
assert.equal(ctx.drawn[1].t, 'Yo');
assert.equal(r.boxes[0].y, 14, 'it moves with what it goes with');
assert.equal(r.boxes.length, 2, 'behind pieces are another layer');
ctx = pen();
r = scene({ added }, { state: { '#line1': { alpha: 1, ox: 0, oy: 0, hidden: true } } });
drawAdded(ctx, r, true, 1, tight);
assert.equal(ctx.drawn.filter((d) => d.filled).length, 0, 'hidden with its group');

/* The settings that hold a picture. The server clears a deleted file out of exactly these
   (`PICTURE_SETTINGS` in the backend's graphic_looks.py): a new one goes in both. */
const here = new URL('.', import.meta.url);
const keys = new Set();
for (const file of readdirSync(here).filter((n) => n.endsWith('.js'))) {
  for (const m of readFileSync(new URL(file, here), 'utf8').matchAll(/key: '(\w+)', type: 'picture'/g)) keys.add(m[1]);
}
assert.deepEqual([...keys].sort(), ['champion_logo', 'left_logo', 'logo', 'partner_logo', 'photo', 'right_logo']);

console.log('looks.test.mjs: ok');
