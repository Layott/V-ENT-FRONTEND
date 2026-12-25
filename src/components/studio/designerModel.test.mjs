// node src/components/studio/designerModel.test.mjs
import assert from 'node:assert/strict';
import {
  canvasPoint, designForSave, graphicPieces, hitPiece, originalLook, sameDesign,
} from './designerModel.js';

assert.deepEqual(designForSave({ line: 'a', looks: {} }), { line: 'a' });
assert.deepEqual(designForSave({ looks: { pieces: {} } }), {});
assert.ok(sameDesign({ a: 1, looks: {} }, { a: 1 }));
assert.ok(!sameDesign({ looks: { pieces: { '#x': { hidden: true } } } }, {}));
assert.equal(hitPiece([{ selector: '#a', x: 0, y: 0, w: 10, h: 10 }, { selector: '#b', x: 5, y: 5, w: 10, h: 10 }], 7, 7), '#b');
assert.equal(hitPiece([], 1, 1), '');
// A 1080x1350 graphic letterboxed in a 320x180 preview.
assert.deepEqual(canvasPoint({ left: 0, top: 0, width: 320, height: 180 }, { w: 1080, h: 1350 }, 88, 0), { x: 0, y: 0 });
const template = { pieces: ['line1', 'logo'], fields: [{ key: 'ink', type: 'colour' }, { key: 'line1' }, { key: 'face', type: 'font' }] };
const pieces = graphicPieces(template, { added: [{ id: 'a1', kind: 'shape', name: 'S' }] }, { line1: { text: 'HELLO', size: 90 } });
assert.deepEqual(pieces.map((p) => [p.selector, p.kind]), [['#line1', 'text'], ['#logo', 'src'], ['[data-vent-added="a1"]', 'shape']]);
assert.equal(pieces[0].sample, 'HELLO');
assert.deepEqual(originalLook(template, { ink: '#fff', face: 'x', line1: 'keep', looks: { pieces: {} } }), { line1: 'keep' });

console.log('designerModel.test.mjs: ok');
