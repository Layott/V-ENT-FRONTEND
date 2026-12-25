// The pure rules of the Look side of the overlay editor and of the production
// kit screen: what a change does to the looks, what a save sends, the words and
// letters of a part, a colour of several stops, and where each value comes
// from. No React and no lists of names, fonts, colours or limits: the server
// says those. Tested with node (lookModel.test.mjs).

const HEX = /^#[0-9a-f]{6}$/i;
// The most a piece may move, which the arrows stop at. The server holds the rule.
const REACH = 4000;

const isEmptyMap = (v) => v && typeof v === 'object' && !Array.isArray(v) && !Object.keys(v).length;
const blank = (v) => v === '' || v === null || v === undefined || v === false
  || (Array.isArray(v) && !v.length) || isEmptyMap(v);

const without = (map, key) => {
  const next = { ...(map || {}) };
  delete next[key];
  return next;
};
// `value` under `key`, or the key gone when there is nothing to say.
const put = (map, key, value) => (blank(value) ? without(map, key) : { ...(map || {}), [key]: value });

export const addedSelector = (id) => `[data-vent-added="${id}"]`;
export const addedIdOf = (selector) => /^\[data-vent-added="(a\d+)"\]$/.exec(selector || '')?.[1] || '';

export function stable(value) {
  const sorted = (v) => {
    if (Array.isArray(v)) return v.map(sorted);
    if (!v || typeof v !== 'object') return v;
    return Object.fromEntries(Object.keys(v).sort().map((k) => [k, sorted(v[k])]));
  };
  return JSON.stringify(sorted(value));
}

const plain = (v) => !!v && typeof v === 'object' && !Array.isArray(v) && !v.kind;
// What tells the rows of a list apart, so two changes to two rows both hold.
const rowKey = (row) => (row && typeof row === 'object' && !Array.isArray(row)
  ? row.id ?? row.key ?? (row.at ? stable(row.at) : undefined) : undefined);
const keyed = (v) => Array.isArray(v) && v.length > 0 && v.every((row) => rowKey(row) !== undefined);

/** Unsaved work (`mine`, read as `base`) put on top of what is stored now
    (`theirs`): whatever I changed is mine, everything else is theirs. A
    gradient and a list of plain values are one value each. */
export function rebase(base, mine, theirs) {
  const same = (a, b) => a === b || (a !== undefined && b !== undefined && stable(a) === stable(b));
  if (same(mine, base)) return theirs;
  if (same(theirs, base)) return mine;
  const sides = [base, mine, theirs].filter((v) => v !== undefined);
  if (sides.every(plain)) {
    const keys = new Set([...Object.keys(mine || {}), ...Object.keys(theirs || {})]);
    const out = {};
    keys.forEach((k) => {
      const v = rebase(base?.[k], mine?.[k], theirs?.[k]);
      if (v !== undefined) out[k] = v;
    });
    return out;
  }
  if (sides.every((v) => keyed(v) || (Array.isArray(v) && !v.length))) {
    const by = (list) => new Map((list || []).map((row) => [rowKey(row), row]));
    const [b, m, t] = [by(base), by(mine), by(theirs)];
    return [...new Set([...t.keys(), ...m.keys()])]
      .map((k) => rebase(b.get(k), m.get(k), t.get(k))).filter((v) => v !== undefined);
  }
  return mine;
}

/** The looks as a save takes them: the four parts, the empty ones left out. */
export function looksForSave(looks = {}) {
  const out = {};
  const swap = {};
  Object.entries(looks.swap || {}).forEach(([k, v]) => { if (!blank(v)) swap[k] = v; });
  if (!blank(looks.pieces)) out.pieces = looks.pieces;
  if (!blank(swap)) out.swap = swap;
  if (!blank(looks.kit)) out.kit = looks.kit;
  if (!blank(looks.added)) out.added = looks.added;
  return out;
}

export const isUntouched = (looks) => !Object.keys(looksForSave(looks)).length;

export function setPiece(looks, selector, patch) {
  let piece = { ...(looks.pieces?.[selector] || {}) };
  Object.entries(patch).forEach(([key, value]) => {
    piece = put(piece, key, (key === 'dx' || key === 'dy') && value === 0 ? '' : value);
  });
  return looksForSave({ ...looks, pieces: put(looks.pieces, selector, piece) });
}

export function moveBy(looks, selector, byX, byY) {
  const piece = looks.pieces?.[selector] || {};
  const within = (n) => Math.max(-REACH, Math.min(REACH, Math.round(n)));
  return setPiece(looks, selector, {
    dx: within((piece.dx || 0) + byX), dy: within((piece.dy || 0) + byY),
  });
}

/** A colour or a font changed everywhere: on the whole page, or inside one piece. */
export function setSwap(looks, group, name, value, selector = '') {
  const from = selector ? looks.pieces?.[selector]?.swap : looks.swap;
  const swap = put(from, group, put(from?.[group], name.trim().toLowerCase(), value));
  if (selector) return setPiece(looks, selector, { swap });
  return looksForSave({ ...looks, swap });
}

/** This overlay's own value for one kit entry; empty follows the kit again. */
export const setKit = (looks, key, value) => looksForSave({ ...looks, kit: put(looks.kit, key, value) });

/* Added pieces. A new one carries a temporary id in the server's shape; the
   server numbers it, and `adoptSaved` follows the number everywhere. */
const TEMP_FROM = 900000;

export function addPiece(looks, row) {
  const taken = (looks.added || []).map((r) => Number(r.id.slice(1)));
  const id = `a${Math.max(TEMP_FROM, ...taken) + 1}`;
  const order = (looks.added || []).length;
  return { id, looks: looksForSave({ ...looks, added: [...(looks.added || []), { id, over: true, order, ...row }] }) };
}

export function setAdded(looks, id, patch) {
  const added = (looks.added || []).map((row) => {
    if (row.id !== id) return row;
    let next = { ...row };
    Object.entries(patch).forEach(([key, value]) => {
      // "Behind" is false and words may be emptied while being typed.
      if (key === 'over' || key === 'words' || key === 'order') next[key] = value;
      else next = put(next, key, value);
    });
    return next;
  });
  return looksForSave({ ...looks, added });
}

export function removeAdded(looks, wiring, id) {
  const selector = addedSelector(id);
  const added = (looks.added || []).filter((r) => r.id !== id)
    .map((r) => (r.group === selector ? without(r, 'group') : r));
  return {
    looks: looksForSave({ ...looks, added, pieces: without(looks.pieces, selector) }),
    wiring: without(wiring, selector),
  };
}

/** After a save: the ids the server gave, the wiring renamed to them, and a
    `rename` for any other copy of the looks. The server keeps the order. */
export function adoptSaved(sent, saved, wiring) {
  const ids = {};
  (sent.added || []).forEach((row, i) => {
    const got = saved.added?.[i]?.id;
    if (got && got !== row.id) ids[row.id] = got;
  });
  const selectorOf = (selector) => {
    const id = addedIdOf(selector);
    return ids[id] ? addedSelector(ids[id]) : selector;
  };
  const keys = (map) => Object.fromEntries(Object.entries(map || {}).map(([k, v]) => [selectorOf(k), v]));
  const rename = (looks) => looksForSave({
    ...looks,
    pieces: keys(looks.pieces),
    added: (looks.added || []).map((r) => ({
      ...r, id: ids[r.id] || r.id, ...(r.group ? { group: selectorOf(r.group) } : {}),
    })),
  });
  return { ids, wiring: keys(wiring), rename, selectorOf };
}

/** Back to the original look: nothing changed, nothing added, and no wiring
    left pointing at what was added. */
export function resetLook(looks, wiring) {
  let next = wiring;
  (looks.added || []).forEach((row) => { next = without(next, addedSelector(row.id)); });
  return { looks: {}, wiring: next };
}

/* Words inside a sentence. Words split on spaces; a letter is what a reader
   sees as one, and spaces are not counted (the page counts the same way). */
export const splitWords = (text) => String(text || '').split(/\s+/).filter(Boolean);

function letters(text) {
  const out = [];
  let at = 0;
  const pieces = typeof Intl === 'object' && Intl.Segmenter
    ? Array.from(new Intl.Segmenter().segment(String(text)), (s) => s.segment)
    : Array.from(String(text));
  pieces.forEach((segment) => {
    if (!/^\s+$/.test(segment)) out.push([at, at + segment.length]);
    at += segment.length;
  });
  return out;
}

export const letterCount = (text) => letters(text).length;

/** A selection in a text box (character offsets) as a part's place, or null. */
export function lettersIn(text, from, to) {
  const hit = letters(text)
    .map(([a, b], i) => (a < to && b > from && from < to ? i : -1))
    .filter((i) => i >= 0);
  return hit.length ? { by: 'letters', from: hit[0], to: hit[hit.length - 1] } : null;
}

/** Chosen word numbers as stretches that stand together. */
export function runs(numbers) {
  return [...numbers].sort((a, b) => a - b).reduce((out, n) => {
    const last = out[out.length - 1];
    if (last && n === last[1] + 1) last[1] = n;
    else out.push([n, n]);
    return out;
  }, []);
}

export const samePlace = (a, b) => stable(a) === stable(b);

export function setPart(parts = [], at, patch) {
  const found = parts.find((p) => samePlace(p.at, at));
  let next = { ...(found || { at }) };
  Object.entries(patch).forEach(([key, value]) => { next = put(next, key, value); });
  const useful = Object.keys(next).length > 1;
  if (!found) return useful ? [...parts, next] : parts;
  return parts.map((p) => (p === found ? (useful ? next : null) : p)).filter(Boolean);
}

export const removePart = (parts, at) => parts.filter((p) => !samePlace(p.at, at));

/* One colour, or several with stops. */
export const isGradient = (paint) => !!paint && typeof paint === 'object';
export const stopsOf = (paint) => (isGradient(paint) ? paint.stops : [[paint, 0]]);
export const paintFrom = (first, second) => ({
  kind: 'linear', angle: 90, stops: [[first, 0], [second, 100]],
});
export const setStop = (paint, i, { colour, at }) => ({
  ...paint,
  stops: paint.stops.map((s, n) => (n === i ? [colour ?? s[0], at ?? s[1]] : s)),
});
// The new colour takes the end; a last colour already there moves half way back.
export const addStop = (paint) => {
  const stops = paint.stops.map((s) => [...s]);
  const last = stops[stops.length - 1];
  const colour = last[0];
  if (last[1] >= 100) last[1] = Math.round(((stops[stops.length - 2]?.[1] ?? 0) + 100) / 2);
  return { ...paint, stops: [...stops, [colour, 100]] };
};
export function removeStop(paint, i) {
  const stops = paint.stops.filter((s, n) => n !== i);
  return stops.length < 2 ? stops[0][0] : { ...paint, stops };
}

/* What the preview is given: the kit with its logos as addresses, and every
   font file by the family name the served page uses for it. */
export const kitForPage = (kit, logos) => ({ ...kit, logos: logos || {} });

export const uploadedFamily = (id) => `VentAsset${id}`;

export function fontsForPage(builtin = [], assets = []) {
  return [
    ...builtin.map(({ key, family, url }) => ({ key, family, url })),
    ...assets.filter((a) => a.kind === 'font')
      .map((a) => ({ key: `asset:${a.id}`, family: uploadedFamily(a.id), url: a.url })),
  ];
}

/* Where a value comes from: the design, the kit, or this overlay. */
const entry = (kit, key) => [...(kit?.colours || []), ...(kit?.fonts || [])].find((e) => e.key === key);

function fromKit(key, looks, kit) {
  const found = entry(kit, key);
  const more = { key, name: found?.name || key };
  if (looks.kit?.[key]) return { from: 'overlay', value: looks.kit[key], ...more };
  return { from: found?.value ? 'kit' : 'design', value: found?.value || '', ...more };
}

export function sourceOfColour(written, looks, kit) {
  if (written.startsWith('kit:')) return fromKit(written.slice(4), looks, kit);
  const swapped = looks.swap?.colours?.[written.toLowerCase()];
  return swapped ? { from: 'overlay', value: swapped } : { from: 'design', value: written };
}

export function sourceOfFont(written, looks, kit) {
  if (written.startsWith('kit:')) return fromKit(written.slice(4), looks, kit);
  const swapped = looks.swap?.fonts?.[written.trim().toLowerCase()];
  return swapped ? { from: 'overlay', value: swapped } : { from: 'design', value: '' };
}

/** A colour as #RRGGBB for a swatch, or '' when only the design knows it. */
export function hexOf(value, looks, kit) {
  if (typeof value !== 'string') return '';
  if (HEX.test(value)) return value;
  if (!value.startsWith('kit:')) return '';
  const key = value.slice(4);
  return hexOf(looks?.kit?.[key] || entry(kit, key)?.value || '', looks, kit);
}

/* The kit screen. */
export function nextKey(entries, prefix, first) {
  const used = entries.map((e) => Number(new RegExp(`^${prefix}_(\\d+)$`).exec(e.key)?.[1] || 0));
  return `${prefix}_${Math.max(first - 1, ...used) + 1}`;
}

/** The colour and font entries whose value differs. */
export function changedKitKeys(before, after) {
  const values = (kit) => Object.fromEntries([...(kit.colours || []), ...(kit.fonts || [])].map((e) => [e.key, e.value]));
  const a = values(before);
  const b = values(after);
  return Object.keys(b).filter((k) => (a[k] || '') !== b[k]);
}

/** The kit as the studio's designed graphics read it: `{role: value}`. */
export function kitStyle(kit) {
  const out = {};
  [...(kit?.colours || []), ...(kit?.fonts || [])].forEach((e) => { if (e.value) out[e.key] = e.value; });
  Object.entries(kit?.logos || {}).forEach(([k, v]) => { if (v) out[k] = v; });
  return out;
}
