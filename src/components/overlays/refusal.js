// What the overlay editor and the kit screen say when a save is refused. The
// server's own sentence names a piece by the path the page uses for it, which
// no person should read, so every refusal of the looks, the kit and the wiring
// is said here by its code (the api.<CODE> English), with the piece named the
// way the editor names it and the limits the server put in its sentence.

import { apiMessage } from '@/lib/apiMessage';

// The wiring's other codes have sentences of their own in the dictionary that
// name no path, so `apiMessage` says those.
//
// The English of each code. `{what}` is the piece or kit entry, `{min}`,
// `{max}` and `{size}` come out of the server's sentence.
export const REFUSALS = {
  LOOKS_UNKNOWN_KEY: '{what} has a setting that cannot be saved. Press Undo, then save again.',
  LOOKS_BAD_SHAPE: '{what} could not be read. Press Undo, then save again.',
  LOOKS_UNKNOWN_KIT_KEY: '{what}: it uses a kit colour or font that is no longer in the kit. Choose another one, then save.',
  LOOKS_BAD_COLOUR: '{what}: choose the colour again, or write it as # and six letters or numbers.',
  PAINT_NOT_VALID: '{what}: several colours need 2 to 6 colours, each placed from 0 to 100, and a direction from 0 to 360.',
  LOOKS_BAD_FONT: '{what}: choose a built in font or one you uploaded.',
  LOOKS_BAD_PICTURE: '{what}: choose a picture from your files.',
  LOOKS_UNKNOWN_ASSET: '{what}: that file is no longer in your files. Choose another one, then save.',
  LOOKS_BAD_SIZE: '{what}: the size must be from {min} to {max}. Change the number, then save.',
  LOOKS_BAD_WEIGHT: '{what}: the weight must be from {min} to {max}. Choose another one, then save.',
  LOOKS_BAD_ALIGN: '{what}: choose Left, Centre or Right.',
  LOOKS_BAD_OFFSET: '{what}: Across and Down must be from {min} to {max}. Change the number, then save.',
  LOOKS_BAD_SCALE: '{what}: Times its size must be from {min} to {max}. Change the number, then save.',
  LOOKS_BAD_HIDDEN: '{what}: press Hide it again, then save.',
  LOOKS_BAD_FIT: '{what}: choose Show all of it or Fill the box.',
  PAINT_WITH_PICTURE: '{what}: the background can be several colours or a picture, not both. Take one off, then save.',
  PART_OUT_OF_SHAPE: '{what}: one of the changes to single words or letters cannot be drawn. Check its size and lift, or take it off, then save.',
  TOO_MANY_PARTS: '{what}: at most {max} groups of words or letters can be changed. Take one off, then save.',
  LOOKS_TOO_MANY_SWAPS: 'At most {max} colours and fonts can be swapped. Put some back to As designed, then save.',
  LOOKS_BAD_SWAP: 'A swapped colour or font could not be read. Press Undo, then save again.',
  ADDED_OUT_OF_SHAPE: '{what} cannot be saved as it is. Check its name, its size, its words and what it goes with.',
  ADDED_WRONG_KIND: '{what} cannot show that. Connect it to something else, or leave it not connected.',
  TOO_MANY_ADDED: 'At most {max} pieces can be added. Take one off, then save.',
  LOOKS_TOO_MANY_PIECES: 'At most {max} pieces can be changed. Undo the changes to some, then save.',
  LOOKS_TOO_LARGE: 'These changes come to {size} KB and at most {max} KB can be saved. Undo some of them, then save.',
  LOOKS_BAD_SELECTOR: 'One of the pieces you changed is not in this design any more. Load the latest, then make the change again.',
  KIT_BAD_VALUE: '{what} cannot be set to that. Choose another colour, font or logo.',
  KIT_BAD_SHAPE: 'The kit could not be read. Press Drop my changes, then try again.',
  KIT_TOO_MANY: 'The kit is full: at most {max} of these. Remove one, then save.',
  KIT_DUPLICATE_KEY: 'The same colour or font is in the kit twice. Press Drop my changes, then try again.',
  KIT_BAD_KEY: 'One of the added colours or fonts could not be saved. Remove it and add it again.',
  KIT_BAD_NAME: 'Give each added colour and font a name of 1 to {max} characters.',
  KIT_FIXED_ENTRY: '{what} cannot be removed from the kit. Press Drop my changes, then try again.',
  UNKNOWN_ASSET: '{what}: that file is no longer in your files. Choose another one, then save.',
  BAD_FIT: '{what}: choose how the picture fills its box again.',
  BAD_POSITION: '{what}: choose which part of the picture is kept again.',
  TEXT_NOT_VALID: 'Some of the words hold a character that cannot be saved. Type them again.',
};

// A sentence with a number the server did not send says this instead.
const PLAIN = '{what} has a setting that cannot be saved. Change it or press Undo, then save again.';

/** The limits the server sends beside its sentence, or else out of it. */
function limits(message, data) {
  const sent = Object.fromEntries(['min', 'max', 'size'].filter((k) => data?.[k] != null).map((k) => [k, data[k]]));
  if (Object.keys(sent).length) return sent;
  const range = /from (-?\d+(?:\.\d+)?) to (-?\d+(?:\.\d+)?)/.exec(message);
  const most = /[Aa]t most (\d+)(?! KB)|of 1 to (\d+)/.exec(message);
  const size = /come to (\d+) KB and at most (\d+) KB/.exec(message);
  if (size) return { size: size[1], max: size[2] };
  if (range) return { min: range[1], max: range[2] };
  return most ? { max: most[1] || most[2] } : {};
}

/** The name the editor gives what the server is talking about. */
export function whatIsRefused(tt, body, { pieces = [], pieceName, entries = [] } = {}) {
  const message = String(body?.message || '');
  const about = body?.data || {};
  const known = pieces.find((p) => (about.piece && p.selector === about.piece)
    || (about.added && p.added === about.added));
  if (known) return pieceName(known);
  const detail = String(about.detail || '');
  // The server cuts a long path to 80 characters.
  const piece = pieces.find((p) => (
    message.startsWith(`The piece ${p.selector.slice(0, 80)}: `) || detail === p.selector));
  if (piece) return pieceName(piece);
  const added = /^The added piece ([^:]+):/.exec(message)?.[1];
  if (added) {
    const found = pieces.find((p) => p.added === added);
    return found ? pieceName(found) : added;
  }
  const value = /^The kit value ([^:]+):/.exec(message)?.[1];
  const entry = entries.find((e) => e.key === (about.kit_key || value) || message.startsWith(`${e.name}:`) || message.startsWith(`${e.name} cannot`));
  if (entry) return entry.name;
  if (message.startsWith('The logo:') || message.startsWith('That logo')) return tt('kit.mainLogo', 'Main logo');
  if (message.startsWith('The second logo:')) return tt('kit.secondLogo', 'Second logo');
  return tt('refusal.oneChange', 'One of the changes');
}

/** The sentence for a request that did not do what was asked. `answer` is what
    `looksApi` returns; `names` says how the screen calls its pieces. */
export function refusalText(tt, answer, key, fallback, names) {
  const code = answer?.code;
  if (code === 'NETWORK') return tt('api.networkProblem', 'The network is not answering. Try again.');
  if (code === 'SERVER_ERROR') return tt('api.SERVER_ERROR', 'The server could not do that just now. Your work is still here. Try again.');
  if (!REFUSALS[code]) return apiMessage(tt, answer?.body, key, fallback);
  const values = {
    ...limits(String(answer.body?.message || ''), answer.body?.data),
    what: whatIsRefused(tt, answer.body, names),
  };
  const fill = (text) => text.replace(/\{(what|min|max|size)\}/g, (whole, k) => values[k] ?? whole);
  const said = fill(tt(`api.${code}`, REFUSALS[code]));
  return /\{(min|max|size)\}/.test(said) ? fill(tt('refusal.plain', PLAIN)) : said;
}
