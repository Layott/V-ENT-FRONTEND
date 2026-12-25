/**
 * What an organiser changed on one of V-ENT's own graphics (inbox 725 to 728):
 * the same looks object an uploaded overlay keeps, drawn on a canvas.
 *
 *   design.looks = { pieces: { '#line2': {colour, fill, font, size, align, dx,
 *                    dy, scale, hidden, picture, fit, parts} },
 *                    added: [{id, kind, box, over, order, words | picture |
 *                    shape, group}], kit: {key: value} }
 *
 * A piece is named `#<id>`, the id the design draws it under. The server judges
 * the shape (vent_tournament/overlay_looks.py). Nothing here changes a pixel of
 * a graphic nobody has touched: every helper hands back to the design's own
 * drawing when the piece has no look. The words themselves never change.
 *
 * No imports, so node can test the pure rules (looks.test.mjs).
 */

export const pieceSelector = (id) => `#${id}`;
export const addedSelector = (id) => `[data-vent-added="${id}"]`;
const BLACK = '#000000';
const RADIUS = 16;

// ------------------------------------------------------------------ values

/** A value that may name a kit entry: this overlay's own value for it, else
 *  the kit's. '' when neither says. */
export function fromKit(value, looks, kit) {
  if (typeof value !== 'string' || !value.startsWith('kit:')) return value;
  const key = value.slice(4);
  return looks?.kit?.[key] || kit?.[key] || '';
}

/**
 * The settings a design is drawn with, from its fields, what this graphic set
 * itself, its own kit values, and the show's kit. Each wins over the next:
 * the graphic's setting, its own value for the kit entry, the kit, the
 * design's default. A setting naming a kit entry that is empty is not a
 * setting.
 */
export function settingsFor(fields, design, style, kit) {
  const looks = design?.looks || null;
  const values = { ...(style || {}), ...(kit || {}) };
  const out = {};
  for (const f of fields) {
    const given = f.role ? (looks?.kit?.[f.role] || style?.[f.role]) : undefined;
    out[f.key] = given !== undefined && given !== '' ? given : f.default;
  }
  for (const [key, value] of Object.entries(design || {})) {
    if (key === 'looks' || value === undefined || value === null) continue;
    const named = typeof value === 'string' && /^kit:[a-z0-9_]+$/.test(value) && value !== 'kit:logo' && value !== 'kit:logo_secondary';
    const said = named ? fromKit(value, looks, values) : value;
    if (!named || said) out[key] = said;
  }
  if (looks && Object.keys(looks).length) out.looks = looks;
  out.kitValues = values;
  return out;
}

/** Every typeface the looks name, to be loaded before the first frame. */
export function fontsNamed(looks, kit) {
  const out = new Set();
  const note = (value) => { const key = fromKit(value, looks, kit); if (key) out.add(key); };
  Object.values(looks?.pieces || {}).forEach((piece) => {
    note(piece.font);
    (piece.parts || []).forEach((part) => note(part.font));
  });
  if ((looks?.added || []).some((row) => row.kind === 'words')) note('kit:font_primary');
  return [...out];
}

/** Every picture the looks name: {key: value}, the key being the piece id, or
 *  `added:<id>` for an added picture. */
export function picturesNamed(looks, kit) {
  const out = {};
  const value = (v) => (v === 'kit:logo' ? kit?.logo || 'default'
    : v === 'kit:logo_secondary' ? kit?.logo_secondary || 'none' : v);
  (looks?.added || []).forEach((row) => {
    if (row.kind !== 'picture') return;
    const own = looks.pieces?.[addedSelector(row.id)]?.picture;
    const picture = own || row.picture;
    if (picture) out[`added:${row.id}`] = value(picture);
  });
  Object.entries(looks?.pieces || {}).forEach(([selector, piece]) => {
    if (selector.startsWith('#') && piece.picture) out[selector.slice(1)] = value(piece.picture);
  });
  return out;
}

// ------------------------------------------------------------------- words

/** What a reader sees as one letter. */
export function graphemes(text) {
  const said = String(text ?? '');
  return typeof Intl === 'object' && Intl.Segmenter
    ? Array.from(new Intl.Segmenter().segment(said), (s) => s.segment)
    : Array.from(said);
}

const squash = (s) => String(s).normalize('NFC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();

/**
 * For each letter of `text`, the look the parts give it (later parts win).
 * Words split on spaces; letters do not count the spaces. A negative place
 * counts from the end, so "the last word" holds for whatever is there now.
 */
export function letterLooks(text, parts = []) {
  const letters = graphemes(text);
  const word = [];
  const nth = [];
  let words = 0;
  let count = 0;
  let inWord = false;
  letters.forEach((g, i) => {
    if (/^\s+$/.test(g)) { inWord = false; return; }
    if (!inWord) { words += 1; inWord = true; }
    word[i] = words - 1;
    nth[i] = count;
    count += 1;
  });
  const out = letters.map(() => null);
  const give = (i, part) => {
    const { at, ...look } = part;
    out[i] = { ...(out[i] || {}), ...look };
  };
  for (const part of parts) {
    const { at } = part;
    if (at.by === 'text') {
      const wanted = squash(at.is);
      if (!wanted) continue;
      // The text as one lower case string with runs of spaces as one, and which
      // letter each of its characters came from.
      let said = '';
      const from = [];
      letters.forEach((g, i) => {
        const piece = /^\s+$/.test(g) ? ' ' : g.normalize('NFC').toLocaleLowerCase();
        if (piece === ' ' && said.endsWith(' ')) return;
        for (let k = 0; k < piece.length; k += 1) from.push(i);
        said += piece;
      });
      for (let found = said.indexOf(wanted); found >= 0; found = said.indexOf(wanted, found + wanted.length)) {
        for (let i = from[found]; i <= from[found + wanted.length - 1]; i += 1) give(i, part);
      }
      continue;
    }
    const total = at.by === 'words' ? words : count;
    const which = at.by === 'words' ? word : nth;
    const first = at.from < 0 ? total + at.from : at.from;
    const last = at.to < 0 ? total + at.to : at.to;
    letters.forEach((g, i) => {
      const n = which[i];
      if (n !== undefined && n >= first && n <= last) { give(i, part); return; }
      // The space between two chosen words is chosen with them.
      if (n === undefined && at.by === 'words') {
        const before = word[i - 1];
        if (before !== undefined && before >= first && before < last) give(i, part);
      }
    });
  }
  return out;
}

/** Letters that look alike, side by side, as one stretch. */
export function stretches(text, parts) {
  const letters = graphemes(text);
  const looks = letterLooks(text, parts);
  const out = [];
  let at = 0;
  letters.forEach((g, i) => {
    const key = JSON.stringify(looks[i]);
    const last = out[out.length - 1];
    if (last && last.key === key) last.text += g;
    else out.push({ key, look: looks[i] || {}, text: g, at });
    at += g.length;
  });
  return out;
}

// ------------------------------------------------------------------ colour

/** The two ends of a gradient at a CSS angle across a box. */
export function gradientLine(angle, { x, y, w, h }) {
  const a = (Number(angle) || 0) * Math.PI / 180;
  const sin = Math.sin(a);
  const cos = Math.cos(a);
  const half = (Math.abs(w * sin) + Math.abs(h * cos)) / 2;
  const cx = x + w / 2;
  const cy = y + h / 2;
  return [cx - sin * half, cy + cos * half, cx + sin * half, cy - cos * half];
}

/** A paint as the canvas takes it, over `box`; `fallback` when it says nothing. */
export function paintOf(ctx, paint, box, r, fallback) {
  if (!paint) return fallback;
  if (typeof paint === 'string') return fromKit(paint, r.looks, r.kit) || fallback;
  const stops = paint.stops || [];
  const g = ctx.createLinearGradient(...gradientLine(paint.angle, box));
  let low = 0;
  stops.forEach(([colour, at]) => {
    low = Math.max(low, Math.min(100, Number(at) || 0));
    g.addColorStop(low / 100, fromKit(colour, r.looks, r.kit) || (typeof fallback === 'string' ? fallback : BLACK));
  });
  return g;
}

// ------------------------------------------------------------------ pieces

export const lookOf = (r, id) => r?.looks?.pieces?.[pieceSelector(id)] || null;

/** The box in canvas pixels, whatever the design has moved the pen by. */
function onCanvas(ctx, box) {
  const m = ctx.getTransform ? ctx.getTransform() : { a: 1, d: 1, e: 0, f: 0 };
  return { x: m.a * box.x + m.e, y: m.d * box.y + m.f, w: Math.abs(m.a) * box.w, h: Math.abs(m.d) * box.h };
}

/**
 * Note where a piece is, for a press in the editor and for the added pieces
 * that follow it: how far in it is and how far its entrance still holds it off.
 */
function note(ctx, r, selector, box, look, alpha, rise) {
  if (!r?.boxes) return;
  const m = ctx.getTransform ? ctx.getTransform() : { e: 0, f: 0 };
  r.state[selector] = { alpha, ox: m.e, oy: m.f + rise, hidden: !!look?.hidden };
  if (look?.hidden || alpha <= 0) return;
  const k = look?.scale || 1;
  const at = onCanvas(ctx, box);
  r.boxes.push({
    selector,
    x: at.x + (look?.dx || 0) - (at.w * (k - 1)) / 2,
    y: at.y + (look?.dy || 0) - (at.h * (k - 1)) / 2,
    w: at.w * k, h: at.h * k,
  });
}

/** Move and size what `draw` draws about the middle of `box`; nothing drawn
 *  when the piece is hidden. */
function placed(ctx, look, box, draw) {
  if (look?.hidden) return;
  if (!look || !(look.dx || look.dy || (look.scale && look.scale !== 1))) { draw(); return; }
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  ctx.save();
  ctx.translate(cx + (look.dx || 0), cy + (look.dy || 0));
  ctx.scale(look.scale || 1, look.scale || 1);
  ctx.translate(-cx, -cy);
  draw();
  ctx.restore();
}

/** A piece drawn by the design's own code (a tag, a panel and its words),
 *  moved, sized or hidden as one. */
export function piece(ctx, r, id, box, alpha, draw, rise = 0) {
  const look = lookOf(r, id);
  note(ctx, r, pieceSelector(id), box, look, alpha, rise);
  placed(ctx, look, box, draw);
}

/** Whether a piece's words need drawing letter run by letter run. */
export const styled = (look) => !!look && ['colour', 'fill', 'font', 'size', 'align', 'parts'].some((k) => look[k] !== undefined);

/**
 * Where one line of words goes under a look: every run measured in its own
 * typeface and size, on one baseline, all shrunk together when the line is
 * wider than it may be.
 *
 * `base` is {family, face, size, maxW, align, x, baseline, cap, ink}; `x` is the
 * point the design aligned the line about.
 */
export function layoutWords(ctx, r, text, look, base, tight) {
  const size = look.size || base.size;
  const runs = stretches(text, look.parts || []).map((run) => {
    const key = fromKit(run.look.font || look.font, r.looks, r.kit);
    const family = (key && r.lookFonts?.[key]) || base.family;
    const face = key && r.lookFonts?.[key] ? key : base.face;
    return { ...run, family, face, size: run.look.size || size, italic: !!run.look.italic };
  });
  const measure = (run, k) => {
    ctx.letterSpacing = tight(run.face);
    ctx.font = `${run.italic ? 'italic ' : ''}${run.size * k}px ${run.family}`;
    return ctx.measureText(run.text).width;
  };
  let width = runs.reduce((all, run) => all + measure(run, 1), 0);
  let k = 1;
  if (base.maxW && width > base.maxW) {
    k = base.maxW / width;
    width = runs.reduce((all, run) => all + measure(run, k), 0);
  }
  // The box the line may fill, from how the design aligned it.
  const room = base.maxW || width;
  const boxLeft = base.align === 'center' ? base.x - room / 2 : base.align === 'right' ? base.x - room : base.x;
  const align = look.align || base.align;
  const left = !look.align
    ? (align === 'center' ? base.x - width / 2 : align === 'right' ? base.x - width : base.x)
    : (align === 'center' ? boxLeft + (room - width) / 2 : align === 'right' ? boxLeft + room - width : boxLeft);
  // Bigger words grow about the middle of the line, not down out of it.
  const cap = base.cap * ((size * k) / base.size);
  const baseline = base.baseline + (cap - base.cap) / 2;
  let x = left;
  const placedRuns = runs.map((run) => {
    const w = measure(run, k);
    const out = { ...run, x, width: w, px: run.size * k, dy: (run.look.dy || 0) * k };
    x += w;
    return out;
  });
  return { runs: placedRuns, left, width, cap, baseline, box: { x: left, y: baseline - cap, w: width, h: cap } };
}

/**
 * Draw a laid out line. `each(index)` lets a design bring its letters in one
 * at a time: it answers {alpha, dy} for the letter at that place in the text.
 */
export function paintWords(ctx, r, set, look, base, tight, each = null) {
  const alpha = ctx.globalAlpha;
  const { box, cap } = set;
  const back = (paint, at) => {
    if (!paint) return;
    ctx.fillStyle = paintOf(ctx, paint, at, r, 'rgba(0,0,0,0)');
    ctx.fillRect(at.x, at.y, at.w, at.h);
  };
  back(look.fill, { x: box.x - cap * 0.2, y: box.y - cap * 0.25, w: box.w + cap * 0.4, h: box.h + cap * 0.5 });
  for (const run of set.runs) {
    const y = set.baseline + run.dy;
    back(run.look.fill, { x: run.x, y: y - cap * 1.2, w: run.width, h: cap * 1.4 });
    ctx.letterSpacing = tight(run.face);
    ctx.font = `${run.italic ? 'italic ' : ''}${run.px}px ${run.family}`;
    ctx.textBaseline = 'alphabetic';
    const paint = run.look.colour || look.colour;
    ctx.fillStyle = paintOf(ctx, paint, run.look.colour ? { x: run.x, y: y - cap, w: run.width, h: cap } : box, r, base.ink);
    if (!each) { ctx.fillText(run.text, run.x, y); continue; }
    let at = 0;
    for (const letter of graphemes(run.text)) {
      const { alpha: a, dy } = each(run.at + at);
      if (a > 0) {
        ctx.globalAlpha = alpha * a;
        ctx.fillText(letter, run.x + ctx.measureText(run.text.slice(0, at)).width, y + dy);
      }
      at += letter.length;
    }
    ctx.globalAlpha = alpha;
  }
}

/**
 * One line of a design's words under this graphic's look. Null when the piece
 * has none, and the design draws it exactly as it always has; otherwise the
 * width taken (0 when hidden). `alpha` and `rise` are the line's entrance.
 */
export function words(ctx, r, id, text, base, { alpha = 1, rise = 0, tight, each = null, inside = false } = {}) {
  if (inside && r.said) r.said[id] = { text: String(text), size: Math.round(base.size) };
  // Inside a piece that is already placed (a tag, a panel): only the lettering.
  if (inside) {
    const inner = lookOf(r, id);
    if (!styled(inner)) return null;
    const laid = layoutWords(ctx, r, text, inner, base, tight);
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    paintWords(ctx, r, { ...laid, baseline: laid.baseline + rise, box: { ...laid.box, y: laid.box.y + rise } }, inner, base, tight, each);
    ctx.restore();
    ctx.globalAlpha = 1;
    return laid.width;
  }
  const selector = pieceSelector(id);
  // What the line says and how big, for the editor.
  if (r.said) r.said[id] = { text: String(text), size: Math.round(base.size) };
  const look = lookOf(r, id);
  const room = base.maxW || base.width;
  const own = {
    x: base.align === 'center' ? base.x - base.width / 2 : base.align === 'right' ? base.x - base.width : base.x,
    y: base.baseline - base.cap, w: base.width || room, h: base.cap,
  };
  if (!styled(look)) {
    note(ctx, r, selector, own, look, alpha, rise);
    if (!look) return null;
    if (!(look.dx || look.dy || look.scale || look.hidden)) return null;
  }
  const set = layoutWords(ctx, r, text, look, base, tight);
  if (styled(look)) note(ctx, r, selector, set.box, look, alpha, rise);
  // The design's own line leaves the pen fully opaque behind it; so does this.
  if (look.hidden) { ctx.globalAlpha = 1; return 0; }
  ctx.save();
  placed(ctx, look, set.box, () => {
    ctx.globalAlpha = Math.max(0, Math.min(1, alpha));
    paintWords(ctx, r, { ...set, baseline: set.baseline + rise, box: { ...set.box, y: set.box.y + rise } }, look, base, tight, each);
  });
  ctx.restore();
  ctx.globalAlpha = 1;
  return set.width;
}

/**
 * A picture of the design, under this graphic's look. `draw(put)` is how the
 * design brings it in; `put(x, y, w, h, side)` draws it in a box, the whole of
 * it, or filling the box when the look says so. Never above its own size.
 */
export function picture(ctx, r, id, img, box, alpha, draw) {
  if (!img) return;
  const look = lookOf(r, id);
  piece(ctx, r, id, box, alpha, () => draw((x, y, w, h, side) => {
    if (look?.fit === 'cover') coverPicture(ctx, img, x, y, w, h, 0, 1);
    else containPicture(ctx, img, x, y, w, h, '', side);
  }));
}

// ------------------------------------------------------------- added pieces

function corners(ctx, x, y, w, h, radius) {
  const rr = Math.max(0, Math.min(radius, w / 2, h / 2));
  ctx.beginPath();
  ctx.moveTo(x + rr, y);
  ctx.arcTo(x + w, y, x + w, y + h, rr);
  ctx.arcTo(x + w, y + h, x, y + h, rr);
  ctx.arcTo(x, y + h, x, y, rr);
  ctx.arcTo(x, y, x + w, y, rr);
  ctx.closePath();
}

function outline(ctx, shape, x, y, w, h) {
  if (shape === 'circle') {
    ctx.beginPath();
    ctx.ellipse(x + w / 2, y + h / 2, w / 2, h / 2, 0, 0, Math.PI * 2);
    ctx.closePath();
  } else corners(ctx, x, y, w, h, shape === 'round' ? RADIUS : 0);
}

/** How much bigger than itself a picture would be drawn in this box. */
export const stretchOf = (img, w, h, fit) => (img
  ? (fit === 'cover' ? Math.max : Math.min)(w / img.naturalWidth, h / img.naturalHeight) : 0);

function coverPicture(ctx, img, x, y, w, h, radius, alpha, shape) {
  const k = Math.min(1, Math.max(w / img.naturalWidth, h / img.naturalHeight));
  const dw = img.naturalWidth * k;
  const dh = img.naturalHeight * k;
  ctx.save();
  outline(ctx, shape, x, y, w, h);
  ctx.clip();
  ctx.globalAlpha *= Math.max(0, Math.min(1, alpha));
  ctx.drawImage(img, x + (w - dw) / 2, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

// The whole picture inside the box, as engine's drawPicture draws it.
function containPicture(ctx, img, x, y, w, h, shape, side) {
  const k = Math.min(w / img.naturalWidth, h / img.naturalHeight, 1);
  const dw = img.naturalWidth * k;
  const dh = img.naturalHeight * k;
  const dx = side === 'left' ? x : side === 'right' ? x + w - dw : x + (w - dw) / 2;
  ctx.save();
  if (shape && shape !== 'box') { outline(ctx, shape, dx, y + (h - dh) / 2, dw, dh); ctx.clip(); }
  ctx.drawImage(img, dx, y + (h - dh) / 2, dw, dh);
  ctx.restore();
}

function addedOne(ctx, r, row, presence, tight) {
  const selector = addedSelector(row.id);
  const look = r.looks.pieces?.[selector] || {};
  const lead = row.group ? r.state[row.group] : null;
  if (lead?.hidden) { r.state[selector] = { alpha: 0, ox: 0, oy: 0, hidden: true }; return; }
  // With a piece it moves and comes in with it; alone, with the graphic.
  const alpha = Math.max(0, Math.min(1, lead ? lead.alpha : presence));
  const ox = lead?.ox || 0;
  const oy = lead?.oy || 0;
  const [left, top, w, h] = row.box;
  const box = { x: left + ox, y: top + oy, w, h };
  r.state[selector] = { alpha, ox, oy, hidden: !!look.hidden };
  if (look.hidden) return;
  const k = look.scale || 1;
  r.boxes.push({
    selector, x: box.x + (look.dx || 0) - (w * (k - 1)) / 2, y: box.y + (look.dy || 0) - (h * (k - 1)) / 2,
    w: w * k, h: h * k,
  });
  if (alpha <= 0) return;
  ctx.save();
  ctx.globalAlpha = alpha;
  placed(ctx, look, box, () => {
    if (row.kind === 'shape') {
      outline(ctx, row.shape, box.x, box.y, w, h);
      ctx.fillStyle = paintOf(ctx, look.fill || 'kit:primary', box, r, r.fallback.primary);
      ctx.fill();
      return;
    }
    if (look.fill) {
      outline(ctx, row.shape, box.x, box.y, w, h);
      ctx.fillStyle = paintOf(ctx, look.fill, box, r, 'rgba(0,0,0,0)');
      ctx.fill();
    }
    if (row.kind === 'picture') {
      const img = r.images[`added:${row.id}`];
      if (!img) return;
      if (look.fit === 'cover') coverPicture(ctx, img, box.x, box.y, w, h, 0, 1, row.shape);
      else containPicture(ctx, img, box.x, box.y, w, h, row.shape);
      return;
    }
    const text = String(row.words || '');
    if (!text) return;
    const family = r.lookFonts?.[fromKit('kit:font_primary', r.looks, r.kit)] || r.family;
    const size = look.size || h * 0.6;
    const base = {
      family, face: fromKit('kit:font_primary', r.looks, r.kit) || 'pixel', size, maxW: w, align: 'center',
      x: box.x + w / 2, cap: size * 0.7, baseline: box.y + h / 2 + size * 0.35,
      ink: fromKit('kit:text', r.looks, r.kit) || '#FFFFFF',
    };
    const set = layoutWords(ctx, r, text, { ...look, size: undefined }, base, tight);
    paintWords(ctx, r, set, { ...look, fill: undefined }, base, tight);
  });
  ctx.restore();
}

/**
 * The added pieces of one layer (`over` the design, or behind it), in their
 * order, one that follows another after it.
 */
export function drawAdded(ctx, r, over, presence, tight) {
  const rows = (r.looks?.added || []).filter((row) => (row.over !== false) === over)
    .sort((a, b) => (a.order || 0) - (b.order || 0));
  const waiting = new Set(rows.map((row) => addedSelector(row.id)));
  const done = new Set();
  const draw = (row) => {
    const selector = addedSelector(row.id);
    if (done.has(selector)) return;
    done.add(selector);
    if (waiting.has(row.group)) draw(rows.find((other) => addedSelector(other.id) === row.group));
    addedOne(ctx, r, row, presence, tight);
  };
  rows.forEach(draw);
}
