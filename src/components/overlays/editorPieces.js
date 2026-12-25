// The pieces the Look side lists, what each is called, and what a new one is.

import { elementHint } from './bindingModel';
import { addPiece, addedIdOf, addedSelector } from './lookModel';

// Where a new piece starts on the 1920 by 1080 page; it is moved from there.
const NEW_BOX = {
  player: [760, 240, 400, 600], logo: [810, 390, 300, 300], words: [660, 480, 600, 120], shape: [760, 440, 400, 200],
};

// Every piece the Look side can change: the file's own, the parts of its
// rows, its shapes, and what was added.
export function piecesOf(elements, shapes, looks) {
  const drawn = new Map([...elements, ...shapes].map(e => [e.selector, e]));
  return [
    ...elements.filter(e => !addedIdOf(e.selector)),
    ...elements.flatMap(e => (e.row_fields || []).filter(f => f.piece).map(f => ({
      selector: f.piece, kind: f.kind, part: true, heading: f.heading, sample: f.sample, look: f.look,
      natural: f.natural, stretch: f.stretch,
    }))),
    ...(looks.added || []).map(r => {
      const e = drawn.get(addedSelector(r.id)) || {};
      return {
        selector: addedSelector(r.id), added: r.id, name: r.name, look: e.look, natural: e.natural,
        stretch: e.stretch, lost_group: e.lost_group,
        kind: { picture: 'src', words: 'text', shape: 'shape' }[r.kind], sample: r.words || '',
      };
    }),
    ...shapes.filter(e => !addedIdOf(e.selector)),
  ].filter((p, i, all) => all.findIndex(q => q.selector === p.selector) === i);
}

export function pieceNameOf(tt, p) {
  if (p.added) return p.name || tt('look.addedPiece', 'Added piece');
  if (p.kind === 'repeat') {
    return tt('design.listRows', 'List, {count} rows').replace('{count}', p.rows ?? (parseInt(p.sample, 10) || ''));
  }
  if (p.kind === 'shape') return tt('look.shapeName', 'Shape ({name})').replace('{name}', elementHint(p) || p.tag);
  const said = p.kind === 'src'
    ? `${tt('design.picture', 'Picture')} (${elementHint(p)})`
    : p.empty || !p.sample ? tt('design.emptyBox', 'Empty box ({name})').replace('{name}', elementHint(p)) : `"${p.sample}"`;
  if (!p.part) return said;
  return `${p.heading || tt('look.inEachRow', 'In each row')}: ${said}`;
}

export function newPiece(tt, looks, what) {
  const names = {
    player: tt('look.addPlayer', 'Player image'), logo: tt('look.addLogo', 'Logo'),
    words: tt('look.addWords', 'Words'), shape: tt('look.addShape', 'Shape'),
  };
  const kind = what === 'words' ? 'words' : what === 'shape' ? 'shape' : 'picture';
  return {
    kind,
    ...addPiece(looks, {
      kind, name: names[what], box: NEW_BOX[what],
      ...(what === 'words' ? { words: tt('look.newWords', 'Your words') } : {}),
      ...(what === 'shape' ? { shape: 'box' } : {}),
    }),
  };
}
