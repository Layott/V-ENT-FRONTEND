// The wiring screen's pure rules (inbox 719): what is saved, what order the
// list reads in, what is asked of the page. No React here, so it is tested with
// node (bindingModel.test.mjs). Which fields exist is never written here: the
// server and the page are asked.

// What the screen remembers per element: {kind, field, delay (ms), fit,
// position, limit, words (only for the organiser's own words),
// rows: {rowSelector: field}, rowKinds, rowLook}.
export function wiringFromSaved(bindings = []) {
  const out = {};
  bindings.forEach(b => {
    const parts = b.row_fields || [];
    out[b.selector] = {
      kind: b.kind,
      field: b.field,
      delay: b.delay_ms || 0,
      fit: b.fit || '',
      position: b.position || '',
      limit: b.limit,
      words: b.words,
      rows: Object.fromEntries(parts.map(r => [r.selector, r.field])),
      rowKinds: Object.fromEntries(parts.map(r => [r.selector, r.kind])),
      rowLook: Object.fromEntries(parts.map(r => [r.selector, { fit: r.fit || '', position: r.position || '' }])),
    };
  });
  return out;
}

function withLook(target, look) {
  if (look.fit) target.fit = look.fit;
  if (look.position) target.position = look.position;
  return target;
}

// The wiring as the server and the preview both read it. A wired element the
// list does not hold (not drawn right now) is kept, after the ones it does.
export function buildBindings(wiring, elements = []) {
  const listed = new Map(elements.map((e, i) => [e.selector, { e, i }]));
  return Object.keys(wiring)
    .filter(selector => wiring[selector]?.field)
    .sort((a, b) => (listed.get(a)?.i ?? elements.length) - (listed.get(b)?.i ?? elements.length))
    .map(selector => {
      const w = wiring[selector];
      const e = listed.get(selector)?.e;
      const b = { selector, kind: w.kind, field: w.field, delay_ms: Number(w.delay || 0) };
      if (w.kind === 'src') withLook(b, w);
      if (typeof w.words === 'string') b.words = w.words;
      if (w.kind === 'repeat') {
        b.limit = Number(w.limit || e?.rows || 1);
        b.row_fields = Object.entries(w.rows || {})
          .filter(([, field]) => field)
          .map(([rowSelector, field]) => {
            const kind = w.rowKinds?.[rowSelector] || 'text';
            const sub = { selector: rowSelector, kind, field };
            return kind === 'src' ? withLook(sub, w.rowLook?.[rowSelector] || {}) : sub;
          });
      }
      return b;
    });
}

const bySelector = (a, b) => (a.selector < b.selector ? -1 : a.selector > b.selector ? 1 : 0);

// Whether two sets of bindings say the same thing, whatever order they are in.
export function sameBindings(a, b) {
  const plain = list => JSON.stringify([...list].sort(bySelector).map(x => [
    x.selector, x.kind, x.field, Number(x.delay_ms || 0), x.fit || '', x.position || '', x.words ?? null,
    x.kind === 'repeat' ? Number(x.limit || 0) : 0,
    [...(x.row_fields || [])].sort(bySelector)
      .map(r => [r.selector, r.kind, r.field, r.fit || '', r.position || '']),
  ]));
  return plain(a) === plain(b);
}

// Top to bottom, then left to right. An element with no size yet (hidden until
// its animation runs) has no place on the page, so it goes last.
export function readingOrder(elements = []) {
  const key = ({ rect }) => (rect && (rect[2] || rect[3]) ? [0, rect[1], rect[0]] : [1, 0, 0]);
  // The page runs the uploaded file's own script, which can post anything.
  return elements.filter(e => typeof e?.selector === 'string').sort((a, b) => {
    const [x, y] = [key(a), key(b)];
    return x[0] - y[0] || x[1] - y[1] || x[2] - y[2];
  });
}

export function notOnPage(wiring, elements = []) {
  const here = new Set(elements.map(e => e.selector));
  return Object.keys(wiring).filter(s => wiring[s]?.field && !here.has(s));
}

// What tells two similar boxes apart: the id, else the first class, else the
// last step of the selector.
export function elementHint({ id, classes, selector = '' }) {
  if (id) return id;
  const first = Array.isArray(classes) ? classes[0] : String(classes || '').trim().split(/\s+/)[0];
  return first || selector.split('>').pop().trim();
}

// Seconds typed by a person to the stored milliseconds: steps of a tenth.
export function secondsToMs(value) {
  const seconds = parseFloat(value);
  if (!Number.isFinite(seconds) || seconds <= 0) return 0;
  return Math.min(10000, Math.round(seconds * 10) * 100);
}

// "Champion and MVP" -> "championAndMvp", for the translation key of a group.
export function overlayAddress(api, kind, ownerRef, overlayId) {
  return `${api}/${kind}/${ownerRef}/overlays/${overlayId}`;
}

/**
 * Where a scripted file's data is run from. Match Control and the On air picker
 * are a tournament's; an event has neither, so it is offered neither.
 */
export function scriptedLinks(kind, ownerRef) {
  if (kind !== 'tournament') return [];
  return [
    { id: 'matchControl', href: `/tournaments/${ownerRef}/manage?tab=match-control` },
    { id: 'onAir', href: `/tournaments/${ownerRef}/manage?tab=production` },
  ];
}

export function groupSlug(name) {
  return String(name || '').toLowerCase().split(/[^a-z0-9]+/).filter(Boolean)
    .map((word, i) => (i ? word[0].toUpperCase() + word.slice(1) : word))
    .join('');
}

export function matchesSearch(texts, query) {
  const hay = texts.filter(Boolean).join(' ').toLowerCase();
  return String(query || '').toLowerCase().split(/\s+/).filter(Boolean).every(word => hay.includes(word));
}

// What Enter in the chooser picks, or null for nothing. A search that found
// no field must not fall through to "Not connected" and undo a connection.
export function enterKey(flat, current, query) {
  if (String(query).trim() && flat.length < 2) return null;
  return flat[current].key;
}

// Every name whose live value the screen shows: each field, and the first row
// of each list that is wired. The rows go first: the page reads only the first
// 500 names, and the catalogue alone can come close to that.
export function keysToAsk(fields, wiring, rowFields) {
  const keys = new Set();
  Object.values(wiring).forEach(w => {
    if (w?.kind !== 'repeat' || !w.field) return;
    (rowFields[w.field] || []).forEach(k => keys.add(`${w.field}.0.${k}`));
  });
  fields.forEach(f => keys.add(f.key));
  return [...keys];
}

// Which stored element kind a field of the catalogue can fill.
export const FIELD_KIND = { text: 'text', src: 'picture', repeat: 'list' };

// The server's suggestions that can still be offered: the element is on the
// page and unconnected, and the field exists and fits it.
// A design whose own script reads the feed puts every word in place itself. A
// guess laid over it ("Round" on eleven pieces of a bracket) only breaks it.
export const drawsItself = (page) => [...(page?.querySelectorAll('script:not([src])') || [])]
  .some(s => /\bVENT\b|window\.build\b|function build\s*\(/.test(s.textContent));

// The field the file itself fills this piece from (`data-vent` in its markup),
// or '' when it marks nothing there. A piece with one is already connected: a
// guess over it turned a card's start time into the match clock (25 Dec 2026).
export function markedField(page, selector) {
  try {
    const at = page?.querySelector(selector)?.closest('[data-vent], [data-vent-src]');
    return (at?.getAttribute('data-vent') || at?.getAttribute('data-vent-src') || '').trim();
  } catch {
    return '';
  }
}

export function openSuggestions(suggestions, elements, fields, wiring, isMarked = () => false) {
  const listed = new Map(elements.map(e => [e.selector, e]));
  const named = new Map(fields.map(f => [f.key, f]));
  const seen = new Set();
  return (suggestions || []).reduce((out, s) => {
    const element = listed.get(s.selector);
    const field = named.get(s.field);
    if (!element || !field || seen.has(s.selector) || wiring[s.selector]?.field
        || isMarked(s.selector)) return out;
    if (field.kind !== FIELD_KIND[element.kind]) return out;
    seen.add(s.selector);
    out.push({ selector: s.selector, field: s.field, kind: element.kind, label: field.label });
    return out;
  }, []);
}

// A wired list: the parts of its row the server matched to a column and nothing
// is connected to yet. A field another part already shows is not offered.
export function openParts(element, wired, matched) {
  const rows = wired?.rows || {};
  const taken = new Set(Object.values(rows).filter(Boolean));
  const out = {};
  (element.row_fields || []).forEach(part => {
    const key = matched?.[part.selector];
    if (!key || rows[part.selector] || taken.has(key)) return;
    taken.add(key);
    out[part.selector] = key;
  });
  return out;
}

// One press: connect every open part. `added` is what Undo takes back.
export function connectParts(element, wired, matched) {
  const added = openParts(element, wired, matched);
  const kinds = Object.fromEntries((element.row_fields || [])
    .filter(part => added[part.selector])
    .map(part => [part.selector, part.kind]));
  return {
    added,
    patch: { rows: { ...(wired?.rows || {}), ...added }, rowKinds: { ...(wired?.rowKinds || {}), ...kinds } },
  };
}

// How many of the parts the press connected still say what it put there.
export function stillConnected(wired, added) {
  return Object.entries(added || {}).filter(([sel, key]) => wired?.rows?.[sel] === key).length;
}

// Takes back only what still says what the press put there.
export function undoParts(wired, added) {
  return {
    rows: Object.fromEntries(Object.entries(wired?.rows || {}).filter(([sel, key]) => added[sel] !== key)),
  };
}

// True when the page drew its pieces and none of them shows anything yet.
export function nothingDrawn(elements = []) {
  return elements.length > 0 && elements.every(e => e.empty || (e.rect && !(e.rect[2] && e.rect[3])));
}
