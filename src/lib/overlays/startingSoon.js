/**
 * Starting soon, from the STARTING artboard of GENERAL OVERLAYS.psd.
 *
 * Measured off the PSD at 1920x1080 (30 September 2026): a ramp from #720202
 * top left to about #EE1510 bottom right; a grid every 148px; "STREAM IS" with
 * 73px capitals at x 302, y 344; "STARTING" with 226px capitals from y 439,
 * 1306px wide; a panel at 908..1628 x 699..863 under it (a dashed placeholder
 * in the PSD, where the countdown goes); the partner mark top left in 77..294 x
 * 43..126 and the V-ENT mark top right in 1625..1837 x 43..101. White type.
 *
 * The background is there from the first frame: a holding card that flashes
 * in is a fault on air. Then the grid, the first line, the big word letter by
 * letter, the panel, and the logos last, so an uploaded logo arrives WITH the
 * design rather than sitting on it. After the entry nothing moves but the
 * countdown, which is information, not decoration.
 */
import { W, H, step, ease, colour, fitText, roundRect, tight } from './engine';
import { piece, picture, words as lookWords } from './looks';

/** Where each part sits, per layout. `psd` is the artboard as designed. */
function layoutFor(name) {
  if (name === 'center') {
    return {
      align: 'center', x: W / 2, line1Top: 470, line1Cap: 60, line2Top: 552, line2Cap: 190, maxW: 1500,
      bigLogo: { x: W / 2 - 300, y: 150, w: 600, h: 260 }, panel: { cx: W / 2, y: 812, w: 640, h: 140 },
    };
  }
  if (name === 'logo_right') {
    return {
      align: 'left', x: 150, line1Top: 360, line1Cap: 62, line2Top: 446, line2Cap: 180, maxW: 1000,
      bigLogo: { x: 1210, y: 330, w: 580, h: 420 }, panel: { right: 1150, y: 690, w: 560, h: 140 },
    };
  }
  return {
    align: 'left', x: 302, line1Top: 344, line1Cap: 73, line2Top: 439, line2Cap: 226, maxW: 1310,
    bigLogo: null, panel: { right: 1628, y: 699, w: 720, h: 164 },
  };
}

function countdownText(p, now) {
  const target = Date.parse(p.countdown_to || '');
  if (!Number.isFinite(target)) return '';
  const left = Math.max(0, Math.round((target - now) / 1000));
  const h = Math.floor(left / 3600);
  const m = Math.floor((left % 3600) / 60);
  const s = left % 60;
  const two = (n) => String(n).padStart(2, '0');
  return h ? `${h}:${two(m)}:${two(s)}` : `${two(m)}:${two(s)}`;
}

export default {
  kind: 'starting_soon',
  durationMs: 2000,
  restMs: 2000,
  pictures: ['logo', 'partner_logo'],
  pieces: ['line1', 'line2', 'note', 'logo', 'partner_logo'],
  fields: [
    { key: 'line1', type: 'text', default: 'STREAM IS', label: ['overlay.f.line1', 'Top line'] },
    { key: 'line2', type: 'text', default: 'STARTING', label: ['overlay.f.line2', 'Big word'] },
    { key: 'note', type: 'text', default: 'SOON', label: ['overlay.f.note', 'In the panel'] },
    { key: 'countdown_to', type: 'datetime', default: '', label: ['overlay.f.countdown', 'Count down to (replaces the panel words)'] },
    { key: 'logo', type: 'picture', role: 'logo', default: 'default', label: ['overlay.f.logo', 'Main logo'] },
    { key: 'partner_logo', type: 'picture', role: 'logo_secondary', default: 'none', label: ['overlay.f.partnerLogo', 'Second logo, top left'] },
    { key: 'layout', type: 'choice', default: 'psd', label: ['overlay.f.layout', 'Layout'],
      choices: [['psd', ['overlay.layout.psd', 'Words left, logos in the corners']],
        ['center', ['overlay.layout.center', 'Big logo on top, words centred']],
        ['logo_right', ['overlay.layout.logoRight', 'Words left, big logo right']]] },
    { key: 'bg_from', type: 'colour', role: 'secondary', default: '#720202', label: ['overlay.f.bgFrom', 'Background, dark corner'] },
    { key: 'bg_to', type: 'colour', role: 'primary', default: '#EE1510', label: ['overlay.f.bgTo', 'Background, bright corner'] },
    { key: 'text_colour', type: 'colour', role: 'text', default: '#FFFFFF', label: ['overlay.f.textColour', 'Words'] },
    { key: 'grid', type: 'toggle', default: true, label: ['overlay.f.grid', 'Grid on the background'] },
    { key: 'font', type: 'font', role: 'font_primary', default: 'pixel', label: ['overlay.f.font', 'Typeface, big word'] },
    { key: 'font2', type: 'font', role: 'font_secondary', default: 'pixel', label: ['overlay.f.font2', 'Typeface, top line and panel'] },
    { key: 'animated', type: 'toggle', default: true, label: ['overlay.f.animated', 'Animated (off: a still picture)'] },
  ],

  draw(ctx, t, p, r) {
    const T = p.animated === false ? 1e9 : t;
    const L = layoutFor(p.layout);
    const ink = colour(p.text_colour, '#FFFFFF');
    // Headline in the primary face, the smaller words in the secondary one.
    const family = r.fonts.font || r.family;
    const family2 = r.fonts.font2 || family;

    // The plate, whole from the first frame.
    const g = ctx.createLinearGradient(0, 0, W, H);
    g.addColorStop(0, colour(p.bg_from, '#720202'));
    g.addColorStop(1, colour(p.bg_to, '#EE1510'));
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, W, H);

    if (p.grid !== false) {
      ctx.globalAlpha = 0.14 * ease.out(step(T, 0, 700));
      ctx.fillStyle = '#FFFFFF';
      for (let x = 22; x < W; x += 148) ctx.fillRect(x, 0, 2, H);
      for (let y = 22; y < H; y += 148) ctx.fillRect(0, y, W, 2);
      ctx.globalAlpha = 1;
    }

    ctx.letterSpacing = tight(p.font2);
    ctx.textBaseline = 'alphabetic';
    ctx.fillStyle = ink;
    const line1 = String(p.line1 || '');
    const line2 = String(p.line2 || '');
    const size1 = fitText(ctx, line1, family2, L.line1Cap, L.maxW);
    ctx.letterSpacing = tight(p.font);
    const size2 = fitText(ctx, line2, family, L.line2Cap, L.maxW);
    ctx.letterSpacing = tight(p.font2);

    ctx.font = `${size1}px ${family2}`;
    const w1 = ctx.measureText(line1).width;
    const x1 = L.align === 'center' ? L.x - w1 / 2 : L.x;
    const a1 = ease.out(step(T, 150, 500));
    const about = { align: L.align, x: L.x, maxW: L.maxW };
    if (lookWords(ctx, r, 'line1', line1, { ...about, family: family2, face: p.font2, size: size1, cap: L.line1Cap, baseline: L.line1Top + L.line1Cap, ink, width: w1 },
      { alpha: a1, rise: 40 * (1 - a1), tight }) === null) {
      ctx.globalAlpha = a1;
      ctx.fillText(line1, x1, L.line1Top + L.line1Cap + 40 * (1 - a1));
      ctx.globalAlpha = 1;
    }
    ctx.fillStyle = ink;

    ctx.letterSpacing = tight(p.font);
    ctx.font = `${size2}px ${family}`;
    const w2 = ctx.measureText(line2).width;
    const x2 = L.align === 'center' ? L.x - w2 / 2 : L.x;
    const base2 = L.line2Top + L.line2Cap;
    // Letter by letter, each dropping into place.
    const drop = (i) => {
      const e = ease.out(step(T, 380 + i * 55, 420));
      return { alpha: e, dy: -70 * (1 - e) };
    };
    const big = lookWords(ctx, r, 'line2', line2, { ...about, family, face: p.font, size: size2, cap: L.line2Cap, baseline: base2, ink, width: w2 },
      { alpha: 1, tight, each: drop });
    for (let i = 0; big === null && i < line2.length; i += 1) {
      const e = ease.out(step(T, 380 + i * 55, 420));
      if (e <= 0) continue;
      const dx = ctx.measureText(line2.slice(0, i)).width;
      ctx.globalAlpha = e;
      ctx.fillText(line2[i], x2 + dx, base2 - 70 * (1 - e));
    }
    ctx.globalAlpha = 1;

    // The panel: a countdown when there is a time, the note when there is not.
    const words = countdownText(p, Date.now()) || String(p.note || '');
    if (words) {
      const P = L.panel;
      // The panel ends where the big word does, however wide the look made it.
      const wide2 = big || w2;
      const rightEdge = P.cx ? P.cx + P.w / 2 : Math.min(P.right, x2 + wide2 + 16);
      const grow = ease.out(step(T, 950, 450));
      const w = P.w * grow;
      const x = P.cx ? P.cx - w / 2 : rightEdge - w;
      // The panel and its words move, size and hide as one piece.
      const whole = { x: P.cx ? P.cx - P.w / 2 : rightEdge - P.w, y: P.y, w: P.w, h: P.h };
      piece(ctx, r, 'note', whole, grow, () => {
      if (w > 4) {
        ctx.fillStyle = 'rgba(0,0,0,0.24)';
        roundRect(ctx, x, P.y, w, P.h, 18);
        ctx.fill();
        ctx.letterSpacing = tight(p.font2);
        const size = fitText(ctx, words, family2, P.h * 0.42, P.w - 80);
        ctx.font = `${size}px ${family2}`;
        const tw = ctx.measureText(words).width;
        ctx.save();
        roundRect(ctx, x, P.y, w, P.h, 18);
        ctx.clip();
        ctx.globalAlpha = ease.out(step(T, 1150, 350));
        ctx.fillStyle = ink;
        const cx = P.cx ? P.cx : rightEdge - P.w / 2;
        const cap = P.h * 0.42;
        if (lookWords(ctx, r, 'note', words, { family: family2, face: p.font2, size, cap, maxW: P.w - 80, align: 'center', x: cx, baseline: P.y + P.h / 2 + cap / 2, ink, width: tw },
          { alpha: ctx.globalAlpha, tight, inside: true }) === null) {
          ctx.fillText(words, cx - tw / 2, P.y + P.h / 2 + (P.h * 0.42) / 2);
        }
        ctx.restore();
      }
      });
    }

    // Logos last, so an uploaded logo arrives with the design.
    const logoIn = ease.back(step(T, 1250, 550));
    const drawLogo = (id, box, align) => picture(ctx, r, id, r.images[id], box, Math.max(0, Math.min(1, logoIn)), (put) => {
      if (logoIn <= 0) return;
      const k = 0.85 + 0.15 * logoIn;
      ctx.save();
      ctx.globalAlpha = Math.min(1, logoIn);
      ctx.translate(box.x + box.w / 2, box.y + box.h / 2);
      ctx.scale(k, k);
      put(-box.w / 2, -box.h / 2, box.w, box.h, align);
      ctx.restore();
    });
    if (L.bigLogo) drawLogo('logo', L.bigLogo, 'center');
    else drawLogo('logo', { x: 1537, y: 43, w: 300, h: 58 }, 'right');
    drawLogo('partner_logo', { x: 77, y: 43, w: 260, h: 83 }, 'left');
  },
};

