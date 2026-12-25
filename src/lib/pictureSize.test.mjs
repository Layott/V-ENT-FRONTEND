// node src/lib/pictureSize.test.mjs
import assert from 'node:assert/strict';
import { cappedWidth, shortOfPixels, softPictureText } from './pictureSize.js';

assert.equal(cappedWidth(400, 128), 128);
assert.equal(cappedWidth(100, 128), 100);
assert.equal(cappedWidth(400, 0), 400, 'not measured yet');
assert.equal(cappedWidth(0, 128), 0);

const logo = { natural: [100, 50], stretch: 4 };
assert.deepEqual(shortOfPixels(logo), { has: [100, 50], needs: [400, 200] });
assert.equal(shortOfPixels({ natural: [100, 100], stretch: 1.2 }), null, '1.2 is still allowed');
assert.equal(shortOfPixels({ natural: [100, 100], stretch: 0.5 }), null);
assert.equal(shortOfPixels({ stretch: 4 }), null, 'a picture not measured says nothing');
assert.equal(shortOfPixels(undefined), null);

const tt = (key, english) => english;
assert.equal(softPictureText(tt, logo),
  'This picture is 100 by 50 pixels and its place needs 400 by 200, so it will look soft. Make the box smaller or use a bigger picture.');
assert.equal(softPictureText(tt, {}), '');

console.log('pictureSize: all held');
