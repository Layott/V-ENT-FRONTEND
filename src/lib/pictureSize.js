// How big a picture may be drawn, in one place: never much past its own pixels
// (inbox 396 and the art rule), because no filter adds detail a file never had.

// Drawn more than this many times its own size, a picture looks soft.
export const SOFT_AT = 1.2;

/** A width the operator asked for, held to the picture's own. 0 is "its own". */
export const cappedWidth = (asked, natural) => (asked && natural ? Math.min(asked, natural) : asked);

/** For a piece the page reports as `{natural: [w, h], stretch}`: the pixels it
 *  has and the pixels its place needs, or null when it is drawn sharp. */
export function shortOfPixels(piece) {
  const [w, h] = piece?.natural || [];
  if (!w || !h || !(piece.stretch > SOFT_AT)) return null;
  return { has: [w, h], needs: [Math.round(w * piece.stretch), Math.round(h * piece.stretch)] };
}

/** The warning in plain words, or '' when there is nothing to warn about. */
export function softPictureText(tt, piece) {
  const short = shortOfPixels(piece);
  if (!short) return '';
  return tt('look.tooFewPixels', 'This picture is {has} pixels and its place needs {needs}, so it will look soft. Make the box smaller or use a bigger picture.')
    .replace('{has}', short.has.join(' by '))
    .replace('{needs}', short.needs.join(' by '));
}
