// The rules of the editor of V-ENT's own graphics (inbox 725 to 728), tested
// with node (designerModel.test.mjs). A graphic's `design` holds its settings
// and, under `looks`, the same looks object an uploaded overlay keeps.

import { looksForSave, stable } from '../overlays/lookModel.js';

/** The design as a save sends it and as two copies are compared: no empty
 *  looks. */
export function designForSave(design = {}) {
  const { looks, ...rest } = design;
  const kept = looksForSave(looks || {});
  return Object.keys(kept).length ? { ...rest, looks: kept } : rest;
}

export const sameDesign = (a, b) => stable(designForSave(a)) === stable(designForSave(b));

/** Which piece is under a point of the canvas: the last drawn is on top. */
export function hitPiece(boxes, x, y) {
  for (let i = boxes.length - 1; i >= 0; i -= 1) {
    const b = boxes[i];
    if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) return b.selector;
  }
  return '';
}

/** A press on a letterboxed canvas, as a point of the canvas. */
export function canvasPoint(rect, size, clientX, clientY) {
  const k = Math.min(rect.width / size.w, rect.height / size.h) || 1;
  return {
    x: (clientX - rect.left - (rect.width - size.w * k) / 2) / k,
    y: (clientY - rect.top - (rect.height - size.h * k) / 2) / k,
  };
}

const PICTURE = /(^|_)(logo|photo)$/;

/** The pieces of one graphic as the editor lists them: what it draws, then what
 *  was added. `said` is what each line said and how big, as last drawn. */
export function graphicPieces(template, looks, said = {}, params = {}) {
  const own = (template.pieces || []).map((id) => {
    const kind = PICTURE.test(id) ? 'src' : 'text';
    return {
      selector: `#${id}`, id, kind,
      sample: kind === 'src' ? '' : said[id]?.text ?? String(params[id] ?? ''),
      look: said[id]?.size ? { size: said[id].size } : {},
    };
  });
  const added = (looks?.added || []).map((row) => ({
    selector: `[data-vent-added="${row.id}"]`, added: row.id, name: row.name,
    kind: { picture: 'src', words: 'text', shape: 'shape' }[row.kind], sample: row.words || '', look: {},
  }));
  return [...own, ...added];
}

/** Which of the graphic's settings are the words of a piece. */
export const wordsField = (template, id) => template.fields.find((f) => f.key === id && (!f.type || f.type === 'text'));

/** Back to the original look: the looks, the added pieces, and every colour and
 *  font setting. The words, pictures and timing stay. */
export function originalLook(template, design) {
  const dress = new Set(template.fields.filter((f) => f.type === 'colour' || f.type === 'font').map((f) => f.key));
  return Object.fromEntries(Object.entries(design).filter(([k]) => k !== 'looks' && !dress.has(k)));
}
