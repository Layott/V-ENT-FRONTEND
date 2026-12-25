import assert from 'node:assert/strict';
import { register } from 'node:module';

register(`data:text/javascript,${encodeURIComponent(`
export async function resolve(spec, ctx, next) {
  if (spec === '@/lib/apiMessage') return next(new URL('../../lib/apiMessage.js', ctx.parentURL).href, ctx);
  return next(spec, ctx);
}`)}`);
const { refusalText, REFUSALS } = await import('./refusal.js');

const tt = (key, english) => english;
const long = 'html > body > div > div > div:nth-of-type(2)';
const names = { pieces: [{ selector: long }, { selector: '[data-vent-added="a4"]', added: 'a4' }], pieceName: (p) => (p.added ? 'Side plate' : '"Lagos"') };
const said = (code, message, data) => refusalText(tt, { code, body: { code, status: 'error', message, data } }, 'x', 'y', names);

assert.equal(said('LOOKS_BAD_SIZE', `The piece ${long}: the size must be a number from 8 to 600.`),
  '"Lagos": the size must be from 8 to 600. Change the number, then save.');
assert.match(said('PAINT_NOT_VALID', 'The piece [data-vent-added="a4"]: a gradient has an angle'), /^Side plate: several colours/);
assert.match(said('ADDED_WRONG_KIND', 'That wiring does not fit this file: ADDED_WRONG_KIND x', { detail: long }), /^"Lagos" cannot show that/);
assert.match(said('TOO_MANY_PARTS', `The piece ${long}: at most 24 parts.`), /at most 24 groups/);
assert.match(said('LOOKS_TOO_LARGE', 'These changes come to 40 KB and at most 32 KB can be saved.'), /come to 40 KB and at most 32 KB/);
assert.equal(refusalText(tt, { code: 'SERVER_ERROR', body: {} }, 'x', 'y'), 'The server could not do that just now. Your work is still here. Try again.');
// Whatever the server wrote, no path to a piece and no unfilled hole comes out.
for (const code of Object.keys(REFUSALS)) {
  const text = said(code, `The piece html > body > p:nth-of-type(9): something.`, { detail: 'html > body > i' });
  assert.doesNotMatch(text, />|\[data-|nth-of-type|\{[a-z]+\}/, code);
}
console.log('refusal: ok');
